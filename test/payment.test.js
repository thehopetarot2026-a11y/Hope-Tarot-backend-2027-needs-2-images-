'use strict';
/* Direct Razorpay checkout: order creation, signature verification, webhook. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
process.env.RAZORPAY_KEY_SECRET = 'rzp_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'hook_secret';
process.env.ALLOWED_ORIGINS = 'https://thehopetarot.org';
process.env.SHOPIFY_CLIENT_ID = 'cid';
process.env.SHOPIFY_CLIENT_SECRET = 'csecret';
process.env.SHOPIFY_WEBHOOK_SECRET = 'shop_hook';

const ID = '11111111-2222-4333-8444-555555555555';
let row, orders = 0, lastOrderBody = null, shopifyOrders = [], tokens = 0, inserts = 0, shopifyFail = false;
global.fetch = async (url, opts = {}) => {
  url = String(url);
  const json = (status, data) => ({ ok: status < 300, status, json: async () => data, text: async () => JSON.stringify(data) });
  if (url === 'https://api.razorpay.com/v1/orders') {
    orders++; lastOrderBody = JSON.parse(opts.body);
    assert.equal(opts.headers.Authorization, 'Basic ' + Buffer.from('rzp_test_key:rzp_secret').toString('base64'));
    return json(200, { id: 'order_T' + orders, amount: lastOrderBody.amount });
  }
  if (url === 'https://ns2gsk-ky.myshopify.com/admin/oauth/access_token') {
    tokens++; assert.match(opts.body, /grant_type=client_credentials/); return json(200, { access_token: 'shpat_x', expires_in: 86399 });
  }
  if (url.startsWith('https://ns2gsk-ky.myshopify.com/admin/api/')) {
    assert.equal(opts.headers['X-Shopify-Access-Token'], 'shpat_x');
    const v = JSON.parse(opts.body).variables; shopifyOrders.push(v);
    if (shopifyFail) return json(200, { data: { orderCreate: { userErrors: [{ field: ['x'], message: 'boom' }], order: null } } });
    return json(200, { data: { orderCreate: { userErrors: [], order: { id: 'gid://shopify/Order/9001', name: '#1001', lineItems: { nodes: [{ id: 'gid://shopify/LineItem/7001' }] } } } } });
  }
  if (url.startsWith('https://db.test/rest/v1/report_orders')) {
    if (opts.method === 'POST') { inserts++; return json(201, []); }
    if (!opts.method || opts.method === 'GET') return json(200, row ? [row] : []);
    if (opts.method === 'PATCH') {
      if (url.includes('status=eq.intake') && row.status !== 'intake') return json(200, []);
      if (url.includes('shopify_order_id=is.null') && row.shopify_order_id) return json(200, []);
      row = Object.assign({}, row, JSON.parse(opts.body)); return json(200, [row]);
    }
  }
  throw new Error('unexpected fetch ' + url);
};

const payment = require('../api/payment');
const webhook = require('../api/razorpay-webhook');
const shopHook = require('../api/shopify-webhook');

function call(handler, { query = {}, body, headers = {}, raw } = {}) {
  return new Promise((resolve) => {
    const req = raw !== undefined ? Readable.from([Buffer.from(raw)]) : {};
    Object.assign(req, { method: 'POST', query, body, headers: Object.assign({ origin: 'https://thehopetarot.org', 'x-forwarded-for': '10.0.0.' + Math.random() }, headers), socket: {} });
    const res = { code: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(d) { resolve({ code: this.code, data: d }); }, end() { resolve({ code: this.code }); } };
    handler(req, res);
  });
}

(async () => {
  row = { id: ID, status: 'intake', report_type: 'career', variant_id: '49632560971991', name: 'Test User', email: 't@example.com', phone: '+91 98765 43210', extra: null };

  // order: amount from catalog, prefill from intake, reused on retry
  let r = await call(payment, { query: { action: 'order' }, body: { intake_id: ID } });
  assert.equal(r.code, 200); assert.equal(r.data.amount, 49900); assert.equal(r.data.order_id, 'order_T1');
  assert.equal(r.data.key, 'rzp_test_key'); assert.equal(r.data.prefill.contact, '+919876543210');
  assert.equal(lastOrderBody.receipt, ID); assert.equal(lastOrderBody.notes.intake_id, ID);
  assert.equal(row.extra.razorpay_order_id, 'order_T1'); assert.equal(row.extra.amount_paise, 49900);
  r = await call(payment, { query: { action: 'order' }, body: { intake_id: ID } });
  assert.equal(r.data.order_id, 'order_T1'); assert.equal(orders, 1, 'retry reuses the Razorpay order');

  // verify: bad signature rejected, row untouched
  r = await call(payment, { query: { action: 'verify' }, body: { intake_id: ID, razorpay_order_id: 'order_T1', razorpay_payment_id: 'pay_1', razorpay_signature: 'bad' } });
  assert.equal(r.code, 400); assert.equal(row.status, 'intake');

  // verify: good signature for another order rejected
  const sig = (o, p) => crypto.createHmac('sha256', 'rzp_secret').update(o + '|' + p).digest('hex');
  r = await call(payment, { query: { action: 'verify' }, body: { intake_id: ID, razorpay_order_id: 'order_X', razorpay_payment_id: 'pay_1', razorpay_signature: sig('order_X', 'pay_1') } });
  assert.equal(r.code, 400); assert.equal(row.status, 'intake');

  // verify: valid -> paid
  r = await call(payment, { query: { action: 'verify' }, body: { intake_id: ID, razorpay_order_id: 'order_T1', razorpay_payment_id: 'pay_1', razorpay_signature: sig('order_T1', 'pay_1') } });
  assert.equal(r.code, 200); assert.equal(row.status, 'paid'); assert.equal(row.extra.razorpay_payment_id, 'pay_1'); assert.equal(row.extra.paid_via, 'checkout');
  assert.equal(r.data.reference, ID.slice(0, 8).toUpperCase());
  // mirrored into Shopify once, as a paid Razorpay order with the intake details
  assert.equal(shopifyOrders.length, 1); assert.equal(tokens, 1);
  const so = shopifyOrders[0].order;
  assert.equal(so.financialStatus, 'PAID'); assert.equal(so.transactions[0].gateway, 'Razorpay');
  assert.equal(so.transactions[0].amountSet.shopMoney.amount, '499.00'); assert.equal(so.transactions[0].authorizationCode, 'pay_1');
  assert.equal(so.lineItems[0].variantId, 'gid://shopify/ProductVariant/49632560971991');
  assert.ok(so.lineItems[0].properties.some((p) => p.name === '_intake_id' && p.value === ID));
  assert.ok(so.lineItems[0].properties.some((p) => p.name === 'Full Name' && p.value === 'Test User'));
  assert.equal(shopifyOrders[0].options.sendReceipt, true);
  assert.equal(row.shopify_order_id, '9001'); assert.equal(row.shopify_line_item_id, '7001');
  // repeated verify does not create a second Shopify order
  r = await call(payment, { query: { action: 'verify' }, body: { intake_id: ID, razorpay_order_id: 'order_T1', razorpay_payment_id: 'pay_1', razorpay_signature: sig('order_T1', 'pay_1') } });
  assert.equal(r.code, 200); assert.equal(shopifyOrders.length, 1);
  // Shopify's own orders/paid notification for that order links, never inserts a duplicate
  const shopEvent = JSON.stringify({ id: 9001, financial_status: 'paid', cancelled_at: null, email: 't@example.com', line_items: [{ id: 7001, variant_id: 49632560971991, quantity: 1, properties: [{ name: '_intake_id', value: ID }] }] });
  const shopSig = crypto.createHmac('sha256', 'shop_hook').update(shopEvent).digest('base64');
  r = await call(shopHook, { raw: shopEvent, headers: { 'x-shopify-hmac-sha256': shopSig, 'x-shopify-topic': 'orders/paid' } });
  assert.equal(r.code, 200); assert.equal(inserts, 0, 'no duplicate report row');
  // ...also when it arrives before our Shopify ids were saved
  row.shopify_order_id = null; row.shopify_line_item_id = null;
  r = await call(shopHook, { raw: shopEvent, headers: { 'x-shopify-hmac-sha256': shopSig, 'x-shopify-topic': 'orders/paid' } });
  assert.equal(r.code, 200); assert.equal(inserts, 0); assert.equal(row.shopify_order_id, '9001');

  // order on a paid intake does not charge again
  r = await call(payment, { query: { action: 'order' }, body: { intake_id: ID } });
  assert.equal(r.data.paid, true); assert.equal(orders, 1);

  // webhook: signature required, then marks paid (fresh row)
  row = { id: ID, status: 'intake', report_type: 'career', variant_id: '49632560971991', extra: { razorpay_order_id: 'order_T1', amount_paise: 49900 } };
  const event = JSON.stringify({ event: 'order.paid', payload: { order: { entity: { id: 'order_T1', amount_paid: 49900, receipt: ID, notes: { intake_id: ID } } }, payment: { entity: { id: 'pay_2' } } } });
  r = await call(webhook, { raw: event, headers: { 'x-razorpay-signature': 'nope' } });
  assert.equal(r.code, 401); assert.equal(row.status, 'intake');
  const hsig = crypto.createHmac('sha256', 'hook_secret').update(event).digest('hex');
  shopifyFail = true;
  r = await call(webhook, { raw: event, headers: { 'x-razorpay-signature': hsig } });
  assert.equal(r.code, 200); assert.equal(row.status, 'paid'); assert.equal(row.extra.paid_via, 'webhook');
  assert.match(row.extra.shopify_sync_error, /boom/, 'Shopify failure recorded, payment kept'); assert.equal(tokens, 1, 'token cached');
  shopifyFail = false;
  // replay is harmless
  r = await call(webhook, { raw: event, headers: { 'x-razorpay-signature': hsig } });
  assert.equal(r.code, 200); assert.equal(row.extra.razorpay_payment_id, 'pay_2');

  // webhook: amount mismatch is not marked paid
  row = { id: ID, status: 'intake', report_type: 'career', variant_id: '49632560971991', extra: { razorpay_order_id: 'order_T1', amount_paise: 100 } };
  r = await call(webhook, { raw: event, headers: { 'x-razorpay-signature': hsig } });
  assert.equal(r.data.unmatched, true); assert.equal(row.status, 'intake');

  assert.equal(payment.contact('98765 43210'), '+919876543210');
  console.log('payment tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
