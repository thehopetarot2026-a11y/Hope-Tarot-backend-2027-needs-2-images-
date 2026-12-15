'use strict';
const assert = require('node:assert/strict');
process.env.AISENSY_CAMPAIGN_API_KEY = 'key-test';
process.env.AISENSY_REPORT_CAMPAIGN = 'report_delivery_v1';

const storage = require('../lib/storage');
const delivery = require('../lib/report-delivery');
const pipeline = require('../lib/report-pipeline');

const ID = '11111111-2222-4333-8444-555555555555';
let row, sends;
function fresh(over) {
  row = Object.assign({ id: ID, status: 'generating', name: 'Asha Verma', phone: '9876543210', report_type: 'love', report_title: 'Love Report', extra: {} }, over || {});
  sends = [];
}
const db = {
  enabled: true,
  selectById: async () => ({ ok: true, row }),
  select: async (t) => ({ ok: true, rows: t === 'report_jobs' ? [{ pdf: { path: 'love/' + ID + '/draft.pdf' } }] : [row] }),
  updateWhere: async (t, q, patch) => {
    const m = q.match(/status=(?:eq\.|in\.\()([a-z_,]+)/);
    if (m && m[1].split(',').indexOf(row.status) === -1) return { ok: true, row: null };
    if (q.includes('or=(extra->>wa_state.is.null') && row.extra.wa_state === 'sent') return { ok: true, row: null };
    row = Object.assign({}, row, patch); return { ok: true, row };
  }
};
storage.signedUrl = async (p) => ({ ok: true, url: 'https://files.example/' + p });
global.fetch = async (u, o) => { sends.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ success: 'true', submitted_message_id: 'wamid.9' }) }; };

const goodJob = () => ({ data: { qa: { pass: true, problems: [] }, pdf: { path: 'love/' + ID + '/draft.pdf', pages: 30 }, facts: { birth: { time_known: true }, sensitivity: { ascendant_stable: true } } } });
const handoff = (job) => pipeline._handlers.handoff({ db, order: row, job });

(async () => {
  // off by default: goes to review, nothing sent
  delete process.env.REPORT_AUTO_DELIVER; fresh();
  let out = await handoff(goodJob());
  assert.equal(row.status, 'in_review'); assert.equal(sends.length, 0); assert.match(out.message, /ready for review/i);

  process.env.REPORT_AUTO_DELIVER = '1';

  // clean report: sent on WhatsApp, then marked Delivered with a history note
  fresh();
  out = await handoff(goodJob());
  assert.equal(sends.length, 1); assert.equal(sends[0].destination, '919876543210');
  assert.equal(row.status, 'delivered'); assert.ok(row.delivered_at);
  assert.equal(row.extra.wa_state, 'sent');
  assert.match(row.extra.desk_log[row.extra.desk_log.length - 1].note, /^Auto:/);
  assert.match(out.message, /Delivered automatically/);

  // each safety hold leaves it in review, sends nothing, and says why
  const cases = [
    ['failed checks', (j) => { j.data.qa = { pass: false, problems: [{}] }; }, /checks did not all pass/],
    ['no pdf', (j) => { delete j.data.pdf; }, /no PDF/],
    ['unknown birth time', (j) => { j.data.facts.birth.time_known = false; }, /birth time unknown/],
    ['unstable rising sign', (j) => { j.data.facts.sensitivity.ascendant_stable = false; }, /rising-sign/]
  ];
  for (const [name, mutate, re] of cases) {
    fresh(); const j = goodJob(); mutate(j);
    out = await handoff(j);
    assert.equal(row.status, 'in_review', name); assert.equal(sends.length, 0, name);
    assert.match(out.message, /Held for a person/, name); assert.match(out.message, re, name);
  }

  // WhatsApp not accepted: stays in review (never "Delivered" without a send)
  fresh();
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ success: 'false', message: 'Template not live' }) });
  out = await handoff(goodJob());
  assert.equal(row.status, 'in_review'); assert.equal(row.extra.wa_state, 'failed'); assert.match(out.message, /Held for a person: WhatsApp send failed/);
  global.fetch = realFetch;

  // no valid number: stays in review
  fresh({ phone: '123' });
  out = await handoff(goodJob());
  assert.equal(row.status, 'in_review'); assert.equal(sends.length, 0);

  // chart-only types (no writer, no qa) are untouched by auto-delivery
  fresh();
  out = await handoff({ data: { chart: {} } });
  assert.equal(row.status, 'in_review'); assert.equal(sends.length, 0); assert.match(out.message, /chart data only/);

  console.log('auto-delivery tests passed: off by default, clean report sent+delivered, 4 holds, failed send stays in review, bad number, chart-only untouched');
})().catch((e) => { console.error(e); process.exitCode = 1; });
