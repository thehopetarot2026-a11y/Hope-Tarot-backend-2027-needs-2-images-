'use strict';
/* =====================================================================
   db.js — tiny Supabase persistence layer over the REST API (no SDK dep).
   Uses the SERVICE ROLE key, which is server-only and set via env vars:
     SUPABASE_URL                 e.g. https://xxxx.supabase.co
     SUPABASE_SERVICE_ROLE_KEY    secret — NEVER shipped to the browser
   The service role bypasses RLS, so the tables can keep RLS on with no
   public policies (frontend can never read/write the DB directly).
   All writes are best-effort: a DB failure must never break a calculator.
   ===================================================================== */
const BASE = process.env.SUPABASE_URL || '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const enabled = !!(BASE && KEY);

function headers(extra) {
  return Object.assign({
    'Content-Type': 'application/json',
    apikey: KEY,
    Authorization: 'Bearer ' + KEY
  }, extra || {});
}

/* insert one row; returns { ok, row } or { ok:false, error|skipped } */
async function insert(table, row) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const r = await fetch(BASE + '/rest/v1/' + table, {
      method: 'POST',
      headers: headers({ Prefer: 'return=representation' }),
      body: JSON.stringify(row)
    });
    if (!r.ok) return { ok: false, error: 'db ' + r.status + ' ' + (await r.text()).slice(0, 200) };
    const data = await r.json();
    return { ok: true, row: Array.isArray(data) ? data[0] : data };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* patch one row by id; returns { ok, row } or { ok:false } */
async function update(table, id, patch) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const r = await fetch(BASE + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: headers({ Prefer: 'return=representation' }),
      body: JSON.stringify(patch)
    });
    if (!r.ok) return { ok: false, error: 'db ' + r.status + ' ' + (await r.text()).slice(0, 200) };
    const data = await r.json();
    return { ok: true, row: Array.isArray(data) ? data[0] : data };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* select one row by id; returns { ok, row } or { ok:false } */
async function selectById(table, id) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const r = await fetch(BASE + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id) + '&select=*&limit=1', { headers: headers() });
    if (!r.ok) return { ok: false, error: 'db ' + r.status };
    const data = await r.json();
    return { ok: true, row: (data && data[0]) || null };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* upsert one row on a unique constraint; returns { ok, row } or { ok:false }.
   `onConflict` is the comma-separated column list of the unique index. */
async function upsert(table, row, onConflict) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const q = onConflict ? '?on_conflict=' + encodeURIComponent(onConflict) : '';
    const r = await fetch(BASE + '/rest/v1/' + table + q, {
      method: 'POST',
      headers: headers({ Prefer: 'return=representation,resolution=merge-duplicates' }),
      body: JSON.stringify(row)
    });
    if (!r.ok) return { ok: false, error: 'db ' + r.status + ' ' + (await r.text()).slice(0, 200) };
    const data = await r.json();
    return { ok: true, row: Array.isArray(data) ? data[0] : data };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* select rows by a raw PostgREST query string (e.g. "sign=eq.aries&limit=1").
   Returns { ok, rows } or { ok:false }. */
async function select(table, query) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const sep = query ? '?' + query : '';
    const r = await fetch(BASE + '/rest/v1/' + table + sep, { headers: headers() });
    if (!r.ok) return { ok: false, error: 'db ' + r.status };
    const data = await r.json();
    return { ok: true, rows: Array.isArray(data) ? data : [] };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}


/* Atomic transition: repeated payment notifications cannot reset reviewed or delivered orders. */
async function claimPaidIntake(id, patch) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const q='?id=eq.'+encodeURIComponent(id)+'&status=eq.intake&shopify_order_id=is.null';
    const r=await fetch(BASE+'/rest/v1/report_orders'+q,{method:'PATCH',headers:headers({Prefer:'return=representation'}),body:JSON.stringify(patch)});
    if(!r.ok)return {ok:false};const data=await r.json();return {ok:true,row:data[0]||null};
  } catch {return {ok:false};}
}
async function insertOnce(table, row) {
  if (!enabled) return {ok:false};
  try {
    const r=await fetch(BASE+'/rest/v1/'+table+'?on_conflict=id',{method:'POST',headers:headers({Prefer:'return=representation,resolution=ignore-duplicates'}),body:JSON.stringify(row)});
    if(!r.ok)return {ok:false};return {ok:true};
  } catch {return {ok:false};}
}

/* Idempotent insert on a unique column (e.g. client_token). A repeated request
   with the same value does not create a second row: the existing row is fetched
   and returned instead. Returns { ok, row, created }. Rows whose conflict value
   is null still insert normally (Postgres treats nulls as distinct). */
async function insertDedupe(table, row, conflictCol) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const r = await fetch(BASE + '/rest/v1/' + table + '?on_conflict=' + encodeURIComponent(conflictCol), {
      method: 'POST',
      headers: headers({ Prefer: 'return=representation,resolution=ignore-duplicates' }),
      body: JSON.stringify(row)
    });
    if (!r.ok) return { ok: false, error: 'db ' + r.status + ' ' + (await r.text()).slice(0, 200) };
    const data = await r.json();
    if (Array.isArray(data) && data.length) return { ok: true, row: data[0], created: true };
    // Conflict: the row already exists (ignore-duplicates returns nothing). Fetch it.
    const q = encodeURIComponent(conflictCol) + '=eq.' + encodeURIComponent(row[conflictCol]) + '&select=*&limit=1';
    const g = await fetch(BASE + '/rest/v1/' + table + '?' + q, { headers: headers() });
    if (!g.ok) return { ok: false, error: 'db ' + g.status };
    const rows = await g.json();
    return { ok: true, row: (rows && rows[0]) || null, created: false };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* Conditional patch: only rows matching the PostgREST filter change, so a
   status transition is atomic. Returns { ok, row } (row null when nothing matched). */
async function updateWhere(table, query, patch) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const r = await fetch(BASE + '/rest/v1/' + table + '?' + query, { method: 'PATCH', headers: headers({ Prefer: 'return=representation' }), body: JSON.stringify(patch) });
    if (!r.ok) return { ok: false, error: 'db ' + r.status };
    const data = await r.json();
    return { ok: true, row: (Array.isArray(data) && data[0]) || null };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

/* call a Postgres function through PostgREST (/rest/v1/rpc/<fn>).
   Returns { ok, rows } or { ok:false }. */
async function rpc(fn, args) {
  if (!enabled) return { ok: false, skipped: true };
  try {
    const r = await fetch(BASE + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers(), body: JSON.stringify(args || {}) });
    if (!r.ok) return { ok: false, error: 'db ' + r.status + ' ' + (await r.text()).slice(0, 200) };
    const data = await r.json();
    return { ok: true, rows: Array.isArray(data) ? data : (data ? [data] : []) };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

module.exports = { insert, update, selectById, upsert, select, claimPaidIntake, insertOnce, insertDedupe, updateWhere, rpc, enabled };
