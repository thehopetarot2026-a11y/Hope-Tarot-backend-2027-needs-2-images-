'use strict';
/* =====================================================================
   /api/horoscope-generate — generate + store horoscope articles.

   Auth (one of):
     - header  x-admin-key: <HOROSCOPE_ADMIN_KEY>          (manual regen)
     - header  Authorization: Bearer <CRON_SECRET>          (Vercel cron)

   Query:
     period=daily|weekly|monthly|half-yearly   (required)
     sign=aries|…                              (optional; default = all 12)
     status=draft|published                    (optional; default from
                                                HOROSCOPE_AUTOPUBLISH: '1' => published)
     force=1                                    (regenerate even if a fresh row exists)

   Idempotent: skips a slot that already has a draft/scheduled/published row
   unless force=1. Never throws to the caller; returns a per-sign report.
   Keys live only in Vercel env — never in the theme.
   ===================================================================== */
const llm = require('../lib/horoscope-llm');
const store = require('../lib/horoscope-store');
const db = require('../lib/db');

function authorized(req) {
  const admin = process.env.HOROSCOPE_ADMIN_KEY;
  const cron = process.env.CRON_SECRET;
  const h = req.headers || {};
  if (admin && h['x-admin-key'] === admin) return true;
  if (cron && h.authorization === 'Bearer ' + cron) return true;
  return false;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Use GET or POST.' }); return; }
  if (!authorized(req)) { res.status(401).json({ ok: false, error: 'Unauthorized.' }); return; }
  if (!db.enabled) { res.status(503).json({ ok: false, error: 'Supabase not configured.' }); return; }
  if (String((req.query || {}).probe || '') === '1') {
    const q0 = req.query;
    res.status(200).json(await llm.probe({ maxTokens: Number(q0.max_tokens) || 20, json: q0.json === '1', thinkingOff: q0.thinking_off === '1', stream: q0.stream === '1', timeoutMs: Number(q0.timeout_ms) || 45000, model: q0.model, sign: q0.sign, period: q0.period }));
    return;
  }

  const q = req.query || {};
  const period = String(q.period || '').toLowerCase();
  if (llm.PERIODS.indexOf(period) === -1) { res.status(400).json({ ok: false, error: 'bad period' }); return; }

  const one = String(q.sign || '').toLowerCase();
  const signs = one ? [one] : llm.SIGNS.slice();
  if (one && llm.SIGNS.indexOf(one) === -1) { res.status(400).json({ ok: false, error: 'bad sign' }); return; }

  const autopublish = process.env.HOROSCOPE_AUTOPUBLISH === '1';
  const status = String(q.status || (autopublish ? 'published' : 'draft')).toLowerCase();
  const force = String(q.force || '') === '1';
  const range = store.periodRange(period);
  const origin = process.env.PUBLIC_SITE_ORIGIN || '';

  // time budget: a single invocation stops before the platform kills it, so a
  // slow model never truncates mid-write. Repeated runs are idempotent and fill
  // the remaining signs. Default ~250s (under the vercel.json maxDuration of 300).
  const budgetMs = Number(process.env.HOROSCOPE_GEN_BUDGET_MS || 250000);
  const startedAll = Date.now();

  const report = [];
  for (const sign of signs) {
    if (Date.now() - startedAll > budgetMs) { report.push({ sign, skipped: 'budget' }); continue; }
    try {
      if (!force) {
        const exists = await store.existsFresh(sign, period, range);
        if (exists.ok && exists.row) { report.push({ sign, skipped: 'exists' }); continue; }
      }
      const gen = await llm.generate(sign, period, range);
      if (!gen.ok) {
        // record the failure so monitoring can see it; keep any prior published row intact
        await db.upsert(store.TABLE, {
          sign, period, period_start: range.start, period_end: range.end,
          status: 'failed', generation: { error: gen.error, problems: gen.problems || [] }
        }, 'sign,period,period_start');
        report.push({ sign, ok: false, error: gen.error });
        continue;
      }
      const saved = await store.save(sign, period, range, gen.article, gen.meta, status, origin);
      report.push({ sign, ok: saved.ok, status, provider: gen.meta.provider, latency_ms: gen.meta.latency_ms, error: saved.ok ? undefined : saved.error });
    } catch (e) {
      report.push({ sign, ok: false, error: String(e && e.message || e) });
    }
  }

  const failures = report.filter(function (r) { return r.ok === false; }).length;
  res.status(failures && failures === signs.length ? 502 : 200).json({
    ok: failures < signs.length,
    period, range, status, generated: report.filter(function (r) { return r.ok; }).length,
    skipped: report.filter(function (r) { return r.skipped; }).length,
    failures, report
  });
};
