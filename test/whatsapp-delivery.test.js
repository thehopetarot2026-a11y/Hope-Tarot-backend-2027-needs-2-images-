'use strict';
const assert = require('node:assert/strict');
process.env.ORDERS_ADMIN_KEY = 'desk-key-test';
process.env.AISENSY_CAMPAIGN_API_KEY = 'key-test';
process.env.AISENSY_REPORT_CAMPAIGN = 'report_delivery_v1';

const db = require('../lib/db');
const storage = require('../lib/storage');
const whatsapp = require('../lib/whatsapp');
const delivery = require('../lib/report-delivery');
const handler = require('../api/orders');

const ID = '11111111-2222-4333-8444-555555555555';
const base = { id: ID, status: 'in_review', name: 'Asha Verma', phone: '+91 98765 43210', report_title: '2027 Yearly Horoscope Report', extra: {} };
let row, jobs, sends, signed;
function reset(over) { row = Object.assign({}, base, over || {}); row.extra = Object.assign({}, (over && over.extra) || {}); jobs = [{ pdf: { path: 'yearly-2027/' + ID + '/v1.pdf' } }]; sends = []; signed = []; }
db.enabled = true;
db.selectById = async () => ({ ok: true, row });
db.select = async (t) => ({ ok: true, rows: t === 'report_jobs' ? jobs : [row] });
// Mimic the PostgREST claim filter on extra->>wa_state / wa_claim_at.
db.updateWhere = async (t, q, patch) => {
  if (q.includes('status=eq.') && !q.includes('status=eq.' + row.status)) return { ok: true, row: null };
  if (q.includes('or=(extra->>wa_state.is.null')) {
    const st = row.extra.wa_state, at = row.extra.wa_claim_at;
    const stuck = st === 'sending' && at && at < decodeURIComponent(q.match(/wa_claim_at\.lt\.([^)]+)\)/)[1]);
    if (!(st == null || st === 'failed' || stuck)) return { ok: true, row: null };
  }
  row = Object.assign({}, row, patch);
  return { ok: true, row };
};
storage.signedUrl = async (path, secs, name) => { signed.push({ path, secs, name }); return { ok: true, url: 'https://files.example/sign/' + path + '?token=t' }; };
global.fetch = async (url, opts) => { sends.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({ success: 'true', submitted_message_id: 'wamid.1' }) }; };

function call(body, { key = 'desk-key-test', ip = '2.2.2.2' } = {}) {
  const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, json(v) { this.body = v; return this; } };
  return handler({ method: 'POST', query: {}, body, headers: { 'x-admin-key': key, 'x-forwarded-for': ip } }, res).then(() => res);
}

