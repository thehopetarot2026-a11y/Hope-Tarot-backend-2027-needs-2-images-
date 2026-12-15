'use strict';
/* =====================================================================
   report-pipeline.js — automatic report preparation (phase A).

   A paid order gets one row in `report_jobs`. The worker
   (/api/report-worker) claims a due job, runs ONE step, stores the result
   and queues the next step, so no single run comes near Vercel's time limit.

   Steps:
     chart      calculator summaries (same code as the free calculators;
                nothing is saved as a calculator lead)
     facts      full checked chart dossier (lib/report-facts.js)    - only for report
     findings, summaries, chapters_a/b/c: one AI call each          - types with a
     qa         automatic checks (lib/report-qa.js); failing parts  - writer spec
                go to `revise` once, then qa runs again              (reports/<type>/spec.js)
     handoff    move the order to "in_review" for a person
     pdf        branded A4 PDF (lib/report-pdf.js), saved privately in
                Supabase Storage (bucket "reports")

   Env (Vercel):
     REPORT_AUTOMATION   comma list of report types that start automatically
                         after payment (e.g. "love"). Empty = none; staff can
                         still start one from the Order Desk.
     REPORT_AUTO_DELIVER 1 = when a written report passes every automatic check
                         (and the birth time is reliable), send it on WhatsApp and
                         mark it Delivered without a person. Anything else stays
                         in review. See lib/report-delivery.js.
     REPORT_WORKER_KEY   shared secret for /api/report-worker (also stored in
                         Supabase Vault as 'report_worker_key' for the timer)
     REPORT_WORKER_URL   optional override of the worker address

   Nothing here may break a payment: every public function catches its own
   errors and reports { ok:false } instead of throwing.
   ===================================================================== */
/* calculators (astronomia ephemeris) load lazily: payment functions require this
   module only to enqueue, and must stay light. */
function run(tool, inputs) { return require('./calculators').run(tool, inputs); }

const BASIC_STEPS = ['chart', 'handoff'];
const WRITTEN_STEPS = ['chart', 'facts', 'findings', 'summaries', 'chapters_a', 'chapters_b', 'chapters_c', 'qa', 'pdf', 'handoff'];
const WRITE_PARTS = ['findings', 'summaries', 'chapters_a', 'chapters_b', 'chapters_c'];
const MAX_REVISION_ROUNDS = 1;
function writer() { return require('./report-writer'); }
function stepsFor(type) { return writer().specFor(type) ? WRITTEN_STEPS : BASIC_STEPS; }
const STEPS = BASIC_STEPS;
const MAX_TRIES = 3;
const LIVE_ORDER = ['paid', 'generating', 'regenerate'];
const WORKER_URL = 'https://api.thehopetarot.org/api/report-worker';

/* Calculators whose results make up the chart facts, per report type. */
const PERSON_TOOLS = ['kundli', 'lagnaNavamsa', 'nakshatra', 'moonSign', 'memorablePeriod', 'rahuKetu', 'sadeSati'];
const CHART_TOOLS = {
  love: PERSON_TOOLS,
  career: PERSON_TOOLS,
  'premium-kundli': PERSON_TOOLS,
  couple: PERSON_TOOLS
};

