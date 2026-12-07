'use strict';
/* Razorpay webhook (event: order.paid). Safety net for /api/payment?action=verify:
   if the buyer closes the tab right after paying, this still marks the intake
   paid. The order receipt / notes carry the intake id. */
const db = require('../lib/db');
const rzp = require('../lib/razorpay');
const { completePayment } = require('../lib/payments');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) { res.status(503).json({ ok: false }); return; }
  let raw;
  try { const chunks = []; let size = 0; for await (const c of req) { const b = Buffer.isBuffer(c) ? c : Buffer.from(c); size += b.length; if (size > 1048576) { res.status(413).json({ ok: false }); return; } chunks.push(b); } raw = Buffer.concat(chunks); }
  catch { res.status(400).json({ ok: false }); return; }
  if (!rzp.verifyWebhook(raw, String(req.headers['x-razorpay-signature'] || ''), secret)) { res.status(401).json({ ok: false }); return; }
  let event; try { event = JSON.parse(raw.toString('utf8')); } catch { res.status(400).json({ ok: false }); return; }
  if (!event || event.event !== 'order.paid') { res.status(200).json({ ok: true, ignored: true }); return; }
  const order = event.payload && event.payload.order && event.payload.order.entity;
  const payment = event.payload && event.payload.payment && event.payload.payment.entity;
  const id = String((order && order.notes && order.notes.intake_id) || (order && order.receipt) || '');
  if (!order || !payment || !uuid.test(id)) { res.status(200).json({ ok: true, ignored: true }); return; }
  try {
    const found = await db.selectById('report_orders', id);
    if (!found.ok) throw Error('read');
    const row = found.row;
    if (!row || (row.extra || {}).razorpay_order_id !== order.id || (row.extra || {}).amount_paise !== order.amount_paid) { console.error('Razorpay order not matched', order.id); res.status(200).json({ ok: true, unmatched: true }); return; }
    const result = await completePayment(row, order.id, payment.id, 'webhook');
    if (!result.ok) throw Error('write');
    res.status(200).json({ ok: true });
  } catch { res.status(503).json({ ok: false, error: 'Please retry this notification.' }); }
};
