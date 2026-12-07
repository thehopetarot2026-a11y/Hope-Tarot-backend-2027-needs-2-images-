'use strict';
/* =====================================================================
   shopify-admin.js — mirror a Razorpay-paid report into Shopify as a paid
   order, so it shows in Shopify admin as well as Supabase.
   Auth (Dev Dashboard app installed on the store, scope write_orders):
     SHOPIFY_STORE          ns2gsk-ky.myshopify.com
     SHOPIFY_CLIENT_ID      app client id
     SHOPIFY_CLIENT_SECRET  app client secret (server-only)
   or a legacy admin token in SHOPIFY_ADMIN_TOKEN. Not configured = skipped.
   ===================================================================== */
const STORE = process.env.SHOPIFY_STORE || 'ns2gsk-ky.myshopify.com';
const API_VERSION = '2026-07';
let cached = { token: '', until: 0 };

function configured() {
  return !!(process.env.SHOPIFY_ADMIN_TOKEN || (process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET));
}

async function token() {
  if (process.env.SHOPIFY_ADMIN_TOKEN) return process.env.SHOPIFY_ADMIN_TOKEN;
  if (cached.token && Date.now() < cached.until) return cached.token;
  const r = await fetch('https://' + STORE + '/admin/oauth/access_token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.SHOPIFY_CLIENT_ID, client_secret: process.env.SHOPIFY_CLIENT_SECRET, grant_type: 'client_credentials' }).toString()
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || !data.access_token) throw Error('shopify-token ' + r.status);
  cached = { token: data.access_token, until: Date.now() + Math.max(60, (data.expires_in || 3600) - 300) * 1000 };
  return cached.token;
}

const MUTATION = `mutation($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
  orderCreate(order: $order, options: $options) {
    userErrors { field message }
    order { id name lineItems(first: 1) { nodes { id } } }
  }
}`;

/* Human-readable line-item properties from the saved intake (same labels the
   cart flow used). */
function properties(row) {
  const out = [], seen = new Set();
  const add = (name, value) => { if (value && !seen.has(name)) { seen.add(name); out.push({ name, value: String(value).slice(0, 250) }); } };
  add('Full Name', row.name); add('Gender', row.gender); add('Place of Birth', row.place);
  add('WhatsApp Number', row.phone); add('Date of Birth', row.dob); add('Time of Birth', row.tob || (row.inputs && row.inputs.tob === '' ? 'Not known' : ''));
  add('Report Language', row.language); add('Delivery Email', row.email);
  const i = row.inputs || {};
  const labels = { a_name: 'Your Name', b_name: "Partner's Name", a_dob: 'Your Date of Birth', b_dob: "Partner's Date of Birth", a_tob: 'Your Time of Birth', b_tob: "Partner's Time of Birth", a_place: 'Your Place of Birth', b_place: "Partner's Place of Birth", target_year: 'Forecast Year', current_role: 'Current role / industry', planning_horizon: 'Planning horizon (months)', gender_pref: 'Name for', style: 'Name style', surname: 'Surname', avoid: 'Avoid', professional_spelling: 'Professional spelling', nickname: 'Nickname', native_spelling: 'Native spelling', use_case: 'Main use' };
  Object.keys(labels).forEach((k) => add(labels[k], i[k]));
  add('_intake_id', row.id); add('_report_type', row.report_type);
  return out;
}

/* Returns { ok, orderId, lineId, name } or { ok:false, skipped|error }. */
async function createPaidOrder(row, report, payment) {
  if (!configured()) return { ok: false, skipped: true };
  try {
    const amount = (payment.amount / 100).toFixed(2);
    const order = {
      currency: 'INR',
      email: row.email || undefined,
      financialStatus: 'PAID',
      sourceIdentifier: row.id,
      note: 'Paid on thehopetarot.org via Razorpay (' + payment.paymentId + ').',
      tags: ['razorpay-direct', 'report'],
      lineItems: [{ variantId: 'gid://shopify/ProductVariant/' + report.variant, quantity: 1, requiresShipping: false, properties: properties(row) }],
      transactions: [{ kind: 'SALE', status: 'SUCCESS', gateway: 'Razorpay', authorizationCode: payment.paymentId, amountSet: { shopMoney: { amount, currencyCode: 'INR' } } }]
    };
    const r = await fetch('https://' + STORE + '/admin/api/' + API_VERSION + '/graphql.json', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await token() },
      body: JSON.stringify({ query: MUTATION, variables: { order, options: { sendReceipt: true, inventoryBehaviour: 'BYPASS' } } })
    });
    const data = await r.json().catch(() => null);
    const res = data && data.data && data.data.orderCreate;
    if (!r.ok || !res) return { ok: false, error: 'shopify ' + r.status + ' ' + JSON.stringify((data && data.errors) || '').slice(0, 300) };
    if (res.userErrors && res.userErrors.length) return { ok: false, error: JSON.stringify(res.userErrors).slice(0, 300) };
    const gid = res.order.id, line = res.order.lineItems.nodes[0];
    return { ok: true, orderId: gid.split('/').pop(), lineId: line ? line.id.split('/').pop() : null, name: res.order.name };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

module.exports = { createPaidOrder, configured, properties };
