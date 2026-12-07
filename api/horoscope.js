'use strict';

/* Read-only horoscope content endpoint. No personal data is accepted or stored. */
const { fetchHoroscope } = require('../lib/horoscope');
const { cors } = require('../lib/cors');

module.exports = async function handler(req, res) {
  cors(req, res, 'GET, OPTIONS');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET') { res.status(405).json({ ok: false, error: 'Use GET.' }); return; }

  const period = String((req.query && req.query.period) || '').trim().toLowerCase();
  const sign = String((req.query && req.query.sign) || '').trim().toLowerCase();
  const output = await fetchHoroscope(period, sign);

  if (!output.ok) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    res.status(output.status || 503).json({ ok: false, error: output.error });
    return;
  }

  const maxAge = period === 'daily' ? 900 : period === 'weekly' ? 10800 : 21600;
  res.setHeader('Cache-Control', 'public, s-maxage=' + maxAge + ', stale-while-revalidate=86400');
  res.status(200).json(output);
};
