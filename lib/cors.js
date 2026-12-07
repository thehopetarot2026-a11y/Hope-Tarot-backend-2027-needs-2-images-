'use strict';
/* cors.js — restrict the public API to the storefront origin(s).
   Allowlist comes from the ALLOWED_ORIGINS env var (comma-separated); if unset
   it defaults to the myshopify storefront. Add your custom domain to
   ALLOWED_ORIGINS (e.g. "https://thehopetarot.com,https://www.thehopetarot.com").
   Use "*" in ALLOWED_ORIGINS only if you deliberately want it fully open. */
const DEFAULT_ORIGINS = [
  'https://ns2gsk-ky.myshopify.com',
  'https://thehopetarot.org',
  'https://www.thehopetarot.org'
];

function allowlist() {
  const e = process.env.ALLOWED_ORIGINS;
  if (!e) return DEFAULT_ORIGINS;
  return e.split(',').map(s => s.trim()).filter(Boolean);
}

function cors(req, res, methods) {
  const list = allowlist();
  const origin = (req.headers && req.headers.origin) || '';
  const open = list.indexOf('*') !== -1;
  const ok = open || list.indexOf(origin) !== -1;
  res.setHeader('Access-Control-Allow-Origin', open ? '*' : (ok ? origin : list[0]));
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', methods || 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

module.exports = { cors };
