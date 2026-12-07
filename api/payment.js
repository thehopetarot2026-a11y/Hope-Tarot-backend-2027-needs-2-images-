'use strict';
/* =====================================================================
   /api/payment — direct Razorpay checkout for report intakes.
     POST ?action=order   { intake_id }
       -> creates (or reuses) a Razorpay order for the saved intake. The amount
          comes from report-catalog.json, never from the browser.
     POST ?action=verify  { intake_id, razorpay_order_id, razorpay_payment_id, razorpay_signature }
       -> checks the checkout signature and marks the intake paid.
   Payment details live in report_orders.extra (razorpay_order_id,
   razorpay_payment_id, amount_paise, paid_at). /api/razorpay-webhook marks the
   same row paid if the browser closes before verify runs.
   ===================================================================== */
const db = require('../lib/db');
const rzp = require('../lib/razorpay');
const { cors } = require('../lib/cors');
const { guard } = require('../lib/submission-guard');
const catalog = require('../lib/report-catalog.json');
const { completePayment } = require('../lib/payments');

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function contact(phone) {
  const d = String(phone || '').replace(/[^\d+]/g, '');
  if (!d) return '';
  if (d.startsWith('+')) return d;
  return d.length === 10 ? '+91' + d : '+' + d;
}

async function order(req, res, body) {
  if (!rzp.enabled) { res.status(503).json({ ok: false, fallback: true }); return; }
  const id = String(body.intake_id || '');
  if (!uuid.test(id)) { res.status(400).json({ ok: false, error: 'Please reopen your report and try again.' }); return; }
  const found = await db.selectById('report_orders', id);
  if (!found.ok) { res.status(503).json({ ok: false, error: 'Please try again in a moment.' }); return; }
  const row = found.row;
  if (!row) { res.status(404).json({ ok: false, error: 'Please reopen your report and try again.' }); return; }
  if (row.status === 'paid') { res.status(200).json({ ok: true, paid: true }); return; }
  if (row.status !== 'intake') { res.status(409).json({ ok: false, error: 'This order is already being processed.' }); return; }
  const report = catalog[row.report_type];
  if (!report || String(row.variant_id) !== report.variant) { res.status(422).json({ ok: false, error: 'Please reopen your report and try again.' }); return; }
  if (report.available === false) { res.status(422).json({ ok: false, error: 'This report is coming soon and cannot be ordered yet.' }); return; }
  const amount = Math.round(parseFloat(report.price) * 100);
  if (!(amount > 0)) { res.status(422).json({ ok: false, error: 'This report is not available for purchase yet.' }); return; }

  const extra = row.extra && typeof row.extra === 'object' ? row.extra : {};
  let orderId = extra.razorpay_order_id && extra.amount_paise === amount ? extra.razorpay_order_id : '';
  if (!orderId) {
    const made = await rzp.createOrder(amount, row.id, { intake_id: row.id, report_type: report.type });
    if (!made.ok) { console.error('Razorpay order failed', made.error); res.status(502).json({ ok: false, error: 'We could not start the payment. Please try again.' }); return; }
    orderId = made.order.id;
    const saved = await db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(row.id) + '&status=eq.intake',
      { extra: Object.assign({}, extra, { razorpay_order_id: orderId, amount_paise: amount, currency: 'INR' }) });
    if (!saved.ok || !saved.row) { res.status(503).json({ ok: false, error: 'Please try again in a moment.' }); return; }
  }
  res.status(200).json({
    ok: true, key: rzp.keyId, order_id: orderId, amount, currency: 'INR',
    description: report.title,
    prefill: { name: row.name || '', email: row.email || '', contact: contact(row.phone) }
  });
}

async function verify(req, res, body) {
  if (!rzp.enabled) { res.status(503).json({ ok: false }); return; }
  const id = String(body.intake_id || ''), orderId = String(body.razorpay_order_id || ''), paymentId = String(body.razorpay_payment_id || '');
  if (!uuid.test(id) || !rzp.verifyPayment(orderId, paymentId, String(body.razorpay_signature || ''))) {
    res.status(400).json({ ok: false, error: 'We could not confirm this payment yet. If money was deducted, it is safe — we will confirm it shortly.' }); return;
  }
  const found = await db.selectById('report_orders', id);
  if (!found.ok || !found.row) { res.status(503).json({ ok: false, error: 'Payment received. We are confirming it now.' }); return; }
  const row = found.row;
  if ((row.extra || {}).razorpay_order_id !== orderId) { res.status(400).json({ ok: false, error: 'We could not match this payment. Please contact us with your payment reference.' }); return; }
  const result = await completePayment(row, orderId, paymentId, 'checkout');
  if (!result.ok) { res.status(503).json({ ok: false, error: 'Payment received. We are confirming it now.' }); return; }
  res.status(200).json({ ok: true, reference: row.id.slice(0, 8).toUpperCase() });
}

module.exports = async function (req, res) {
  cors(req, res, 'POST, OPTIONS'); res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST, OPTIONS'); res.status(405).json({ ok: false }); return; }
  if (!guard(req, res, 30)) return;
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object' || Array.isArray(body)) { res.status(400).json({ ok: false, error: 'Please try again.' }); return; }
  const action = String((req.query && req.query.action) || '');
  if (action === 'order') return order(req, res, body);
  if (action === 'verify') return verify(req, res, body);
  res.status(404).json({ ok: false });
};
module.exports.contact = contact;
