'use strict';
/* =====================================================================
   razorpay.js — minimal Razorpay Orders API client (no SDK dep).
   Server-only keys, set in Vercel env:
     RAZORPAY_KEY_ID          rzp_live_… (public, also sent to the browser)
     RAZORPAY_KEY_SECRET      secret — signs/creates orders, NEVER shipped
     RAZORPAY_WEBHOOK_SECRET  secret set on the Razorpay dashboard webhook
   ===================================================================== */
const crypto = require('crypto');

const KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const enabled = !!(KEY_ID && KEY_SECRET);

function safeEqual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/* Create an order. amount is in paise. Returns { ok, order } or { ok:false, error }. */
async function createOrder(amount, receipt, notes) {
  if (!enabled) return { ok: false, error: 'not-configured' };
  try {
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(KEY_ID + ':' + KEY_SECRET).toString('base64') },
      body: JSON.stringify({ amount, currency: 'INR', receipt: String(receipt).slice(0, 40), notes: notes || {} })
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data || !data.id) return { ok: false, error: 'razorpay ' + r.status };
    return { ok: true, order: data };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* Checkout handler signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
function verifyPayment(orderId, paymentId, signature) {
  if (!enabled || !orderId || !paymentId) return false;
  const expected = crypto.createHmac('sha256', KEY_SECRET).update(orderId + '|' + paymentId).digest('hex');
  return safeEqual(signature, expected);
}

/* Webhook signature: HMAC_SHA256(raw body, webhook secret). */
function verifyWebhook(raw, signature, secret) {
  if (!secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return safeEqual(signature, expected);
}

module.exports = { createOrder, verifyPayment, verifyWebhook, enabled, keyId: KEY_ID };