(async () => {
  // number handling
  assert.equal(whatsapp.destination('+91 98765 43210'), '919876543210');
  assert.equal(whatsapp.destination('09876543210'), '919876543210');
  assert.equal(whatsapp.destination('12345'), null);
  assert.equal(whatsapp.destination('5551234'), null);
  assert.equal(whatsapp.flat('a\nb\t c', 10, 'x'), 'a b c');
  assert.equal(whatsapp.flat('  ', 10, 'x'), 'x');

  // 1. sends the system-built PDF, once, with the right template values
  reset();
  let out = await delivery.deliver(db, row);
  assert.equal(out.ok, true); assert.equal(out.sent, true);
  assert.equal(sends.length, 1);
  assert.equal(sends[0].campaignName, 'report_delivery_v1');
  assert.equal(sends[0].destination, '919876543210');
  assert.deepEqual(sends[0].templateParams, ['Asha', '2027 Yearly Horoscope Report']);
  assert.match(sends[0].media.url, /^https:\/\/files\.example\/sign\//);
  assert.equal(sends[0].media.filename, '2027 Yearly Horoscope Report.pdf');
  assert.equal(signed[0].secs, 86400);
  assert.equal(row.extra.wa_state, 'sent'); assert.equal(row.extra.wa_msg_id, 'wamid.1'); assert.ok(row.extra.wa_at);

  // 2. a repeat does not send a second copy
  out = await delivery.deliver(db, row);
  assert.equal(out.skipped, true); assert.equal(sends.length, 1);
  // ...unless staff press "Send again"
  out = await delivery.deliver(db, row, { force: true });
  assert.equal(out.sent, true); assert.equal(sends.length, 2);

  // 3. no PDF built → clear error, nothing sent, can retry after fixing
  reset(); jobs = [];
  out = await delivery.deliver(db, row);
  assert.equal(out.ok, false); assert.equal(out.error, 'no_pdf'); assert.equal(sends.length, 0);
  assert.equal(row.extra.wa_state, 'failed');
  // staff supplies a https link for a hand-made PDF
  out = await delivery.deliver(db, row, { pdfUrl: 'https://files.example/handmade.pdf' });
  assert.equal(out.sent, true); assert.equal(sends[0].media.url, 'https://files.example/handmade.pdf');
  reset(); jobs = [];
  out = await delivery.deliver(db, row, { pdfUrl: 'http://insecure.example/a.pdf' });
  assert.equal(out.ok, false); assert.match(out.error, /https/); assert.equal(sends.length, 0);

  // 4. guard rails: unpaid / wrong state / bad number / not configured
  reset({ status: 'intake' }); assert.equal((await delivery.deliver(db, row)).ok, false);
  reset({ status: 'paid' });   assert.equal((await delivery.deliver(db, row)).ok, false);
  reset({ phone: '123' });     assert.match((await delivery.deliver(db, row)).error, /number/);
  assert.equal(sends.length, 0);
  reset(); delete process.env.AISENSY_REPORT_CAMPAIGN;
  assert.match((await delivery.deliver(db, row)).error, /not set up/); assert.equal(sends.length, 0);
  process.env.AISENSY_REPORT_CAMPAIGN = 'report_delivery_v1';

  // 5. AiSensy refusing the message is recorded and can be retried
  reset();
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ success: 'false', message: 'Template not live' }) });
  out = await delivery.deliver(db, row);
  assert.equal(out.ok, false); assert.equal(row.extra.wa_state, 'failed'); assert.match(row.extra.wa_error, /Template not live/);
  global.fetch = realFetch;
  out = await delivery.deliver(db, row);
  assert.equal(out.sent, true); assert.equal(row.extra.wa_state, 'sent');

  // 6. a claim abandoned long ago (crashed function) can be taken over; a fresh one cannot
  reset({ extra: { wa_state: 'sending', wa_claim_at: new Date().toISOString() } });
  assert.equal((await delivery.deliver(db, row)).skipped, true); assert.equal(sends.length, 0);
  reset({ extra: { wa_state: 'sending', wa_claim_at: new Date(Date.now() - 3600e3).toISOString() } });
  assert.equal((await delivery.deliver(db, row)).sent, true);

  // 7. the desk endpoint
  reset();
  assert.equal((await call({ id: ID, action: 'send_whatsapp' }, { key: 'wrong' })).code, 401);
  assert.equal((await call({ id: 'bad', action: 'send_whatsapp' })).code, 400);
  let r = await call({ id: ID, action: 'send_whatsapp' });
  assert.equal(r.code, 200); assert.equal(r.body.sent, true); assert.equal(sends.length, 1);
  reset(); jobs = [];
  r = await call({ id: ID, action: 'send_whatsapp' });
  assert.equal(r.code, 422); assert.equal(r.body.error, 'no_pdf');
  reset({ status: 'intake' });
  assert.equal((await call({ id: ID, action: 'send_whatsapp' })).code, 409);

  // 8. marking Delivered sends only when switched on
  reset(); delete process.env.REPORT_WHATSAPP_ON_DELIVERED;
  r = await call({ id: ID, status: 'delivered' });
  assert.equal(r.code, 200); assert.equal(r.body.whatsapp, 'off'); assert.equal(sends.length, 0);
  reset(); process.env.REPORT_WHATSAPP_ON_DELIVERED = '1';
  r = await call({ id: ID, status: 'delivered' });
  assert.equal(r.code, 200); assert.equal(r.body.whatsapp, 'sending');
  await new Promise((ok) => setTimeout(ok, 50)); // the background send
  assert.equal(sends.length, 1); assert.equal(row.extra.wa_state, 'sent');
  reset();
  r = await call({ id: ID, status: 'delivered', whatsapp: false });
  assert.equal(r.body.whatsapp, 'off'); assert.equal(sends.length, 0);

  console.log('whatsapp delivery tests passed: send once, resend on request, no-PDF, hand-made link, guards, failure+retry, stuck claim, desk endpoint, auto-on-delivered switch');
})().catch((e) => { console.error(e); process.exitCode = 1; });
