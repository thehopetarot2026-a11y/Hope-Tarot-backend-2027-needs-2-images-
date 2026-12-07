'use strict';
/* Vercel serverless function: /api/calc
   POST { tool, inputs }  -> { ok, tool, result, id } | { ok:false, error, field }
   GET  ?id=<uuid>        -> { ok, id, tool, result } | { ok:false, error }
   Computes the result, best-effort persists it to Supabase (calc_submissions),
   and can retrieve a stored result by id. CORS-open (public calculators, no
   secrets are returned). Never throws to the client. */
const { run } = require('../lib/calculators');
const make = require('../lib/make');
const { validateCalculatorInputs } = require('../lib/calculator-inputs');
const db = require('../lib/db');
const { cors } = require('../lib/cors');

const ALLOWED_TOOLS = new Set([
  'numerology', 'destiny', 'personalYear', 'loShu', 'nameNumerology', 'favAlphabet',
  'luckyColor', 'unluckyColor', 'luckyDates', 'unluckyDates', 'vehicle', 'rudraksha', 'flames', 'love',
  'kundli', 'nakshatra', 'moonSign', 'lagnaNavamsa', 'predictive', 'babyName',
  'rahuKetu', 'sadeSati', 'lalKitab', 'memorablePeriod', 'matchMaking'
]);

/* pull the common contact/birth fields into typed columns (kept as text so a
   malformed value never blocks the insert); full raw inputs live in `inputs`. */
function rowFrom(tool, inputs, result, req) {
  const s = k => (inputs[k] == null ? null : String(inputs[k]).slice(0, 200));
  return {
    tool: tool,
    name: s('name'), phone: s('phone'), email: s('email'),
    dob: s('dob'), tob: s('tob'), place: s('place'), gender: s('gender'),
    vehicle: s('vehicle'), year: s('year'),
    partner_name: s('partner') || s('partner_name'), partner_dob: s('partner_dob'),
    partner_tob: s('partner_tob'), partner_place: s('partner_place'),
    inputs: inputs, result: result, source: 'calculator',
    user_agent: (req.headers['user-agent'] || '').slice(0, 300)
  };
}

module.exports = async function handler(req, res) {
  cors(req, res, 'POST, GET, OPTIONS');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }

  // retrieval: GET /api/calc?id=<uuid>
  if (req.method === 'GET') {
    const id = String((req.query && req.query.id) || '');
    if (!id) { res.status(400).json({ ok: false, error: 'Missing id.' }); return; }
    try {
      const out = await db.selectById('calc_submissions', id);
      if (!out.ok || !out.row) { res.status(404).json({ ok: false, error: 'Not found.' }); return; }
      res.status(200).json({ ok: true, id: out.row.id, tool: out.row.tool, result: out.row.result });
    } catch (e) { res.status(200).json({ ok: false, error: 'Could not retrieve result.' }); }
    return;
  }

  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Use POST.' }); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') { res.status(400).json({ ok: false, error: 'Invalid request body.' }); return; }

  const tool = String(body.tool || '');
  if (!ALLOWED_TOOLS.has(tool)) { res.status(400).json({ ok: false, error: 'Unknown calculator.' }); return; }

  const checked = validateCalculatorInputs(tool, body.inputs);
  if (!checked.ok) {
    res.status(422).json(checked);
    return;
  }
  const inputs = checked.inputs;
  let out;
  try {
    out = run(tool, inputs);
  } catch (e) {
    res.status(200).json({ ok: false, error: 'Something went wrong computing your result.' });
    return;
  }

  // best-effort persist (never blocks the response on DB failure)
  let id = null;
  if (out.ok) {
    try {
      const saved = await db.insert('calc_submissions', rowFrom(tool, inputs, out.result, req));
      if (saved.ok && saved.row) {
        id = saved.row.id;
        await make.emit('lead.calculator', { id, kind: 'calculator', tool, name: inputs.name || null, phone: inputs.phone || null, email: inputs.email || null, dob: inputs.dob || null, tob: inputs.tob || null, place: inputs.place || null, headline: (out.result && out.result.headline) || '', created_at: saved.row.created_at || new Date().toISOString() });
      }
    } catch (e) { /* ignore DB errors */ }
  }

  res.status(out.ok ? 200 : 422).json(Object.assign({}, out, id ? { id: id } : {}));
};
