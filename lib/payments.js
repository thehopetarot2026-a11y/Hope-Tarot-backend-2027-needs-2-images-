'use strict';
const db = require('./db');
const shopify = require('./shopify-admin');
const catalog = require('./report-catalog.json');
const make = require('./make');
const pipeline = require('./report-pipeline');

/* Mark an intake paid exactly once. Only a row still in "intake" changes, so a
   repeated verify or webhook cannot reset an order already under review or
   delivered. Returns { ok, changed, row }. */
async function markPaid(row, orderId, paymentId, via) {
  if (row.status === 'paid') return { ok: true, changed: false, row };
  const extra = Object.assign({}, row.extra && typeof row.extra === 'object' ? row.extra : {}, {
    razorpay_order_id: orderId, razorpay_payment_id: paymentId, paid_at: new Date().toISOString(), paid_via: via
  });
  const r = await db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(row.id) + '&status=eq.intake', { status: 'paid', extra });
  if (!r.ok) return { ok: false };
  if (r.row) return { ok: true, changed: true, row: r.row };
  const again = await db.selectById('report_orders', row.id);
  return { ok: !!(again.ok && again.row && again.row.status !== 'intake'), changed: false, row: again.row };
}

/* Mark paid, then (first time only) mirror the order into Shopify admin. A
   Shopify failure never undoes the payment; it is recorded on the row. */
async function completePayment(row, orderId, paymentId, via) {
  const paid = await markPaid(row, orderId, paymentId, via);
  if (paid.ok && paid.changed && paid.row) {
    await make.emit('order.paid', make.orderData(paid.row));
    await pipeline.onPaid(db, paid.row); // starts automatic preparation for enabled report types; never throws
  }
  if (!paid.ok || !paid.changed || !shopify.configured()) return paid;
  const current = paid.row, report = catalog[current.report_type];
  if (!report || current.shopify_order_id) return paid;
  const made = await shopify.createPaidOrder(current, report, { paymentId, amount: (current.extra || {}).amount_paise || Math.round(parseFloat(report.price) * 100) });
  if (made.ok) {
    await db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(current.id) + '&shopify_order_id=is.null',
      { shopify_order_id: made.orderId, shopify_line_item_id: made.lineId, extra: Object.assign({}, current.extra, { shopify_order_name: made.name }) });
  } else {
    console.error('Shopify order mirror failed', current.id, made.error);
    await db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(current.id), { extra: Object.assign({}, current.extra, { shopify_sync_error: String(made.error).slice(0, 300) }) });
  }
  return paid;
}

module.exports = { markPaid, completePayment };
