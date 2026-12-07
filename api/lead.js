'use strict';
/* Vercel serverless function: POST /api/lead
   Stores a form submission in Supabase. Two kinds:
     kind:'calculator' -> calc_submissions (client-computed numerology results)
     kind:'report' | 'consultation' -> report_leads (report / consult enquiries)
   Body: { kind, tool?, report_slug?, inputs, result?, message? }
   Returns { ok, id } | { ok:false }. Never throws to the client. */
const db = require('../lib/db');
const make = require('../lib/make');
const { cors } = require('../lib/cors');
const {guard}=require('../lib/submission-guard');
const contact=require('../lib/report-intake');
const { validateCalculatorInputs } = require('../lib/calculator-inputs');

const str = (v) => (v == null ? null : String(v).slice(0, 300));

module.exports = async function handler(req, res) {
  cors(req, res, 'POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'Use POST.' }); return; }

  if(!guard(req,res,30))return;
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') { res.status(400).json({ ok: false, error: 'Invalid request body.' }); return; }

  const kind = String(body.kind || 'report');
  let inputs = (body.inputs && typeof body.inputs === 'object') ? body.inputs : {};
  const ua = (req.headers['user-agent'] || '').slice(0, 300);
  const g = k => str(inputs[k]);

  try {
    let saved;
    if (kind === 'calculator') {
      const checked = validateCalculatorInputs(String(body.tool || ''), inputs);
      if (!checked.ok) { res.status(422).json(checked); return; }
      inputs = checked.inputs;
      saved = await db.insert('calc_submissions', {
        tool: str(body.tool) || 'unknown',
        name: g('name'), phone: g('phone'), email: g('email'),
        dob: g('dob'), tob: g('tob'), place: g('place'), gender: g('gender'),
        vehicle: g('vehicle'), year: g('year'),
        partner_name: g('partner') || g('partner_name'), partner_dob: g('partner_dob'),
        partner_tob: g('partner_tob'), partner_place: g('partner_place'),
        inputs: inputs, result: (body.result && typeof body.result === 'object') ? body.result : null,
        source: 'calculator-client', user_agent: ua
      });
    } else {
      if(!['report','consultation'].includes(kind)||!inputs.name||!contact.validPhone(inputs.phone)||!contact.validEmail(inputs.email)||!(inputs.consent===true||inputs.consent==='true')){res.status(422).json({ok:false,error:'Please check your name, email, WhatsApp number and consent.'});return;}
      saved = await db.insert('report_leads', {
        report_slug: str(body.report_slug), name: g('name'), phone: g('phone'), email: g('email'),
        dob: g('dob'), tob: g('tob'), place: g('place'), gender: g('gender'),
        message: str(body.message), inputs: inputs, source: kind, user_agent: ua
      });
    }
    if (saved && saved.ok && saved.row) {
      const ev = kind === 'calculator' ? 'lead.calculator' : (kind === 'consultation' ? 'lead.consultation' : 'lead.report');
      await make.emit(ev, { id: saved.row.id, kind, tool: str(body.tool) || null, report_slug: str(body.report_slug) || null, name: g('name'), phone: g('phone'), email: g('email'), dob: g('dob'), tob: g('tob'), place: g('place'), message: str(body.message) || '', created_at: saved.row.created_at || new Date().toISOString() });
      res.status(200).json({ ok: true, id: saved.row.id }); return;
    }
    res.status(503).json({ok:false,error:'We could not save your request. Please try again.'});
  } catch (e) { res.status(200).json({ ok: false, error: 'Could not save.' }); }
};
