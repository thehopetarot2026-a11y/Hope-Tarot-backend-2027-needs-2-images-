'use strict';

/* Read-only daily Panchang endpoint. No personal data is accepted or stored. */
const { calculate } = require('../lib/panchang');
const { cors } = require('../lib/cors');

module.exports = function handler(req, res) {
  cors(req, res, 'GET, OPTIONS');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET') { res.status(405).json({ ok: false, error: 'Use GET.' }); return; }

  const city = String((req.query && req.query.city) || 'New Delhi').trim().slice(0, 100);
  const date = String((req.query && req.query.date) || '').trim().slice(0, 10);
  try {
    const output = calculate(city, date || null, new Date());
    if (!output.ok) { res.status(422).json(output); return; }
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
    res.status(200).json(output);
  } catch (error) {
    res.status(200).json({ ok: false, error: 'Panchang data is temporarily unavailable.' });
  }
};
