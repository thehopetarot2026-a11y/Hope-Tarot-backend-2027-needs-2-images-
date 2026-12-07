'use strict';
const assert = require('node:assert/strict');
process.env.ORDERS_ADMIN_KEY = 'desk-key-test';
const db = require('../lib/db');
const handler = require('../api/orders');
const ID = '11111111-2222-4333-8444-555555555555';
let row = { id: ID, status: 'paid', extra: { paid_at: '2026-10-20T10:00:00Z' } }, queries = [];
db.enabled = true;
db.select = async (t, q) => { queries.push(q); return { ok: true, rows: [row] }; };
db.selectById = async () => ({ ok: true, row });
db.updateWhere = async (t, q, patch) => { if (!q.includes('status=eq.' + row.status)) return { ok: true, row: null }; row = Object.assign({}, row, patch); return { ok: true, row }; };
function call(method, { key = 'desk-key-test', query = {}, body, ip = '1.1.1.1' } = {}) {
  const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, json(v) { this.body = v; return this; } };
  return handler({ method, query, body, headers: { 'x-admin-key': key, 'x-forwarded-for': ip } }, res).then(() => res);
}
(async () => {
  assert.equal((await call('GET', { key: 'wrong' })).code, 401);
  const listed = await call('GET');
  assert.equal(listed.code, 200);
  assert.match(queries.pop(), /status=in\.\(paid,generating,in_review,regenerate\)/);
  await call('GET', { query: { status: 'intake' } }).then(r => assert.equal(r.code, 400));
  assert.equal((await call('POST', { body: { id: ID, status: 'intake' } })).code, 400);
  const moved = await call('POST', { body: { id: ID, status: 'in_review', note: 'checked' } });
  assert.equal(moved.code, 200); assert.equal(row.status, 'in_review'); assert.equal(row.extra.desk_log[0].to, 'in_review');
  const done = await call('POST', { body: { id: ID, status: 'delivered' } });
  assert.equal(done.code, 200); assert.ok(row.delivered_at);
  row = Object.assign({}, row, { status: 'intake' });
  assert.equal((await call('POST', { body: { id: ID, status: 'delivered' } })).code, 409);
  for (let i = 0; i < 10; i++) await call('GET', { key: 'bad', ip: '9.9.9.9' });
  assert.equal((await call('GET', { ip: '9.9.9.9' })).code, 429);
  console.log('order desk tests passed: auth, lockout, open-order filter, status moves, history, delivered_at, unpaid rows protected');
})().catch(e => { console.error(e); process.exitCode = 1; });
