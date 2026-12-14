'use strict';
/* =====================================================================
   report-delivery.js — send a report's PDF to the customer's WhatsApp.

   Called by the Order Desk (api/orders.js):
     • automatically when staff mark an order Delivered, if Vercel has
       REPORT_WHATSAPP_ON_DELIVERED=1 (a person has already reviewed it);
     • by hand with the "Send on WhatsApp" button (also "Send again").

   The PDF is the one the report pipeline built (report_jobs.data.pdf.path),
   or a https link staff paste for reports that were prepared by hand.
   A private, 24-hour signed link is given to AiSensy; the file itself stays
   private in Supabase Storage.

   Safe to call twice: the order is claimed atomically (extra.wa_state), so a
   double click, retry or repeated request cannot send two copies. The result
   is written to the order's `extra` (wa_state: sending | sent | failed,
   wa_at, wa_msg_id, wa_error) and shows on the desk. No new column needed.
   ===================================================================== */
const storage = require('./storage');
const whatsapp = require('./whatsapp');

const LINK_SECONDS = 24 * 3600;     // long enough for Meta to fetch the file
const STUCK_MS = 10 * 60 * 1000;    // a "sending" claim older than this is abandoned

function autoOnDelivered() { return process.env.REPORT_WHATSAPP_ON_DELIVERED === '1'; }

async function pdfPath(db, orderId) {
  const j = await db.select('report_jobs', 'order_id=eq.' + encodeURIComponent(orderId) + '&select=data->pdf&order=created_at.desc&limit=1');
  const pdf = j.ok && j.rows[0] && j.rows[0].pdf;
  return pdf && pdf.path ? String(pdf.path) : null;
}

function safeName(title) {
  const base = String(title || 'Report').replace(/[^A-Za-z0-9 ._-]+/g, '').replace(/\s+/g, ' ').trim() || 'Report';
  return base.slice(0, 80) + '.pdf';
}

async function record(db, id, fields) {
  const cur = await db.selectById('report_orders', id);
  const extra = Object.assign({}, cur.ok && cur.row && cur.row.extra && typeof cur.row.extra === 'object' ? cur.row.extra : {}, fields);
  return db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(id), { extra });
}

/* opts: { pdfUrl?: string (https, staff-supplied), force?: boolean (send again) } */
async function deliver(db, order, opts) {
  opts = opts || {};
  try {
    if (!order || !order.id) return { ok: false, error: 'order not found' };
    if (['in_review', 'delivered'].indexOf(order.status) === -1) return { ok: false, error: 'Only orders in review or delivered can be sent.' };
    if (!whatsapp.configured()) return { ok: false, error: 'WhatsApp is not set up yet (AISENSY_CAMPAIGN_API_KEY and AISENSY_REPORT_CAMPAIGN).' };
    if (!whatsapp.destination(order.phone)) return { ok: false, error: 'This order has no valid WhatsApp number.' };

    // Claim: only one sender wins. "Send again" skips the already-sent check.
    const fresh = await db.selectById('report_orders', order.id);
    if (!fresh.ok || !fresh.row) return { ok: false, error: 'order not found' };
    const row = fresh.row;
    const old = new Date(Date.now() - STUCK_MS).toISOString();
    const free = opts.force
      ? ''
      : '&or=(extra->>wa_state.is.null,extra->>wa_state.eq.failed,and(extra->>wa_state.eq.sending,extra->>wa_claim_at.lt.' + old + '))';
    const extra = Object.assign({}, row.extra && typeof row.extra === 'object' ? row.extra : {}, { wa_state: 'sending', wa_claim_at: new Date().toISOString(), wa_error: null });
    const claim = await db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(row.id) + free, { extra });
    if (!claim.ok) return { ok: false, error: 'Could not start. Try again.' };
    if (!claim.row) return { ok: true, skipped: true, message: 'Already sent or being sent.' };

    let url = null, why = null;
    if (opts.pdfUrl) {
      const u = String(opts.pdfUrl).trim();
      if (/^https:\/\/[^\s]{4,500}$/i.test(u)) url = u; else why = 'The PDF link must start with https://';
    } else {
      const path = await pdfPath(db, row.id);
      if (!path) why = 'no_pdf';
      else {
        const s = await storage.signedUrl(path, LINK_SECONDS, safeName(row.report_title));
        if (s.ok) url = s.url; else why = 'Could not open the PDF in storage.';
      }
    }
    if (!url) {
      await record(db, row.id, { wa_state: 'failed', wa_error: why === 'no_pdf' ? 'No PDF has been built for this order.' : why, wa_at: new Date().toISOString() });
      return { ok: false, error: why === 'no_pdf' ? 'no_pdf' : why };
    }

    const sent = await whatsapp.sendReport({ phone: row.phone, name: row.display_name || row.name, title: row.report_title, url: url, filename: safeName(row.report_title) });
    if (sent.ok) {
      await record(db, row.id, { wa_state: 'sent', wa_at: new Date().toISOString(), wa_msg_id: sent.msgId || null, wa_error: null, wa_dest: sent.dest });
      return { ok: true, sent: true, msg_id: sent.msgId || null };
    }
    await record(db, row.id, { wa_state: 'failed', wa_at: new Date().toISOString(), wa_error: String(sent.error).slice(0, 200) });
    return { ok: false, error: sent.error };
  } catch (e) {
    console.error('report delivery failed', order && order.id, e && e.message);
    try { await record(db, order.id, { wa_state: 'failed', wa_error: 'unexpected error', wa_at: new Date().toISOString() }); } catch (x) { /* ignore */ }
    return { ok: false, error: 'unexpected error' };
  }
}

module.exports = { deliver, autoOnDelivered, pdfPath, safeName };