function enabledTypes() {
  return String(process.env.REPORT_AUTOMATION || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}
function autoStarts(type) { return enabledTypes().indexOf(type) !== -1; }

/* A deterministic problem with the customer's details: retrying won't help,
   a person has to fix the details first. */
class NeedsAttention extends Error {}

/* ---------- chart facts ---------- */
function personInputs(order, prefix) {
  const i = order.inputs && typeof order.inputs === 'object' ? order.inputs : {};
  const pick = function (k) { const v = i[prefix + k]; return v == null ? '' : String(v).trim(); };
  const base = prefix ? {} : { name: order.name, dob: order.dob, tob: order.tob, place: order.place, gender: order.gender };
  const p = {
    name: pick('name') || base.name || '',
    dob: pick('dob') || base.dob || '',
    tob: pick('tob') || base.tob || '',
    place: pick('place') || base.place || '',
    gender: pick('gender') || base.gender || ''
  };
  const noTime = !p.tob || p.tob === 'Not known';
  return { inputs: Object.assign({}, p, { tob: noTime ? '12:00' : p.tob.slice(0, 5) }), noonChart: noTime };
}

function chartFor(person, tools, label) {
  const results = {};
  for (const tool of tools) {
    const out = run(tool, person.inputs);
    if (!out.ok) {
      if (out.field === 'place') throw new NeedsAttention((label ? label + ': ' : '') + 'birth place "' + person.inputs.place + '" is not in the city list. Correct the place, then press Run automation.');
      if (out.field === 'dob') throw new NeedsAttention((label ? label + ': ' : '') + 'date of birth looks wrong. Check it, then press Run automation.');
      throw new NeedsAttention((label ? label + ': ' : '') + (out.error || 'chart could not be calculated') + ' (' + tool + ')');
    }
    results[tool] = out.result;
  }
  return {
    name: person.inputs.name, dob: person.inputs.dob, tob: person.noonChart ? '' : person.inputs.tob,
    place: person.inputs.place, gender: person.inputs.gender,
    noon_chart: person.noonChart,
    results
  };
}

function chartFacts(order) {
  const tools = CHART_TOOLS[order.report_type] || PERSON_TOOLS;
  const facts = { report_type: order.report_type, calculated_at: new Date().toISOString(), zodiac: 'Lahiri sidereal', people: [] };
  if (order.report_type === 'couple') {
    facts.people.push(chartFor(personInputs(order, 'a_'), tools, 'Person 1'));
    facts.people.push(chartFor(personInputs(order, 'b_'), tools, 'Person 2'));
    const a = personInputs(order, 'a_').inputs, b = personInputs(order, 'b_').inputs;
    const role = (order.inputs && order.inputs.first_role) || '';
    if (role === 'bride' || role === 'groom') {
      const m = run('matchMaking', { name: a.name, dob: a.dob, tob: a.tob, place: a.place, partner: b.name, partner_dob: b.dob, partner_tob: b.tob, partner_place: b.place, first_role: role });
      if (m.ok) facts.match = m.result;
    }
  } else {
    facts.people.push(chartFor(personInputs(order, ''), tools, ''));
  }
  return facts;
}

/* ---------- store helpers ---------- */
function summary(job, status, message) {
  return { job_id: job.id, status, step: job.step, message: message || '', updated_at: new Date().toISOString() };
}

async function setAutomation(db, orderId, value) {
  await db.update('report_orders', orderId, { automation: value });
}

/* Create (or reuse) the live job for an order. */
async function enqueue(db, order, why) {
  try {
    const live = await db.select('report_jobs', 'order_id=eq.' + encodeURIComponent(order.id) + '&status=in.(queued,running)&select=id,status,step&limit=1');
    if (live.ok && live.rows.length) return { ok: true, job: live.rows[0], existing: true };
    const made = await db.insert('report_jobs', { order_id: order.id, step: stepsFor(order.report_type)[0], status: 'queued', data: { started_by: why || 'payment' } });
    if (!made.ok || !made.row) return { ok: false, error: made.error || 'insert failed' };
    await setAutomation(db, order.id, summary(made.row, 'queued', 'Waiting to start'));
    return { ok: true, job: made.row };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* ---------- steps ---------- */
const HANDLERS = {
  async chart(ctx) {
    const facts = chartFacts(ctx.order);
    return { data: { chart: facts }, message: 'Chart calculated' + (facts.people.some(function (p) { return p.noon_chart; }) ? ' (no birth time: noon chart)' : '') };
  },
  async facts(ctx) {
    const o = ctx.order;
    if (o.report_type === 'couple') throw new NeedsAttention('Written Couple reports are not set up yet.');
    const person = personInputs(o, '');
    let facts;
    try {
      facts = require('./report-facts').buildFacts({ name: o.name, dob: person.inputs.dob, tob: person.noonChart ? '' : person.inputs.tob, place: person.inputs.place });
    } catch (e) {
      if (e.field) throw new NeedsAttention((e.field === 'place' ? 'Birth place "' + person.inputs.place + '" is not in the city list' : e.message) + '. Correct it, then press Run automation.');
      throw e;
    }
    return { data: { facts }, message: 'Chart dossier ready (' + facts.notable_features.length + ' notable features)' + (facts.birth.time_known ? '' : ', no birth time: limited report') };
  },
  async qa(ctx) {
    const d = ctx.job.data || {};
    const spec = writer().specFor(ctx.order.report_type);
    const result = require('./report-qa').run(d.parts || {}, d.facts, ctx.order, spec);
    const rounds = d.revision_rounds || 0;
    const qaLog = (d.qa_log || []).concat([{ at: new Date().toISOString(), pass: result.pass, problems: result.problems.length }]);
    if (!result.pass && rounds < MAX_REVISION_ROUNDS) {
      const parts = WRITE_PARTS.filter(function (k) { return k !== 'findings' && result.problems.some(function (p) { return p.part === k; }); });
      if (parts.length) return { next: 'revise', data: { qa: result, qa_log: qaLog, revise_queue: parts, revision_rounds: rounds + 1 }, message: result.problems.length + ' check(s) failed, rewriting ' + parts.join(', ') };
    }
    return { data: { qa: result, qa_log: qaLog }, message: result.pass ? 'All automatic checks passed' : result.problems.length + ' check(s) still failing after rewrite, reviewer must look' };
  },
  async revise(ctx) {
    const d = ctx.job.data || {};
    const queue = (d.revise_queue || []).slice();
    const key = queue.shift();
    if (!key) return { next: 'qa', message: 'Nothing to rewrite' };
    const problems = ((d.qa && d.qa.problems) || []).filter(function (p) { return p.part === key; });
    const out = await writer().writePart(ctx.order.report_type, key, { order: ctx.order, facts: d.facts, parts: d.parts || {}, revise: { previous: (d.parts || {})[key], problems }, fallback: ctx.job.attempts >= 3 });
    const parts = Object.assign({}, d.parts || {}); parts[key] = out.json;
    const meta = Object.assign({}, d.part_meta || {}); meta[key] = out.meta;
    return { next: queue.length ? 'revise' : 'qa', data: { parts, part_meta: meta, revise_queue: queue }, message: 'Rewrote ' + key + ' in ' + Math.round(out.meta.ms / 1000) + ' s' };
  },
  async pdf(ctx) {
    const d = ctx.job.data || {};
    const spec = writer().specFor(ctx.order.report_type);
    const t0 = Date.now();
    const built = await require('./report-pdf').buildPdf({ order: ctx.order, facts: d.facts, parts: d.parts || {}, spec });
    const file = ctx.order.report_type + '/' + ctx.order.id + '/draft-' + new Date().toISOString().replace(/[:.]/g, '-') + '.pdf';
    const up = await require('./storage').upload(file, built.pdf, 'application/pdf');
    if (!up.ok) throw new Error('could not save the PDF: ' + up.error);
    return { data: { pdf: { path: file, pages: built.pages, bytes: built.pdf.length, sections: built.sections, at: new Date().toISOString(), ms: Date.now() - t0 } }, message: 'PDF built: ' + built.pages + ' pages in ' + Math.round((Date.now() - t0) / 1000) + ' s' };
  },
  async handoff(ctx) {
    const r = await ctx.db.updateWhere('report_orders',
      'id=eq.' + encodeURIComponent(ctx.order.id) + '&status=in.(' + LIVE_ORDER.join(',') + ')',
      { status: 'in_review' });
    if (!r.ok) throw new Error('could not move order to review');
    const qa = (ctx.job.data || {}).qa;
    if (!qa) return { message: 'Ready for review (chart data only: no AI writer for this report type yet)' };
    // Optional hands-free finish (REPORT_AUTO_DELIVER=1): clean drafts go straight to the customer.
    const auto = await require('./report-delivery').autoComplete(ctx.db, ctx.order, ctx.job);
    if (auto.done) return { message: 'Delivered automatically: all checks passed and the PDF was sent on WhatsApp' };
    if (auto.held && auto.held !== 'auto-delivery is off') return { message: 'Held for a person: ' + auto.held };
    return { message: qa.pass ? 'Draft ready for review: all automatic checks passed' : 'Draft ready for review: ' + qa.problems.length + ' automatic check(s) failing, see the QA notes' };
  }
};

WRITE_PARTS.forEach(function (key) {
  HANDLERS[key] = async function (ctx) {
    const d = ctx.job.data || {};
    if (!d.facts) throw new NeedsAttention('Chart dossier missing. Press Run automation to start again.');
    const out = await writer().writePart(ctx.order.report_type, key, { order: ctx.order, facts: d.facts, parts: d.parts || {}, fallback: ctx.job.attempts >= 3 });
    const parts = Object.assign({}, d.parts || {}); parts[key] = out.json;
    const meta = Object.assign({}, d.part_meta || {}); meta[key] = out.meta;
    return { data: { parts, part_meta: meta }, message: 'Wrote ' + key.replace('_', ' ') + ' in ' + Math.round(out.meta.ms / 1000) + ' s' };
  };
});

async function finishStep(db, job, out, steps) {
  const idx = steps.indexOf(job.step);
  const next = out.next !== undefined ? out.next : steps[idx + 1];
  const data = Object.assign({}, job.data || {}, out.data || {});
  const patch = next
    ? { step: next, status: 'queued', attempts: 0, run_after: new Date().toISOString(), locked_until: null, last_error: null, data, updated_at: new Date().toISOString() }
    : { status: 'done', locked_until: null, last_error: null, data, updated_at: new Date().toISOString() };
  await db.updateWhere('report_jobs', 'id=eq.' + encodeURIComponent(job.id) + '&status=eq.running', patch);
  const shown = Object.assign({}, job, { step: next || job.step });
  await setAutomation(db, job.order_id, summary(shown, next ? 'running' : 'done', out.message));
}

async function failStep(db, job, err) {
  const msg = String(err && err.message || err).slice(0, 500);
  const now = new Date().toISOString();
  if (err instanceof NeedsAttention || err.retriable === false) {
    await db.updateWhere('report_jobs', 'id=eq.' + encodeURIComponent(job.id), { status: 'needs_attention', locked_until: null, last_error: msg, updated_at: now });
    await setAutomation(db, job.order_id, summary(job, 'needs_attention', msg));
    return;
  }
  // A busy AI service (429/503) gets more patience: up to 7 tries over about an hour.
  const limit = err && err.busy ? 7 : MAX_TRIES;
  if (job.attempts < limit) {
    const wait = Math.min(Math.pow(2, job.attempts), 20) * 60000; // 2, 4, 8, 16, 20, 20 min
    await db.updateWhere('report_jobs', 'id=eq.' + encodeURIComponent(job.id), { status: 'queued', locked_until: null, last_error: msg, run_after: new Date(Date.now() + wait).toISOString(), updated_at: now });
    await setAutomation(db, job.order_id, summary(job, 'retrying', 'Try ' + job.attempts + ' failed, retrying: ' + msg));
    return;
  }
  await db.updateWhere('report_jobs', 'id=eq.' + encodeURIComponent(job.id), { status: 'failed', locked_until: null, last_error: msg, updated_at: now });
  await setAutomation(db, job.order_id, summary(job, 'failed', 'Stopped after ' + limit + ' tries: ' + msg));
}

/* Run one claimed job's current step. */
async function runJob(db, job) {
  const found = await db.selectById('report_orders', job.order_id);
  if (!found.ok) { await failStep(db, job, new Error('could not read order')); return 'error'; }
  const order = found.row;
  if (order && job.step === 'handoff' && order.status === 'in_review') {
    // Already handed over (e.g. a repeated run): just close the job.
    await db.updateWhere('report_jobs', 'id=eq.' + encodeURIComponent(job.id) + '&status=eq.running', { status: 'done', locked_until: null, updated_at: new Date().toISOString() });
    return 'ok';
  }
  if (!order || LIVE_ORDER.indexOf(order.status) === -1) {
    // Order was cancelled, delivered or reviewed by hand meanwhile: stop quietly.
    await db.updateWhere('report_jobs', 'id=eq.' + encodeURIComponent(job.id) + '&status=eq.running', { status: 'cancelled', locked_until: null, updated_at: new Date().toISOString() });
    if (order) await setAutomation(db, order.id, summary(job, 'stopped', 'Stopped: order is now "' + order.status + '"'));
    return 'cancelled';
  }
  if (order.status !== 'generating') {
    await db.updateWhere('report_orders', 'id=eq.' + encodeURIComponent(order.id) + '&status=eq.' + encodeURIComponent(order.status), { status: 'generating' });
  }
  const handler = HANDLERS[job.step];
  try {
    if (!handler) throw new NeedsAttention('Unknown step "' + job.step + '"');
    const out = await handler({ db, job, order });
    await finishStep(db, job, out || {}, stepsFor(order.report_type));
    return 'ok';
  } catch (e) {
    await failStep(db, job, e);
    return 'error';
  }
}

/* Work through due jobs until the time budget runs out. */
async function tick(db, budgetMs) {
  const until = Date.now() + (budgetMs || 240000);
  const done = [];
  const started = Date.now();
  while (Date.now() < until) {
    // An AI step can take minutes: after a slow step, stop and let a fresh
    // invocation (kick / timer) continue, so no step is cut off at 300 s.
    if (Date.now() - started > 20000) return { ok: true, ran: done, budgetLeft: 0 };
    const c = await db.rpc('claim_report_job', { lock_seconds: 290 });
    if (!c.ok || !c.rows.length) break;
    done.push({ job: c.rows[0].id, step: c.rows[0].step, result: await runJob(db, c.rows[0]) });
  }
  return { ok: true, ran: done, budgetLeft: until - Date.now() };
}

/* Poke the worker (it answers at once and works in the background). */
async function kick() {
  const key = process.env.REPORT_WORKER_KEY;
  if (!key) return { ok: false, skipped: true };
  try {
    const r = await fetch(process.env.REPORT_WORKER_URL || WORKER_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-worker-key': key },
      body: '{"source":"kick"}', signal: AbortSignal.timeout(4000)
    });
    return { ok: r.ok, status: r.status };
  } catch (e) { return { ok: false }; }
}

/* Called once when an order becomes paid. */
async function onPaid(db, order) {
  try {
    if (!order || !autoStarts(order.report_type)) return { ok: true, skipped: true };
    const q = await enqueue(db, order, 'payment');
    if (q.ok) await kick();
    return q;
  } catch (e) { console.error('report automation enqueue failed', e && e.message); return { ok: false }; }
}

module.exports = { STEPS, stepsFor, WRITTEN_STEPS, enabledTypes, autoStarts, chartFacts, personInputs, enqueue, runJob, tick, kick, onPaid, NeedsAttention, _handlers: HANDLERS };
