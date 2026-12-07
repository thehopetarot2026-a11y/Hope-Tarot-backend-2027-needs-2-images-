'use strict';
/* =====================================================================
   /api/orders — staff order desk (fulfilment). Used by /orders.html.

   Auth: header  x-admin-key: <ORDERS_ADMIN_KEY>  (falls back to
   HOROSCOPE_ADMIN_KEY so the desk works before a separate key is added).

   GET  ?status=paid,generating,in_review,regenerate   (default: open orders)
        ?status=delivered | cancelled | all
        -> { ok, orders:[…] }  newest payment first, intakes never listed
   GET  ?draft=<order id>  -> latest automation job: written draft, QA, facts
   GET  ?pdf=<order id>    -> 15-minute private link to the latest draft PDF
   POST { id, action:'automate' }
        -> (re)starts automatic preparation (chart → review) for a paid,
           generating or redo order; works for any report type
   POST { id, status, note? }
        -> moves an order along  paid → generating → in_review → delivered
           (also regenerate / cancelled). "intake" (unpaid) rows can't be
           touched here, and nothing can be moved back to "intake".
   ===================================================================== */
const crypto = require('crypto');
const db = require('../lib/db');
const make = require('../lib/make');
const pipeline = require('../lib/report-pipeline');

const OPEN = ['paid', 'generating', 'in_review', 'regenerate'];
const MOVABLE = ['paid', 'generating', 'in_review', 'regenerate', 'delivered', 'cancelled'];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const COLUMNS = 'id,created_at,report_type,report_title,buy_mode,name,display_name,email,phone,dob,tob,birth_time_confidence,place,latitude,longitude,timezone,language,focus_questions,current_residence,gender,extra,inputs,status,shopify_order_id,delivered_at,automation';

// slow down key guessing: 10 bad keys per IP per 15 minutes
const failures = new Map();
function locked(ip) { const f = failures.get(ip); return !!(f && f.until > Date.now() && f.count >= 10); }
function fail(ip) {
  const now = Date.now(); let f = failures.get(ip);
  if (!f || f.until <= now) { f = { count: 0, until: now + 15 * 60000 }; failures.set(ip, f); }
  f.count += 1;
}

