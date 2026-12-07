'use strict';
/* =====================================================================
   report-qa.js — automatic checks on a written report before a person
   reviews it. Implements the Love Report prompt v11 §14.2 measurement
   script exactly (same regexes, same limits), plus the content checks
   that code can verify (§14.1, §9.4, §11, honesty limits).

   Result: { pass, problems:[{part, check, detail}], warnings:[…], metrics }
   `problems` fail the draft (sent back to the AI once); `warnings` are shown
   to the reviewer but do not block.
   ===================================================================== */

/* ---------- reader text ---------- */
const ILLUSTRATION_NOTE = /\(?\s*illustration only[^)]*\)?\.?/ig;
function blockText(b, opts) {
  if (!b || typeof b !== 'object') return '';
  if (opts && opts.noHeadings && b.type === 'h3') return '';
  const t = [];
  ['text', 'title', 'caption', 'takeaway'].forEach(function (k) { if (typeof b[k] === 'string') t.push(k === 'text' && b.type === 'scene' ? b[k].replace(ILLUSTRATION_NOTE, '').trim() : b[k]); });
  if (Array.isArray(b.items)) b.items.forEach(function (x) { t.push(typeof x === 'string' ? x : [x.strength, x.picture, x.label, x.meaning].filter(Boolean).join('. ')); });
  ['left', 'right'].forEach(function (k) { if (b[k]) { t.push(b[k].heading || ''); (b[k].items || []).forEach(function (x) { t.push(x); }); } });
  if (Array.isArray(b.rows)) b.rows.forEach(function (r) { (r || []).forEach(function (c) { t.push(c); }); });
  ['green', 'yellow', 'steps'].forEach(function (k) { (b[k] || []).forEach(function (x) { t.push(x); }); });
  if (Array.isArray(b.months) && !(opts && opts.noMonths)) b.months.forEach(function (m) { t.push(m.theme || ''); });
  return t.filter(Boolean).map(function (s) { s = String(s).trim(); return /[.!?]$/.test(s) ? s : s + '.'; }).join(' ');
}
function blocksText(blocks, opts) { return (blocks || []).map(function (b) { return blockText(b, opts); }).filter(Boolean).join(' '); }

function summaryText(s, which) {
  if (!s) return '';
  const t = [];
  if (which === 1) {
    if (s.signature) t.push(s.signature.line, (s.signature.keywords || []).join(' · '));
    (s.standout || []).forEach(function (x) { t.push(x.fact + ' — ' + x.meaning); });
    (s.identity || []).forEach(function (x) { t.push(x.label + ' — ' + x.meaning); });
    t.push(blocksText(s.blocks)); (s.check || []).forEach(function (x) { t.push(x); });
  } else if (which === 2) {
    t.push(blocksText(s.blocks)); (s.suits || []).forEach(function (r) { t.push(r.suits, r.recognise); }); t.push(s.pattern);
  } else {
    (s.predictions || []).forEach(function (p) { t.push(p.text); }); (s.year || []).forEach(function (m) { t.push(m.theme); }); t.push(s.uncertain, s.practices_line);
  }
  t.push(s.takeaway);
  return t.filter(Boolean).map(function (x) { x = String(x).trim(); return /[.!?]$/.test(x) ? x : x + '.'; }).join(' ');
}

/* page id -> text, in reading order */
function pages(parts) {
  const out = [];
  const s = (parts.summaries || {});
  out.push({ part: 'summaries', id: 'summary1', text: summaryText(s.summary1, 1) });
  out.push({ part: 'summaries', id: 'summary2', text: summaryText(s.summary2, 2) });
  out.push({ part: 'summaries', id: 'summary3', text: summaryText(s.summary3, 3), body: summaryText(Object.assign({}, s.summary3 || {}, { year: [] }), 3) });
  ['chapters_a', 'chapters_b', 'chapters_c'].forEach(function (k) {
    ((parts[k] || {}).chapters || []).forEach(function (c) { out.push({ part: k, id: 'chapter' + c.number, text: blocksText(c.blocks), body: blocksText(c.blocks, { noHeadings: true, noMonths: true }), chapter: c }); });
  });
  return out;
}

