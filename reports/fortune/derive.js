/* =====================================================================
   derive.js — Fortune Report combination-synthesis harness (Phase 1).
   Turns two numbers into the STRUCTURED synthesis object (signals,
   reinforcements, tensions+resolutions, central tension, confidence).
   It intentionally does NOT write final customer prose — blueprint Phase 2
   keeps prose human-reviewed. This proves the content engine data model
   (blueprint 12.2) is wired to numerology.js and the rule JSON.
   Usage: node reports/fortune/derive.js 1990-04-16 "Rahul Sharma"
   ===================================================================== */
'use strict';
const N = require('../../lib/numerology.js');
const BASE = require('./content/base-numbers.json');
const RULES = require('./rules/combination-rules.json');
const DOMAINS = require('./content/life-domains.json');
const REMEDIES = require('./content/remedies.json');
const TIMING = require('./content/timing.json');
const OBS = require('./content/observations.json');

/* needs each number tends to generate under stress (drives remedy matching) */
const NEEDS_BY_NUMBER = {
  1: ['overwork', 'over-control', 'overload'], 2: ['overgiving', 'people-pleasing', 'resentment'],
  3: ['scatter', 'unfinished', 'money-instability'], 4: ['decision-paralysis', 'tension'],
  5: ['restlessness', 'money-instability', 'scatter'], 6: ['overgiving', 'resentment'],
  7: ['isolation', 'rumination', 'decision-paralysis', 'meaning'], 8: ['overwork', 'control'],
  9: ['intensity', 'money-instability', 'meaning']
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function harmony(a, b) {
  if ((N.FRIEND[a] || []).indexOf(b) !== -1) return 'friendly';
  if ((N.ENEMY[a] || []).indexOf(b) !== -1) return 'tense';
  return 'neutral';
}

/** Synthesize a pair. a,b are single digits 1-9 (reduced). */
function synthesize(a, b, opts) {
  opts = opts || {};
  const A = BASE.numbers[String(a)], B = BASE.numbers[String(b)];
  const h = harmony(a, b);
  const reinforcements = [], tensions = [];

  RULES.axisPriority.forEach(function (axis) {
    const spec = RULES.axes[axis];
    const pa = A.axes[axis], pb = B.axes[axis];
    if (pa === pb) {
      reinforcements.push({ axis: axis, pole: pa, text: spec.reinforce[pa] });
    } else {
      const t = spec.tension;
      tensions.push({ axis: axis, conflict: t.conflict, resolution: t.resolution });
    }
  });

  // confidence
  let confidence;
  if (reinforcements.length >= 3 || (h === 'friendly' && reinforcements.length >= 2)) confidence = 'strong';
  else if (reinforcements.length === 2) confidence = 'moderate';
  else confidence = 'exploratory';

  // context filter: bubble tensions/reinforcements touching stated priorities.
  // (Axis->priority mapping is coarse in Phase 1; refined in Phase 2 with domain modules.)
  const priorityAxis = { career: ['focus', 'drive', 'orientation'], money: ['focus', 'decision'], relationship: ['orientation', 'drive'], wellbeing: ['tempo', 'decision'] };
  const wanted = [].concat.apply([], (opts.priorities || []).map(function (p) { return priorityAxis[p] || []; }));
  const rank = function (x) { return wanted.indexOf(x.axis) === -1 ? 1 : 0; };
  reinforcements.sort(function (x, y) { return rank(x) - rank(y); });
  tensions.sort(function (x, y) { return rank(x) - rank(y); });

  // central tension = top opposed axis AFTER the context sort. When nothing is
  // opposed, name the strongest SHARED theme (not a generic canned line), then
  // keep the over-use flag from policy.
  let central;
  if (tensions.length) {
    central = tensions[0];
  } else if (reinforcements.length) {
    const top = reinforcements[0];
    central = { axis: top.axis, aligned: true, sharedPole: top.pole, note: top.text, overUseFlag: RULES.contradictionPolicy.noneOpposed };
  } else {
    central = { axis: null, note: RULES.contradictionPolicy.noneOpposed };
  }

  return {
    signals: [{ id: 'a', num: a, planet: A.planet, keyword: A.keyword }, { id: 'b', num: b, planet: B.planet, keyword: B.keyword }],
    numericHarmony: h,
    harmonyNote: RULES.harmonyOverlay[h === 'friendly' ? 'friendly' : h === 'tense' ? 'tense' : 'neutral'],
    reinforcements: reinforcements,
    tensions: tensions,
    centralTension: central,
    confidence: confidence
  };
}

/** From raw intake, produce the Mulank x Bhagyank synthesis (page 11 seed). */
function fromIntake(dob, name, opts) {
  const m = N.moolank(dob), b = N.bhagyank(dob);
  return Object.assign({ mulank: m, bhagyank: b, nameNumber: N.nameNumber(name, 'all', true) }, synthesize(m, b, opts));
}

/* ---- profile calculations ---- */
function loShu(dob) {
  const digs = String(dob).replace(/\D/g, '').split('').filter(function (x) { return x !== '0'; });
  const count = {}; digs.forEach(function (x) { count[x] = (count[x] || 0) + 1; });
  const present = [], missing = [], repeated = [];
  for (let i = 1; i <= 9; i++) { if (count[i]) { present.push(i); if (count[i] > 1) repeated.push(i); } else missing.push(i); }
  return { count: count, present: present, repeated: repeated, missing: missing };
}
/* YYYY-MM-DD only. A malformed date must raise an error, never silently
   become 0 and produce a wrong Personal Year. */
const DOB_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function assertDob(dob) {
  const md = DOB_RE.exec(String(dob));
  if (!md) throw new RangeError('Enter the date of birth as YYYY-MM-DD.');
  const month = +md[2], day = +md[3];
  if (month < 1 || month > 12 || day < 1 || day > 31) throw new RangeError('Enter a valid date of birth.');
  return { year: +md[1], month: month, day: day };
}
function personalYear(dob, year) {
  const p = assertDob(dob);
  const yDigits = String(year).split('').reduce(function (a, d) { return a + (+d); }, 0);
  return N.red(N.red(p.day) + N.red(p.month) + N.red(yDigits));
}
function timeline(mulank, py) {
  // 12 personal-month values, tagged best / caution / neutral by FRIEND/ENEMY of mulank
  const friend = N.FRIEND[mulank] || [], enemy = N.ENEMY[mulank] || [];
  const months = MONTHS.map(function (name, i) {
    const pm = N.red(py + (i + 1));
    let tone = 'neutral';
    if (friend.indexOf(pm) !== -1) tone = 'best'; else if (enemy.indexOf(pm) !== -1) tone = 'caution';
    return { month: name, personalMonth: pm, category: TIMING.monthCategory[String(pm)], tone: tone };
  });
  // Rank "best" months by how strongly the personal-month befriends the Mulank
  // (position in FRIEND[mulank]), so we pick the strongest months, not the
  // calendar-earliest. Stable sort keeps calendar order among equal strengths.
  const friendRank = {}; friend.forEach(function (n, idx) { friendRank[n] = idx; });
  const bestMonths = months.filter(function (m) { return m.tone === 'best'; })
    .sort(function (a, b) { return friendRank[a.personalMonth] - friendRank[b.personalMonth]; });
  return {
    months: months,
    best: bestMonths.slice(0, 3).map(function (m) { return m.month; }),
    caution: months.filter(function (m) { return m.tone === 'caution'; }).slice(0, 2).map(function (m) { return m.month; })
  };
}

/* ---- observation selection ---- */
function poleOf(num, axis) { const b = BASE.numbers[String(N.red(num))]; return b ? b.axes[axis] : null; }
function selectObservations(profile) {
  const core = [profile.mulank, profile.bhagyank];
  const allNums = [profile.mulank, profile.bhagyank, N.red(profile.nameNumber), N.red(profile.soulUrge), N.red(profile.personality)];
  const scored = OBS.observations.map(function (o) {
    let hits = 0; const t = o.trigger || {};
    (t.axisPole || []).forEach(function (ap) { if (core.some(function (n) { return poleOf(n, ap.axis) === ap.pole; })) hits++; });
    if (t.numbers && t.numbers.some(function (n) { return allNums.indexOf(n) !== -1; })) hits++;
    if (t.loshuRepeated && t.loshuRepeated.some(function (d) { return profile.loShu.repeated.indexOf(d) !== -1; })) hits++;
    if (t.loshuMissing && t.loshuMissing.some(function (d) { return profile.loShu.missing.indexOf(d) !== -1; })) hits++;
    const strength = hits >= 3 ? 'strong' : hits === 2 ? 'moderate' : 'exploratory';
    return { id: o.id, title: o.title, whatItMeans: o.whatItMeans, howItShows: o.howItShows, questionToVerify: o.questionToVerify, action: o.action, hits: hits, strength: strength };
  }).filter(function (o) { return o.hits > 0; });
  scored.sort(function (a, b) { return b.hits - a.hits; });
  return scored.slice(0, 12);
}

/* ---- remedy selection ---- */
function selectRemedies(profile) {
  const core = [profile.mulank, profile.bhagyank];
  const needs = {}; core.forEach(function (n) { (NEEDS_BY_NUMBER[n] || []).forEach(function (x) { needs[x] = 1; }); });
  const cand = REMEDIES.remedies.map(function (r) {
    const needHit = (r.forNeed || []).filter(function (x) { return needs[x]; }).length;
    const numHit = (r.forNumbers || []).filter(function (x) { return core.indexOf(x) !== -1; }).length;
    const iw = { high: 3, medium: 2, low: 1 }[r.impact] || 1;
    const ew = { low: 3, medium: 2, high: 1 }[r.effort] || 2; // low effort scores higher (effort asc)
    const relevance = needHit * 2 + (numHit > 0 ? 1 : 0);
    return { r: r, relevance: relevance, score: relevance * 100 + iw * 10 + ew };
  }).filter(function (c) { return c.relevance > 0; });
  cand.sort(function (a, b) { return b.score - a.score; });
  // take up to 5, at most one symbolic, ensure at least one behaviour and one free
  const out = []; let symbolic = 0;
  cand.forEach(function (c) {
    if (out.length >= 5) return;
    if (c.r.category === 'symbolic') { if (symbolic) return; symbolic++; }
    out.push(c.r);
  });
  if (!out.some(function (r) { return r.category === 'behaviour'; })) {
    const b = cand.find(function (c) { return c.r.category === 'behaviour'; }); if (b) out.unshift(b.r);
  }
  // Always include at least one genuinely free remedy, even once paid remedies
  // (cost 'optional-purchase') are added to the catalogue and outrank on score.
  if (!out.some(function (r) { return r.cost === 'free'; })) {
    let free = (cand.find(function (c) { return c.r.cost === 'free' && out.indexOf(c.r) === -1; }) || {}).r;
    if (!free) free = REMEDIES.remedies.find(function (r) { return r.cost === 'free' && !out.some(function (o) { return o.id === r.id; }); });
    if (free) { if (out.length >= 5) out.pop(); out.push(free); }
  }
  return out.slice(0, 5).map(function (r) { return { id: r.id, category: r.category, purpose: r.purpose, method: r.method, frequency: r.frequency, cost: r.cost, safetyNote: r.safetyNote, howToKnowWorking: r.howToKnowWorking, freeAlternative: r.freeAlternative }; });
}

/* ---- full report assembly (structured data, NOT final prose) ---- */
/* Career/money/relationship/wellbeing shaped by BOTH core numbers:
   the Mulank fields plus a Bhagyank insight when the two numbers differ. */
function domainFor(zone, m, b) {
  const primary = DOMAINS.numbers[String(m)][zone] || {};
  const merged = Object.assign({}, primary);
  merged.bhagyankInsight = (b !== m) ? (DOMAINS.numbers[String(b)][zone] || null) : null;
  return merged;
}
function buildReport(dob, name, opts) {
  opts = opts || {};
  assertDob(dob); // reject malformed dates up front, not silently as 0
  const year = opts.year || new Date().getFullYear();
  const m = N.moolank(dob), b = N.bhagyank(dob);
  const profile = {
    inputs: { name: name, dob: dob, year: year, priorities: opts.priorities || [], gender: opts.gender || null },
    mulank: m, bhagyank: b,
    nameNumber: N.nameNumber(name, 'all', true), soulUrge: N.nameNumber(name, 'vowels', true), personality: N.nameNumber(name, 'consonants', true),
    kua: opts.gender ? N.kua(dob, opts.gender) : null,
    successNumber: N.successNumber(dob, name), // single official formula (numerology.js)
    planet: { mulank: N.PLANET[m], bhagyank: N.PLANET[b] },
    luckyColour: N.COLOR[m][0], friendlyNumbers: N.FRIEND[m], enemyNumbers: N.ENEMY[m],
    loShu: loShu(dob)
  };
  const py = personalYear(dob, year);
  profile.observations = selectObservations(profile);
  return {
    profile: profile,
    synthesis: synthesize(m, b, opts),
    nameAlignment: { harmoniousWithBirth: (N.FRIEND[m] || []).indexOf(N.red(profile.nameNumber)) !== -1 },
    domains: {
      career: domainFor('career', m, b),
      money: domainFor('money', m, b),
      relationship: domainFor('relationship', m, b),
      wellbeing: domainFor('wellbeing', m, b)
    },
    timing: {
      personalYear: py,
      annual: TIMING.personalYear[String(py)],
      calendar: timeline(m, py)
    },
    observations: profile.observations,
    topFive: profile.observations.slice(0, 5).map(function (o) { return o.title; }),
    remedies: selectRemedies(profile)
  };
}

module.exports = { synthesize: synthesize, fromIntake: fromIntake, harmony: harmony, buildReport: buildReport, loShu: loShu, personalYear: personalYear };

if (require.main === module) {
  const dob = process.argv[2] || '1990-04-16';
  const name = process.argv[3] || 'Rahul Sharma';
  const priorities = process.argv[4] ? process.argv[4].split(',') : ['career'];
  const gender = process.argv[5] || 'male';
  console.log(JSON.stringify(buildReport(dob, name, { priorities: priorities, gender: gender }), null, 2));
}
