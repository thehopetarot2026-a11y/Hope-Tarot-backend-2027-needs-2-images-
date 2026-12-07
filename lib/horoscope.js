'use strict';

/*
 * Public horoscope-content adapter.
 *
 * Sigastra provides daily, weekly and monthly sign content for commercial use
 * when its visible attribution link is kept. We deliberately request excerpts
 * (`full=false`) so TheHopeTarot does not republish the provider's full article
 * or require a provider canonical URL. Half-yearly copy is not fabricated here;
 * Shopify keeps its reviewed, server-rendered fallback until a reviewed feed or
 * an LLM generation key is configured.
 */

const SIGNS = new Set([
  'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
  'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'
]);
const PERIODS = new Set(['daily', 'weekly', 'monthly', 'half-yearly', 'yearly']);

function clean(value, max) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, max || 1200);
}

function sentenceExcerpt(value, max) {
  const text = clean(value, 4000).replace(/(?:\.{2,}|\u2026)[\s\S]*$/, '').trim();
  const sentences = text.match(/[^.!?]+[.!?](?:["”’])?(?=\s|$)/g) || [];
  let result = '';
  for (const sentence of sentences) {
    const next = (result + ' ' + sentence.trim()).trim();
    if (result && next.length > (max || 360)) break;
    result = next;
  }
  return result;
}

function sectionKey(heading) {
  const key = clean(heading, 80).toLowerCase();
  if (!key || key === 'overview') return 'overview';
  if (key.includes('love') || key.includes('relationship')) return 'love';
  if (key.includes('work') || key.includes('career') || key.includes('profession')) return 'career';
  if (key.includes('money') || key.includes('finance')) return 'money';
  if (key.includes('health') || key.includes('energy') || key.includes('wellbeing') || key.includes('well-being')) return 'health';
  if (key.includes('advice') || key.includes('focus')) return 'focus';
  return key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'note';
}

const SECTION_TITLES = {
  love: 'Love & Relationships',
  career: 'Career & Work',
  money: 'Money & Finances',
  health: 'Health & Energy',
  focus: 'What to Focus On',
  note: 'A Useful Note'
};

function normalizeSections(item, period) {
  const out = [];
  const seen = new Set();
  const add = (key, heading, text) => {
    const body = sentenceExcerpt(text, period === 'daily' ? 280 : 340);
    if (!body || seen.has(key)) return;
    seen.add(key);
    out.push({ key: key, heading: heading, text: body });
  };

  const data = item && item.data || {};
  add('love', SECTION_TITLES.love, data.loveLine);
  add('career', SECTION_TITLES.career, data.workLine);
  add('health', SECTION_TITLES.health, data.energyLine);

  const editorial = item && item.editorial;
  const body = editorial && Array.isArray(editorial.body) ? editorial.body : [];
  body.forEach(section => {
    const key = sectionKey(section && section.heading);
    if (key === 'overview') return;
    add(key, SECTION_TITLES[key] || clean(section.heading, 80) || SECTION_TITLES.note, section.text);
  });

  return out.slice(0, 5);
}

function periodLabel(payload, item, period) {
  const data = item && item.data || {};
  if (data.range) return clean(data.range, 100);
  const date = clean(payload && payload.date, 20);
  if (!date) return period === 'daily' ? 'Updated today' : 'Current ' + period;
  try {
    const parsed = new Date(date + 'T00:00:00Z');
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(parsed);
  } catch (e) { return date; }
}

function normalize(payload, period, sign) {
  if (!payload || !Array.isArray(payload.items) || !payload.items.length) {
    throw new Error('The provider returned no horoscope item.');
  }
  const item = payload.items[0];
  const provider = payload.attribution || {};
  const overview = sentenceExcerpt(item.text || (item.editorial && item.editorial.dek), 360);
  if (!overview) throw new Error('The provider returned an empty horoscope.');

  return {
    period: period,
    sign: sign,
    title: clean(item.title, 120) || (sign.charAt(0).toUpperCase() + sign.slice(1) + ' Horoscope'),
    periodLabel: periodLabel(payload, item, period),
    updated: clean(payload.date, 20),
    overview: overview,
    sections: normalizeSections(item, period),
    image: item.media && item.media.url ? {
      url: clean(item.media.url, 500),
      alt: clean(item.media.alt, 180)
    } : null,
    source: {
      name: 'Sigastra',
      label: clean(provider.text, 80) || 'Powered by Sigastra',
      url: clean(provider.localizedHref || item.url, 500),
      canonicalRequired: false
    }
  };
}

// Map a published horoscope_content row to the theme's article shape.
// Returns null when the store is disabled or has nothing published for today.
const LIVE_KEYS = ['love', 'career', 'money', 'health', 'focus'];
async function storedArticle(period, sign, latest) {
  let store;
  try { store = require('./horoscope-store'); } catch (e) { return null; }
  const res = latest ? await store.getLatestPublished(sign, period) : await store.getPublished(sign, period);
  if (!res || !res.ok || !res.row) return null;
  const row = res.row;
  const src = row.sections || {};
  const sections = LIVE_KEYS
    .filter(function (k) { return src[k] && String(src[k]).trim(); })
    .map(function (k) { return { key: k, heading: SECTION_TITLES[k] || k, text: clean(src[k], 1400) }; });
  return {
    title: clean(row.title, 160) || (sign.charAt(0).toUpperCase() + sign.slice(1)),
    sign, period,
    periodLabel: clean(res.range && res.range.label, 60),
    overview: clean(row.overview, 1600),
    sections,
    source: null
  };
}

async function fetchHoroscope(periodRaw, signRaw) {
  const period = clean(periodRaw, 20).toLowerCase();
  const sign = clean(signRaw, 20).toLowerCase();
  if (!PERIODS.has(period)) return { ok: false, status: 400, error: 'Choose daily, weekly, monthly, half-yearly or yearly.' };
  if (!SIGNS.has(sign)) return { ok: false, status: 400, error: 'Choose a valid zodiac sign.' };

  // 1) Prefer our own reviewed/published content when the store has it.
  try {
    const stored = await storedArticle(period, sign);
    if (stored) return { ok: true, article: stored };
  } catch (error) { /* fall through */ }

  // Day/week/month come only from our own generated store (the cron in
  // vercel.json fills it). If the current slot isn't ready yet, show the
  // newest published article for that sign rather than an error.
  if (period === 'daily' || period === 'weekly' || period === 'monthly') {
    try {
      const latest = await storedArticle(period, sign, true);
      if (latest) return { ok: true, article: latest };
    } catch (error) { /* fall through */ }
    return { ok: false, status: 503, error: 'The latest horoscope is being prepared. Please check back soon.' };
  }

  const video = videoArticle(period, sign);
  return video ? { ok: true, article: video } : { ok: false, status: 503, error: 'Please explore our latest video readings.' };
}

function videoArticle(period, sign, year = new Date().getUTCFullYear()) {
  if (year !== 2026 || !['yearly', 'half-yearly'].includes(period)) return null;
  const love = period === 'half-yearly';
  return { sign, period, title: sign.charAt(0).toUpperCase() + sign.slice(1) + (love ? ' 2026 Love Reading' : ' 2026 Yearly Reading'), periodLabel: love ? 'May-December 2026' : '2026', overview: love ? 'Watch Dr. Sneha Jain’s love reading for May-December 2026. The video covers all 12 zodiac signs, including yours.' : 'Watch Dr. Sneha Jain’s 2026 tarot forecast. The video covers all 12 zodiac signs, including yours.', sections: [], source: { name: 'The Hope Tarot', label: 'Watch the reading on YouTube', url: 'https://www.youtube.com/watch?v=' + (love ? 'RMZI-kCDPTM' : '9PlpFVcnbag') }, video: { id: love ? 'RMZI-kCDPTM' : '9PlpFVcnbag' } };
}

module.exports = { fetchHoroscope, normalize, sentenceExcerpt, videoArticle, clean, SIGNS, PERIODS };
