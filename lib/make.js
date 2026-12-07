'use strict';
/* =====================================================================
   make.js — send business events to Make.com (custom webhook).

   Env (Vercel):
     MAKE_WEBHOOK_URL   the scenario's custom-webhook address (required to send)
     MAKE_WEBHOOK_KEY   API key set on that webhook in Make; sent as the
                        x-make-apikey header so only we can trigger it
     MAKE_EVENTS        optional comma list of events to send. Default:
                        order.paid,order.status_changed,lead.report,lead.consultation
                        (add lead.calculator to also send every calculator use)

   Payload: { event, event_id, sent_at, data }.
   Never throws and never blocks longer than ~3s: a Make outage must not
   break a payment confirmation or a form submit.
   ===================================================================== */
const crypto = require('crypto');

const DEFAULT_EVENTS = ['order.paid', 'order.status_changed', 'lead.report', 'lead.consultation'];
const DESK_URL = 'https://api.thehopetarot.org/orders.html';
const DUE_HOURS = 48;

function enabledEvents() {
  const raw = process.env.MAKE_EVENTS;
  return raw ? raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : DEFAULT_EVENTS;
}

/* Make.com is PAUSED (10 Nov 2026, owner's request): nothing is sent even
   though MAKE_WEBHOOK_URL is set. To resume, add MAKE_PAUSED=0 in Vercel
   (Production) and deploy, or change PAUSED_BY_DEFAULT to false. */
const PAUSED_BY_DEFAULT = true;
function paused() {
  const v = process.env.MAKE_PAUSED;
  return v === undefined || v === '' ? PAUSED_BY_DEFAULT : v !== '0';
}

function configured() { return !!process.env.MAKE_WEBHOOK_URL && !paused(); }

async function emit(event, data) {
  const url = process.env.MAKE_WEBHOOK_URL;
  if (!url || paused() || enabledEvents().indexOf(event) === -1) return { ok: true, skipped: true };
  const body = JSON.stringify({ event, event_id: crypto.randomUUID(), sent_at: new Date().toISOString(), data });
  const ctl = new AbortController();
  const timer = setTimeout(function () { ctl.abort(); }, 3000);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.MAKE_WEBHOOK_KEY) headers['x-make-apikey'] = process.env.MAKE_WEBHOOK_KEY;
    const r = await fetch(url, { method: 'POST', headers, body, signal: ctl.signal });
    if (!r.ok) console.error('Make webhook rejected', event, r.status);
    return { ok: r.ok, status: r.status };
  } catch (e) {
    console.error('Make webhook failed', event, e && e.name);
    return { ok: false };
  } finally { clearTimeout(timer); }
}

/* Flatten a report_orders row into what a Make scenario needs. */
function orderData(row) {
  const e = row.extra && typeof row.extra === 'object' ? row.extra : {};
  const paidAt = e.paid_at || row.created_at || new Date().toISOString();
  return {
    id: row.id,
    ref: String(row.id || '').slice(0, 8).toUpperCase(),
    status: row.status,
    report_type: row.report_type,
    report_title: row.report_title,
    buy_mode: row.buy_mode || 'self',
    name: row.name, email: row.email, phone: row.phone,
    gender: row.gender, dob: row.dob, tob: row.tob || '', place: row.place,
    language: row.language || 'English',
    focus_questions: row.focus_questions || '',
    inputs: row.inputs || {},
    amount_inr: e.amount_paise ? e.amount_paise / 100 : null,
    payment_id: e.razorpay_payment_id || null,
    shopify_order_id: row.shopify_order_id || null,
    paid_at: paidAt,
    due_at: new Date(new Date(paidAt).getTime() + DUE_HOURS * 3600000).toISOString(),
    delivered_at: row.delivered_at || null,
    desk_url: DESK_URL
  };
}

module.exports = { emit, orderData, configured, enabledEvents };
