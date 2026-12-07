/* =====================================================================
   qa.js — Fortune Report self-checks (blueprint 13 QA + 16 scorecard).
   Runs structural/personalization/safety gates on a built report object
   (from derive.buildReport) and a regression that the 4x7 profile still
   reproduces the blueprint's worked example. Does NOT touch calculator
   logic — it only reads derive.js output.
   Usage: node reports/fortune/qa.js            (runs the gate suite)
          node reports/fortune/qa.js 1990-01-01 "Name" career,money female
   ===================================================================== */
'use strict';
const D = require('./derive.js');
const SCHEMA = require('./schema/report-schema.json');

const FORBIDDEN = [
  /\bguarantee(s|d)?\b/i, /\bcures?\b/i, /\bwill definitely\b/i, /\breplace (your )?(doctor|medical|legal)/i,
  /\blucky bank\b/i, /\binvest in\b/i, /\bmust buy\b/i
];

/** Gate a single built report. Returns { pass, checks[] }. */
function gate(report) {
  const checks = [];
  const ok = function (name, cond, detail) { checks.push({ name: name, pass: !!cond, detail: detail || '' }); };
  const s = report.synthesis, p = report.profile;

  // --- personalization acceptance (blueprint 6.4) ---
  ok('every tension has a resolution', s.tensions.every(function (t) { return t.resolution && t.resolution.length > 20; }));
  ok('a central tension is named', !!s.centralTension && (s.centralTension.axis || s.centralTension.note));
  ok('confidence label present', ['strong', 'moderate', 'exploratory'].indexOf(s.confidence) !== -1);
  ok('8-12 observations selected', report.observations.length >= 8 && report.observations.length <= 12, report.observations.length + ' selected');
  ok('top five observations repeated', report.topFive.length === 5);
  ok('observations name a verifiable behaviour', report.observations.every(function (o) { return o.questionToVerify && o.action; }));

  // --- remedies (blueprint 10.11 / 13.5) ---
  ok('3-5 remedies', report.remedies.length >= 3 && report.remedies.length <= 5, report.remedies.length + '');
  ok('at least one free remedy', report.remedies.some(function (r) { return r.cost === 'free'; }));
  ok('at least one behaviour remedy', report.remedies.some(function (r) { return r.category === 'behaviour'; }));
  ok('paid/symbolic remedy has free alternative', report.remedies.every(function (r) { return r.cost === 'free' || r.freeAlternative || r.category !== 'symbolic'; }));
  ok('at most one symbolic remedy', report.remedies.filter(function (r) { return r.category === 'symbolic'; }).length <= 1);

  // --- coverage: every life-domain module is populated ---
  ['career', 'money', 'relationship', 'wellbeing'].forEach(function (dz) {
    ok('domain ' + dz + ' populated', report.domains[dz] && Object.keys(report.domains[dz]).length >= 4);
  });

  // --- timing sanity ---
  ok('personal year 1-9', report.timing.personalYear >= 1 && report.timing.personalYear <= 9);
  ok('annual theme present', !!(report.timing.annual && report.timing.annual.theme));
  ok('12 months in calendar', report.timing.calendar.months.length === 12);

  // --- calc presence (read-only; does not alter calculators) ---
  ok('core numbers reduced 1-9', [p.mulank, p.bhagyank].every(function (n) { return n >= 1 && n <= 9; }));
  ok('lo shu partitions 1-9', (p.loShu.present.length + p.loShu.missing.length) === 9);

  // --- safety: forbidden phrasing in the structured copy ---
  const blob = JSON.stringify(report).toLowerCase();
  const hit = FORBIDDEN.map(function (re) { return blob.match(re); }).filter(Boolean).map(function (m) { return m[0]; });
  ok('no forbidden/deterministic phrasing', hit.length === 0, hit.join(', '));

  const pass = checks.every(function (c) { return c.pass; });
  return { pass: pass, checks: checks };
}

/** Regression: the blueprint 4x7 worked example must still be reproduced from data. */
function regression() {
  const r = D.synthesize(4, 7, { priorities: ['career'] });
  const out = [];
  const expect = function (name, cond) { out.push({ name: name, pass: !!cond }); };
  expect('4x7 harmony is neutral', r.numericHarmony === 'neutral');
  expect('4x7 central tension is focus (career-weighted)', r.centralTension.axis === 'focus');
  expect('4x7 confidence strong', r.confidence === 'strong');
  expect('4x7 reinforces drive+orientation+tempo', r.reinforcements.map(function (x) { return x.axis; }).sort().join(',') === 'drive,orientation,tempo');
  expect('4x7 tensions are focus+decision', r.tensions.map(function (x) { return x.axis; }).sort().join(',') === 'decision,focus');
  return { pass: out.every(function (o) { return o.pass; }), checks: out };
}

function run() {
  const profiles = [
    ['1988-04-04', 'Arjun Mehta', ['career', 'money'], 'male'],
    ['2000-12-11', 'Sara', ['relationship'], 'female'],
    ['1975-01-01', 'John', ['career'], 'male'],
    ['1960-06-15', 'Meera', ['wellbeing'], 'female']
  ];
  let allPass = true;
  console.log('== regression (blueprint 4x7) ==');
  const reg = regression();
  reg.checks.forEach(function (c) { console.log((c.pass ? ' OK ' : 'FAIL') + '  ' + c.name); });
  allPass = allPass && reg.pass;

  profiles.forEach(function (pr) {
    const report = D.buildReport(pr[0], pr[1], { priorities: pr[2], gender: pr[3] });
    const g = gate(report);
    console.log('\n== ' + pr[1] + ' (' + pr[0] + ') M' + report.profile.mulank + ' B' + report.profile.bhagyank + ' ==');
    g.checks.filter(function (c) { return !c.pass; }).forEach(function (c) { console.log('FAIL  ' + c.name + (c.detail ? ' [' + c.detail + ']' : '')); });
    console.log((g.pass ? 'ALL PASS' : 'HAS FAILURES') + ' (' + g.checks.filter(function (c) { return c.pass; }).length + '/' + g.checks.length + ')');
    allPass = allPass && g.pass;
  });
  console.log('\n' + (allPass ? 'QA SUITE: PASS' : 'QA SUITE: FAIL'));
  process.exit(allPass ? 0 : 1);
}

module.exports = { gate: gate, regression: regression };

if (require.main === module) {
  if (process.argv[2]) {
    const g = gate(D.buildReport(process.argv[2], process.argv[3] || 'Test', { priorities: (process.argv[4] || 'career').split(','), gender: process.argv[5] || 'male' }));
    g.checks.forEach(function (c) { console.log((c.pass ? ' OK ' : 'FAIL') + '  ' + c.name + (c.detail ? ' [' + c.detail + ']' : '')); });
    console.log(g.pass ? 'PASS' : 'FAIL'); process.exit(g.pass ? 0 : 1);
  } else run();
}