/* ---------- §14.2 measurement script (ported line for line) ---------- */
function count(hay, needle) { let n = 0, i = 0; while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; } return n; }
function measure(raw) {
  const t = String(raw || '').replace(/\s+/g, ' ');
  const sents = t.split(/(?<=[.!?])\s+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.split(/\s+/).length >= 4; });
  const words = t.match(/[A-Za-z']+/g) || [];
  const c = {}; words.forEach(function (w) { const k = w.toLowerCase(); c[k] = (c[k] || 0) + 1; });
  const g = function (k) { return c[k] || 0; };
  const n = sents.length || 1, W = words.length || 1, low = t.toLowerCase();
  const first = function (s) { return s.split(/\s+/)[0].toLowerCase(); };
  const opens = sents.filter(function (s) { return ['you', 'your', "you're", "you'll"].indexOf(first(s).replace(/^["']+|["']+$/g, '')) !== -1; }).length;
  const you = g('you') + g('your') + g('yours') + g('yourself') + g("you're") + g("you'll");
  let run = 1, best = 1, bestAt = 0;
  for (let i = 1; i < sents.length; i++) { run = first(sents[i - 1]) === first(sents[i]) ? run + 1 : 1; if (run > best) { best = run; bestAt = i - run + 1; } }
  const runExample = best > 2 ? sents.slice(bestAt, bestAt + Math.min(best, 4)).map(function (x) { return x.slice(0, 70); }) : [];
  const limits = ['not promised', 'cannot learn', 'not being told', 'you decide', 'depends on both', 'possibility, not a promise', 'not a promise'].reduce(function (s, p) { return s + count(low, p); }, 0);
  const generic = ['explain what you need', 'compare what', 'ask what they meant', 'name one act of care', 'start a conversation', 'both people want the same'].reduce(function (s, p) { return s + count(low, p); }, 0);
  return {
    words: words.length, sentences: sents.length,
    checks: [
      ['Sentences opening You/Your <= 25%', 100 * opens / n, 25],
      ['you/your words <= 4.5% of words', 100 * you / W, 4.5],
      ["'you can' per 250 words <= 1", count(low, 'you can') / (W / 250), 1],
      ['may/might/could <= 3% of words', 100 * (g('may') + g('might') + g('could')) / W, 3],
      ['longest same-opener run <= 2', best, 2],
      ['limit phrases after the box <= 6', limits, 6],
      ["'no clear timing advice' months == 0", count(low, 'no clear timing advice'), 0],
      ['generic banned lines <= 2', generic, 2],
      ["'Chart basis' stamps == 0", count(t, 'Chart basis'), 0]
    ].map(function (x) { return { name: x[0], value: Math.round(x[1] * 10) / 10, limit: x[2], pass: x[1] <= x[2] }; }),
    youOpenPct: 100 * opens / n,
    runExample
  };
}

/* ---------- content checks ---------- */
const IDIOMS = ['catch your eye', 'draw you in', 'leaves room for', 'flows both ways', 'openings for closeness', 'space becomes silence', 'the year ahead holds', 'love energy', 'written in the stars', 'soulmate', 'on the same page'];
const IDIOM_RE = /\ba bond (may|might|could|will)? ?(grow|deepen|warm)s?\b/i;
const PRODUCTION = /\b(as an ai|llm|language model|ai model|dataset|json|the algorithm)\b/i;
const PRESCRIBE = /\b(you should (wear|chant|buy|perform|donate|fast)|chant this|buy this|you must (wear|perform|chant)|wear an? [a-z ]*(stone|ruby|emerald|sapphire|pearl|diamond|opal|gem))/i;
const CERTAINTY = /(\b\d{1,3}\s?%|\bper ?cent\b|\bguarantee[sd]?\b|\bwill definitely\b|\bcertain to\b|\bsoulmate\b|\bdivorce is\b|\bwill (marry|meet) (on|in) [A-Z][a-z]+ \d{1,2})/ig;
const NEGATED = /\b(no|not|never|cannot|can't|without|nor|isn't|aren't|don't|doesn't)\b[^.!?]{0,25}$/i;
function certaintyHit(text) {
  let m; CERTAINTY.lastIndex = 0;
  while ((m = CERTAINTY.exec(text))) { if (!NEGATED.test(text.slice(Math.max(0, m.index - 40), m.index))) return m[0]; }
  return null;
}

function wordCount(s) { return (String(s || '').match(/[A-Za-z']+/g) || []).length; }

function run(parts, facts, order, spec) {
  const problems = [], warnings = [];
  const P = function (part, check, detail) { problems.push({ part, check, detail }); };
  const Wn = function (part, check, detail) { warnings.push({ part, check, detail }); };
  const english = !order.language || /^en/i.test(order.language);
  const pg = pages(parts);

  // structure
  const s = parts.summaries || {};
  ['summary1', 'summary2', 'summary3'].forEach(function (k) { if (!s[k]) P('summaries', 'Structure', k + ' missing'); });
  const chapterNums = pg.filter(function (p) { return p.chapter; }).map(function (p) { return Number(p.chapter.number); });
  for (let i = 1; i <= 10; i++) if (chapterNums.indexOf(i) === -1) P(i <= 3 ? 'chapters_a' : i <= 6 ? 'chapters_b' : 'chapters_c', 'Structure', 'chapter ' + i + ' missing');

  // measured writing checks, per part (so only the failing part is rewritten) and overall
  const reader = pg.map(function (p) { return p.text; }).join(' ');
  const overall = measure(reader);
  if (english) {
    const byPart = {};
    pg.forEach(function (p) { byPart[p.part] = (byPart[p.part] || '') + ' ' + p.text; });
    Object.keys(byPart).forEach(function (part) {
      const mp = measure(byPart[part]);
      mp.checks.forEach(function (c) {
        if (c.pass) return;
        let detail = 'measured ' + c.value + ' (limit ' + c.limit + ')';
        if (/same-opener/.test(c.name) && mp.runExample.length) detail += '. Consecutive sentences/items starting with "' + mp.runExample[0].split(/\s+/)[0] + '": ' + mp.runExample.map(function (x) { return '"' + x + '…"'; }).join(' / ') + '. List items, month themes and table cells count as sentences: vary their first word.';
        P(part, '§14.2 ' + c.name, detail);
      });
    });
    overall.checks.forEach(function (c) { if (!c.pass && !problems.some(function (p) { return p.check === '§14.2 ' + c.name; })) P('chapters_c', '§14.2 ' + c.name, 'whole report measured ' + c.value + ' (limit ' + c.limit + ')'); });
    pg.filter(function (p) { return /^summary/.test(p.id); }).forEach(function (p) {
      const m = measure(p.text); if (m.youOpenPct > 30) P('summaries', 'Summary page You/Your openers <= 30%', p.id + ' measured ' + Math.round(m.youOpenPct) + '%');
    });
  } else {
    Wn('all', '§14.2 measurement', 'Report language is ' + order.language + '; the English you/your measurements were skipped.');
  }

  // banned wording
  pg.forEach(function (p) {
    const body = p.body || p.text;
    const low = body.toLowerCase();
    IDIOMS.forEach(function (i) { if (low.indexOf(i) !== -1) P(p.part, '§9.4 banned idiom', '"' + i + '" in ' + p.id); });
    if (IDIOM_RE.test(body)) P(p.part, '§9.4 banned idiom', '"a bond may grow/deepen/warm" in ' + p.id);
    if (PRODUCTION.test(body)) P(p.part, '§9.9 production words', p.id + ': ' + body.match(PRODUCTION)[0]);
    if (PRESCRIBE.test(body)) P(p.part, '§11 prescribing a remedy', p.id + ': "' + body.match(PRESCRIBE)[0] + '"');
    const hit = certaintyHit(body);
    if (hit) P(p.part, '§4 honesty limits (percentages / certainty)', p.id + ': "' + hit + '"');
  });

  // every forecast month filled (summary 3 strip and chapter 7 timeline)
  const want = [];
  const [fy, fm] = String(facts.forecast.from).split('-').map(Number);
  for (let k = 0; k < facts.forecast.months; k++) { const d = new Date(Date.UTC(fy, fm - 1 + k, 1)); want.push(d.toISOString().slice(0, 7)); }
  const strip = (s.summary3 && s.summary3.year) || [];
  const missingStrip = want.filter(function (m) { const e = strip.find(function (x) { return x.month === m; }); return !e || wordCount(e.theme) < 3; });
  if (missingStrip.length) P('summaries', '§10A every month filled', 'summary 3 year strip missing/empty: ' + missingStrip.join(', '));
  const ch7 = pg.find(function (p) { return p.id === 'chapter7'; });
  const tl = ch7 && (ch7.chapter.blocks || []).find(function (b) { return b.type === 'timeline'; });
  if (!tl) P('chapters_c', '§10B chapter 7 timeline', 'no timeline block');
  else {
    const miss = want.filter(function (m) { const e = (tl.months || []).find(function (x) { return x.month === m; }); return !e || wordCount(e.theme) < 3; });
    if (miss.length) P('chapters_c', '§10B every month filled', 'chapter 7 timeline missing/empty: ' + miss.join(', '));
  }

  // notable features used (§14.1.2): the planet(s) of each scan item must appear in the reader text with its key word
  const low = reader.toLowerCase();
  (facts.notable_features || []).forEach(function (n) {
    let ok = true, what = n.detail;
    if (n.type === 'dignity') ok = low.indexOf(n.planet.toLowerCase()) !== -1 && (low.indexOf(n.sign.toLowerCase()) !== -1);
    else if (n.type === 'sign_exchange') ok = /exchange|swapp|each other's sign|each sits in the other/.test(low);
    else if (n.type === 'yogakaraka') ok = low.indexOf('yogakaraka') !== -1 || (low.indexOf(n.planet.toLowerCase()) !== -1 && /kendra|trikona|both .* and|two of the most|strongest helper/.test(low));
    else if (n.type === 'nakshatra') ok = low.indexOf(n.nakshatra.toLowerCase()) !== -1;
    else if (n.type === 'same_sign') ok = n.planets.every(function (p) { return low.indexOf(p.toLowerCase()) !== -1; });
    else if (n.type === 'house_lord') ok = low.indexOf(n.lord.toLowerCase()) !== -1;
    else if (n.type === 'sign_edge') ok = low.indexOf(n.planet.toLowerCase()) !== -1;
    if (!ok) { if (n.type === 'same_sign' && n.closeness === 'same sign, far apart') Wn('chapters_a', '§5.2 notable feature', 'not mentioned (minor): ' + what); else P('chapters_a', '§5.2 notable feature not used', what); }
  });
  // lore must match the facts: any Nakshatra named must be one of the chart's
  const chartNaks = Object.keys(facts.planets).map(function (p) { return facts.planets[p].nakshatra.name; }).concat([facts.ascendant.nakshatra.name]);
  ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'].forEach(function (nk) {
    if (chartNaks.indexOf(nk) === -1 && new RegExp('\\b' + nk + '\\b').test(reader)) P('chapters_a', 'Fact check', 'mentions Nakshatra ' + nk + ', which is not in this chart');
  });
  // facts quoted correctly: rising sign, Moon sign, Venus sign
  [['rising', facts.ascendant.sign], ['Moon', facts.planets.Moon.sign], ['Venus', facts.planets.Venus.sign]].forEach(function (x) {
    if (low.indexOf(x[1].toLowerCase()) === -1) P('summaries', 'Fact check', x[0] + ' sign ' + x[1] + ' never mentioned');
  });
  // the customer's name, spelt as supplied
  const first = String(order.name || '').trim().split(/\s+/)[0];
  if (first && reader.indexOf(first) === -1) Wn('summaries', 'Name', 'the customer\'s name "' + first + '" does not appear in the reader text');

  // §10B ch.7 / §12: month themes and timing-table cells use plain life words, no planet names or house numbers
  const RAW = /\b(Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu|Ascendant|Lagna|Mahadasha|Antardasha|dasha)\b|\b\d{1,2}(st|nd|rd|th) house\b/;
  const cells = [];
  strip.forEach(function (m) { cells.push(['summaries', 'summary 3 month ' + m.month, m.theme]); });
  if (tl) (tl.months || []).forEach(function (m) { cells.push(['chapters_c', 'chapter 7 timeline ' + m.month, m.theme]); });
  if (ch7) (ch7.chapter.blocks || []).filter(function (b) { return b.type === 'table'; }).forEach(function (b) { (b.rows || []).forEach(function (r) { (r || []).forEach(function (c) { cells.push(['chapters_c', 'chapter 7 table', c]); }); }); });
  const rawCells = cells.filter(function (c) { return RAW.test(String(c[2] || '')); });
  ['summaries', 'chapters_c'].forEach(function (part) {
    const bad = rawCells.filter(function (c) { return c[0] === part; });
    if (bad.length) P(part, '§10B month themes / table cells in plain words', bad.length + ' cell(s) name a planet, house number or Dasha (keep those in the reference notes), e.g. ' + bad.slice(0, 2).map(function (c) { return c[1] + ': "' + String(c[2]).slice(0, 60) + '…"'; }).join('; '));
  });

  // §2: an unstable birth time must be disclosed to the reader
  if (facts.sensitivity && facts.sensitivity.ascendant_stable === false && !/birth time|time of birth/i.test(reader)) {
    P('summaries', '§2 birth-time sensitivity disclosed', facts.birth.time_known ? 'the rising sign changes within ±30 minutes of the supplied birth time, but the reader text never says the birth time affects the rising sign and house-based timing' : 'no birth time was supplied, but the reader text never says which parts depend on it');
  }

  // §9.11 no repetition: the same sentence must not appear in two places
  const seen = {};
  pg.forEach(function (p) {
    (p.body || p.text).split(/(?<=[.!?])\s+/).forEach(function (sn) {
      const k = sn.toLowerCase().replace(/[^a-z ]/g, '').trim();
      if (k.split(' ').length < 7) return;
      if (seen[k] && seen[k] !== p.id) P(p.part, '§9.11 repeated sentence', '"' + sn.slice(0, 80) + '" appears in ' + seen[k] + ' and ' + p.id);
      else seen[k] = p.id;
    });
  });

  // lengths (warnings: the guide says never pad)
  const chWords = pg.filter(function (p) { return p.chapter; }).reduce(function (a, p) { return a + wordCount(p.text); }, 0);
  const sumWords = pg.filter(function (p) { return !p.chapter; }).reduce(function (a, p) { return a + wordCount(p.text); }, 0);
  const t = spec.wordTargets;
  if (chWords < t.chapters[0] * 0.85 || chWords > t.chapters[1] * 1.15) Wn('chapters', 'Length', 'chapters total ' + chWords + ' words (target ' + t.chapters.join('–') + ')');
  if (sumWords < t.summaries[0] * 0.85 || sumWords > t.summaries[1] * 1.15) Wn('summaries', 'Length', 'summary pages total ' + sumWords + ' words (target ' + t.summaries.join('–') + ')');
  if (chWords < t.chapters[0] * 0.6) P('chapters_a', 'Length', 'chapters far too short: ' + chWords + ' words');

  return { pass: problems.length === 0, problems, warnings, metrics: { overall: overall.checks, words: { chapters: chWords, summaries: sumWords } } };
}

module.exports = { run, measure, pages, blocksText };