function authorized(req) {
  const expected = process.env.ORDERS_ADMIN_KEY || process.env.HOROSCOPE_ADMIN_KEY || '';
  const given = String((req.headers && req.headers['x-admin-key']) || '');
  if (!expected || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/* Latest automation job for an order: the written draft, QA result and the
   key chart facts, for the reviewer screen (/draft.html). */
async function draft(res, id) {
  if (!uuid.test(id)) { res.status(400).json({ ok: false, error: 'Bad order id.' }); return; }
  const o = await db.selectById('report_orders', id);
  if (!o.ok || !o.row || o.row.status === 'intake') { res.status(404).json({ ok: false, error: 'Order not found.' }); return; }
  const j = await db.select('report_jobs', 'order_id=eq.' + encodeURIComponent(id) + '&select=id,status,step,last_error,updated_at,data&order=created_at.desc&limit=1');
  if (!j.ok) { res.status(503).json({ ok: false, error: 'Could not read the draft.' }); return; }
  const job = j.rows[0];
  if (!job) { res.status(404).json({ ok: false, error: 'No automation has run for this order yet.' }); return; }
  const d = job.data || {}, f = d.facts || null;
  res.status(200).json({ ok: true, order: { id: o.row.id, name: o.row.name, report_title: o.row.report_title, status: o.row.status, dob: o.row.dob, tob: o.row.tob, place: o.row.place, language: o.row.language },
    job: { id: job.id, status: job.status, step: job.step, last_error: job.last_error, updated_at: job.updated_at },
    parts: d.parts || {}, part_meta: d.part_meta || {}, qa: d.qa || null, qa_log: d.qa_log || [], pdf: d.pdf ? { pages: d.pdf.pages, at: d.pdf.at } : null,
    facts: f ? { birth: f.birth, ascendant: f.ascendant, planets: f.planets, notable_features: f.notable_features, sensitivity: f.sensitivity, dasha: f.dasha, numerology: f.numerology, forecast: f.forecast, method: f.method } : null });
}

/* Short-lived private link to the latest draft PDF of an order. */
async function pdfLink(res, id) {
  if (!uuid.test(id)) { res.status(400).json({ ok: false, error: 'Bad order id.' }); return; }
  const j = await db.select('report_jobs', 'order_id=eq.' + encodeURIComponent(id) + '&select=data->pdf&order=created_at.desc&limit=1');
  const pdf = j.ok && j.rows[0] && j.rows[0].pdf;
  if (!pdf || !pdf.path) { res.status(404).json({ ok: false, error: 'No PDF has been built for this order yet.' }); return; }
  const link = await require('../lib/storage').signedUrl(pdf.path, 900);
  if (!link.ok) { res.status(503).json({ ok: false, error: 'Could not open the PDF. Try again.' }); return; }
  res.status(200).json({ ok: true, url: link.url, pages: pdf.pages, built_at: pdf.at });
}

async function list(req, res) {
  if (req.query && req.query.draft) return draft(res, String(req.query.draft));
  if (req.query && req.query.pdf) return pdfLink(res, String(req.query.pdf));
  const one = String((req.query && req.query.id) || '');
  if (one) {
    if (!uuid.test(one)) { res.status(400).json({ ok: false, error: 'Bad order id.' }); return; }
    const f = await db.selectById('report_orders', one);
    if (!f.ok) { res.status(503).json({ ok: false, error: 'Could not read order.' }); return; }
    if (!f.row || f.row.status === 'intake') { res.status(404).json({ ok: false, error: 'Order not found.' }); return; }
    res.status(200).json({ ok: true, order: make.orderData(f.row) }); return;
  }
  const raw = String((req.query && req.query.status) || '').toLowerCase();
  let statuses = OPEN;
  if (raw === 'all') statuses = MOVABLE;
  else if (raw) statuses = raw.split(',').map(function (s) { return s.trim(); }).filter(function (s) { return MOVABLE.indexOf(s) !== -1; });
  if (!statuses.length) { res.status(400).json({ ok: false, error: 'Unknown status.' }); return; }
  const q = 'status=in.(' + statuses.join(',') + ')&select=' + COLUMNS + '&order=created_at.desc&limit=200';
  const r = await db.select('report_orders', q);
  if (!r.ok) { res.status(503).json({ ok: false, error: 'Could not read orders.' }); return; }
  res.status(200).json({ ok: true, orders: r.rows });
}

async function move(req, res) {
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') { res.status(400).json({ ok: false, error: 'Bad request.' }); return; }
  if (body.action === 'automate') return automate(res, String(body.id || ''));
  const id = String(body.id || ''), status = String(body.status || '');
  if (!uuid.test(id) || MOVABLE.indexOf(status) === -1) { res.status(400).json({ ok: false, error: 'Bad order or status.' }); return; }
  const found = await db.selectById('report_orders', id);
  if (!found.ok || !found.row) { res.status(404).json({ ok: false, error: 'Order not found.' }); return; }
  const row = found.row;
  if (row.status === 'intake') { res.status(409).json({ ok: false, error: 'This order has not been paid.' }); return; }
  const extra = Object.assign({}, row.extra && typeof row.extra === 'object' ? row.extra : {});
  const log = Array.isArray(extra.desk_log) ? extra.desk_log.slice(-49) : [];
  const note = String(body.note || '').trim().slice(0, 500);
  log.push({ at: new Date().toISOString(), from: row.status, to: status, note: note || undefined });
  extra.desk_log = log;
  const patch = { status, extra };
  if (status === 'delivered') patch.delivered_at = new Date().toISOString();
  const r = await db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(id) + '&status=eq.' + encodeURIComponent(row.status), patch);
  if (!r.ok) { res.status(503).json({ ok: false, error: 'Could not save. Try again.' }); return; }
  if (!r.row) { res.status(409).json({ ok: false, error: 'Someone else just changed this order. Refresh.' }); return; }
  await make.emit('order.status_changed', Object.assign(make.orderData(r.row), { previous_status: row.status, note: note || '' }));
  res.status(200).json({ ok: true, order: { id: r.row.id, status: r.row.status, delivered_at: r.row.delivered_at } });
}

async function automate(res, id) {
  if (!uuid.test(id)) { res.status(400).json({ ok: false, error: 'Bad order id.' }); return; }
  const found = await db.selectById('report_orders', id);
  if (!found.ok || !found.row) { res.status(404).json({ ok: false, error: 'Order not found.' }); return; }
  if (['paid', 'generating', 'regenerate'].indexOf(found.row.status) === -1) {
    res.status(409).json({ ok: false, error: 'Automation runs only for New, Generating or Redo orders.' }); return;
  }
  const q = await pipeline.enqueue(db, found.row, 'desk');
  if (!q.ok) { res.status(503).json({ ok: false, error: 'Could not start automation. Try again.' }); return; }
  const kicked = await pipeline.kick();
  res.status(200).json({ ok: true, job: q.job.id, existing: !!q.existing, kicked: !!kicked.ok });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); res.status(405).json({ ok: false }); return; }
  const ip = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || 'unknown';
  if (locked(ip)) { res.status(429).json({ ok: false, error: 'Too many attempts. Wait 15 minutes.' }); return; }
  if (!authorized(req)) { fail(ip); res.status(401).json({ ok: false, error: 'Wrong admin key.' }); return; }
  if (!db.enabled) { res.status(503).json({ ok: false, error: 'Database not configured.' }); return; }
  if (req.method === 'GET') return list(req, res);
  return move(req, res);
};
