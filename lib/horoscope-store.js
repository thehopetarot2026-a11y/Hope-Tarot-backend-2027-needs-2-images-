'use strict';
/* =====================================================================
   horoscope-store.js — period math (Asia/Kolkata) + Supabase read/write
   for the horoscope_content table. All times are computed in IST (UTC+5:30,
   no DST) so a job that runs at any UTC hour lands on the right India day.
   ===================================================================== */
const db = require('./db');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const TABLE = 'horoscope_content';

function istNow() { return new Date(Date.now() + IST_OFFSET_MS); }
function ymd(d) { return d.toISOString().slice(0, 10); }
function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }

/* returns { start:'YYYY-MM-DD', end:'YYYY-MM-DD', label } for a period, in IST. */
function periodRange(period, base) {
  const now = base || istNow();
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), day = now.getUTCDate();
  const mid = new Date(Date.UTC(y, m, day)); // IST calendar day at 00:00

  if (period === 'daily') {
    return { start: ymd(mid), end: ymd(mid), label: humanDay(mid) };
  }
  if (period === 'weekly') {
    const dow = mid.getUTCDay();            // 0 Sun … 6 Sat
    const backToMon = (dow + 6) % 7;         // days since Monday
    const start = addDays(mid, -backToMon);
    const end = addDays(start, 6);
    return { start: ymd(start), end: ymd(end), label: humanDay(start) + ' – ' + humanDay(end) };
  }
  if (period === 'monthly') {
    const start = new Date(Date.UTC(y, m, 1));
    const end = new Date(Date.UTC(y, m + 1, 0));
    return { start: ymd(start), end: ymd(end), label: monthName(m) + ' ' + y };
  }
  if (period === 'yearly') {
    const start = new Date(Date.UTC(y, 0, 1));
    const end = new Date(Date.UTC(y, 11, 31));
    return { start: ymd(start), end: ymd(end), label: String(y) };
  }
  // half-yearly: H1 Jan–Jun, H2 Jul–Dec
  const firstHalf = m < 6;
  const start = new Date(Date.UTC(y, firstHalf ? 0 : 6, 1));
  const end = new Date(Date.UTC(y, firstHalf ? 6 : 12, 0));
  return { start: ymd(start), end: ymd(end), label: (firstHalf ? 'Jan – Jun ' : 'Jul – Dec ') + y };
}

function monthName(m) { return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m]; }
function humanDay(d) { return d.getUTCDate() + ' ' + monthName(d.getUTCMonth()).slice(0, 3) + ' ' + d.getUTCFullYear(); }

/* the currently-published article for a sign+period whose window contains today */
async function getPublished(sign, period) {
  if (!db.enabled) return { ok: false, skipped: true };
  const range = periodRange(period);
  const q = 'sign=eq.' + sign + '&period=eq.' + period + '&status=eq.published'
    + '&period_start=eq.' + range.start + '&select=*&limit=1';
  const r = await db.select(TABLE, q);
  if (!r.ok) return r;
  return { ok: true, row: (r.rows && r.rows[0]) || null, range };
}

/* the newest published article that has already started — used when the
   current slot isn't generated yet (e.g. just after midnight IST). */
async function getLatestPublished(sign, period) {
  if (!db.enabled) return { ok: false, skipped: true };
  const today = periodRange('daily').start;
  const q = 'sign=eq.' + sign + '&period=eq.' + period + '&status=eq.published'
    + '&period_start=lte.' + today + '&select=*&order=period_start.desc&limit=1';
  const r = await db.select(TABLE, q);
  if (!r.ok) return r;
  const row = (r.rows && r.rows[0]) || null;
  if (!row) return { ok: true, row: null };
  const base = new Date(row.period_start + 'T00:00:00Z');
  return { ok: true, row, range: periodRange(period, base) };
}

/* has a row already been generated for this exact slot (any status but failed)? */
async function existsFresh(sign, period, range) {
  const q = 'sign=eq.' + sign + '&period=eq.' + period + '&period_start=eq.' + range.start
    + '&status=in.(draft,scheduled,published)&select=id,version&limit=1';
  const r = await db.select(TABLE, q);
  if (!r.ok) return { ok: false };
  return { ok: true, row: (r.rows && r.rows[0]) || null };
}

/* upsert a generated article into the store. status defaults to the review
   workflow value passed in (draft | published). */
async function save(sign, period, range, article, meta, status, origin) {
  const canonicalBase = origin || process.env.PUBLIC_SITE_ORIGIN || '';
  const row = {
    sign, period,
    period_start: range.start,
    period_end: range.end,
    title: article.title,
    intro: article.intro,
    overview: article.overview,
    sections: article.sections,
    lucky: article.lucky,
    remedies: article.remedies,
    closing: article.closing,
    seo_title: article.seo_title,
    seo_description: article.seo_description,
    canonical_url: canonicalBase ? canonicalBase + '/pages/horoscope-' + period + '#' + sign : null,
    status: status || 'draft',
    provider: meta.provider,
    model: meta.model,
    generation: { latency_ms: meta.latency_ms, usage: meta.usage, attempt: meta.attempt },
    published_at: status === 'published' ? new Date().toISOString() : null
  };
  return db.upsert(TABLE, row, 'sign,period,period_start');
}

module.exports = { periodRange, getPublished, getLatestPublished, existsFresh, save, TABLE };
