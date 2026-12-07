'use strict';
/* Private file storage (Supabase Storage, bucket "reports"). Files are never
   public: staff and customers get short-lived signed links. */
const BASE = process.env.SUPABASE_URL || '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const BUCKET = 'reports';

function enc(p) { return String(p).split('/').map(encodeURIComponent).join('/'); }

async function upload(path, bytes, contentType) {
  if (!BASE || !KEY) return { ok: false, error: 'storage not configured' };
  const r = await fetch(BASE + '/storage/v1/object/' + BUCKET + '/' + enc(path), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KEY, apikey: KEY, 'Content-Type': contentType || 'application/pdf', 'x-upsert': 'true', 'cache-control': 'no-store' },
    body: bytes
  });
  if (!r.ok) return { ok: false, error: 'storage ' + r.status + ' ' + (await r.text()).slice(0, 200) };
  return { ok: true, path };
}

async function signedUrl(path, seconds, downloadName) {
  if (!BASE || !KEY) return { ok: false, error: 'storage not configured' };
  const r = await fetch(BASE + '/storage/v1/object/sign/' + BUCKET + '/' + enc(path), {
    method: 'POST', headers: { Authorization: 'Bearer ' + KEY, apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: seconds || 600 })
  });
  if (!r.ok) return { ok: false, error: 'storage ' + r.status };
  const j = await r.json();
  const url = BASE + '/storage/v1' + j.signedURL + (downloadName ? '&download=' + encodeURIComponent(downloadName) : '');
  return { ok: true, url };
}

module.exports = { upload, signedUrl, BUCKET };
