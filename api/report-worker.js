'use strict';
/* =====================================================================
   /api/report-worker — runs queued report jobs (see lib/report-pipeline.js).

   Called by:
     • the backend itself right after a payment (kick)
     • Supabase pg_cron every 2 minutes while jobs are due (safety net)
     • staff tools / tests with ?wait=1 to run inline and see the result

   Auth: header x-worker-key = REPORT_WORKER_KEY. Answers 202 at once and
   keeps working in the background (waitUntil) for up to ~4.5 minutes; if
   jobs are still due when the budget runs out it pokes itself again.
   ===================================================================== */
const crypto = require('crypto');
const { waitUntil } = require('@vercel/functions');
const db = require('../lib/db');
const pipeline = require('../lib/report-pipeline');

const BUDGET_MS = 270000;

function authorized(req) {
  const expected = process.env.REPORT_WORKER_KEY || '';
  const given = String((req.headers && req.headers['x-worker-key']) || '');
  if (!expected || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

async function work() {
  const out = await pipeline.tick(db, BUDGET_MS);
  // Budget used up with work possibly left: hand over to a fresh run.
  if (out.budgetLeft <= 0) await pipeline.kick();
  return out;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.status(405).json({ ok: false }); return; }
  if (!process.env.REPORT_WORKER_KEY) { res.status(503).json({ ok: false, error: 'Worker not configured.' }); return; }
  if (!authorized(req)) { res.status(401).json({ ok: false }); return; }
  if (!db.enabled) { res.status(503).json({ ok: false, error: 'Database not configured.' }); return; }
  if (req.query && req.query.wait === '1') {
    try { res.status(200).json(await pipeline.tick(db, 50000)); }
    catch (e) { res.status(500).json({ ok: false, error: 'worker error' }); }
    return;
  }
  waitUntil(work().catch(function (e) { console.error('report worker failed', e && e.message); }));
  res.status(202).json({ ok: true, started: true });
};
