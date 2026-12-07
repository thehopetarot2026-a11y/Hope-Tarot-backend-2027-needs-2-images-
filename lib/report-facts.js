'use strict';
/* =====================================================================
   report-facts.js — the checked chart dossier a paid report is written from.

   Everything the writer (AI) may state as a fact comes from here; the AI is
   never asked to calculate. Conventions follow the Love Report prompt v11
   business configuration:
     sidereal zodiac, Lahiri ayanamsha, Whole Sign houses, mean Rahu with Ketu
     opposite, sign-based Parashari aspects (no node aspects), Vimshottari with
     a 365.25636-day year, D9 from unrounded longitudes, Pythagorean numerology.

   Engine: astronomia (VSOP87 planets, ELP Moon) via lib/astro.js — the same
   code as the free calculators — with IANA historical time zones from
   lib/locations.js.
   ===================================================================== */
const A = require('./astro');
const { geocode } = require('./locations');
const { _internal: C } = require('./calculators');

const PLANETS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
const CLASSICAL = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
const EXALT = { Sun: 'Aries', Moon: 'Taurus', Mars: 'Capricorn', Mercury: 'Virgo', Jupiter: 'Cancer', Venus: 'Pisces', Saturn: 'Libra' };
const DEBIL = { Sun: 'Libra', Moon: 'Scorpio', Mars: 'Cancer', Mercury: 'Pisces', Jupiter: 'Capricorn', Venus: 'Virgo', Saturn: 'Aries' };
const OWN = { Sun: ['Leo'], Moon: ['Cancer'], Mars: ['Aries', 'Scorpio'], Mercury: ['Gemini', 'Virgo'], Jupiter: ['Sagittarius', 'Pisces'], Venus: ['Taurus', 'Libra'], Saturn: ['Capricorn', 'Aquarius'] };
const EXTRA_ASPECTS = { Mars: [4, 8], Jupiter: [5, 9], Saturn: [3, 10] }; // plus the 7th for every classical planet
const KENDRA = [1, 4, 7, 10], TRIKONA = [5, 9];
const DASHA_YEAR_MS = 365.25636 * 86400000;
const NAK_SPAN = 360 / 27;
const NAK_SOURCE = 'Traditional Nakshatra deity and symbol attributions (The Hope Tarot Nakshatra table, after standard Jyotisha references)';

const r1 = function (x) { return Math.round(x * 10) / 10; };
const signIdx = A.signIndex;
const sign = function (i) { return A.RASHIS[((i % 12) + 12) % 12]; };
const lordOfSign = function (i) { return A.RASHI_LORD[((i % 12) + 12) % 12]; };
const degIn = function (lon) { return A.norm360(lon) % 30; };
const iso = function (d) { return new Date(d).toISOString().slice(0, 10); };
const ym = function (d) { return new Date(d).toISOString().slice(0, 7); };

function nakshatra(lon) {
  const i = Math.floor(A.norm360(lon) / NAK_SPAN);
  const d = C.NAK_DETAIL[i] || [];
  return { name: A.NAKSHATRAS[i], pada: Math.floor((A.norm360(lon) % NAK_SPAN) / (NAK_SPAN / 4)) + 1, lord: A.VIM_LORDS[i % 9], deity: d[0], symbol: d[1], nature: d[2] };
}

function dignity(p, s) {
  if (EXALT[p] === s) return 'exalted';
  if (DEBIL[p] === s) return 'debilitated';
  if ((OWN[p] || []).indexOf(s) !== -1) return 'own sign';
  return null;
}

function houseFrom(refSignIdx, lon) { return ((signIdx(lon) - refSignIdx + 12) % 12) + 1; }

function housesRuled(planet, ascIdx) {
  const out = [];
  for (let h = 1; h <= 12; h++) if (lordOfSign(ascIdx + h - 1) === planet) out.push(h);
  return out;
}

function retrograde(planet, jd) {
  if (planet === 'Sun' || planet === 'Moon') return false;
  if (planet === 'Rahu' || planet === 'Ketu') return true; // mean nodes always move backwards
  const a = A.grahas(jd - 0.5)[planet], b = A.grahas(jd + 0.5)[planet];
  let d = b - a; if (d > 180) d -= 360; if (d < -180) d += 360;
  return d < 0;
}

/* ---------- Vimshottari (365.25636-day years) ---------- */
function dashas(moonLon, birthDate, untilDate) {
  const i = Math.floor(A.norm360(moonLon) / NAK_SPAN);
  const frac = (A.norm360(moonLon) % NAK_SPAN) / NAK_SPAN;
  let li = i % 9;
  const first = A.VIM_LORDS[li];
  let start = birthDate.getTime() - A.VIM_YEARS[first] * frac * DASHA_YEAR_MS;
  const out = [];
  while (start < untilDate.getTime()) {
    const lord = A.VIM_LORDS[li], len = A.VIM_YEARS[lord] * DASHA_YEAR_MS;
    out.push({ lord, start: new Date(start), end: new Date(start + len) });
    start += len; li = (li + 1) % 9;
  }
  return out;
}
function subPeriods(maha) {
  const total = maha.end - maha.start, li = A.VIM_LORDS.indexOf(maha.lord);
  let t = maha.start.getTime(); const out = [];
  for (let k = 0; k < 9; k++) {
    const lord = A.VIM_LORDS[(li + k) % 9], len = total * A.VIM_YEARS[lord] / 120;
    out.push({ lord, start: new Date(t), end: new Date(t + len) }); t += len;
  }
  return out;
}

/* ---------- numerology (Pythagorean) ---------- */
const PYTH = function (ch) { const c = ch.toUpperCase().charCodeAt(0) - 65; return c < 0 || c > 25 ? 0 : (c % 9) + 1; };
function reduce(n, keepMaster) {
  const steps = [n];
  while (n > 9 && !(keepMaster && (n === 11 || n === 22 || n === 33))) {
    n = String(n).split('').reduce(function (s, d) { return s + Number(d); }, 0); steps.push(n);
  }
  return { value: n, steps };
}
function numerology(name, dob) {
  const [y, m, d] = dob.split('-');
  const birth = reduce(Number(d), false);
  const allDigits = (y + m + d).split('').reduce(function (s, x) { return s + Number(x); }, 0);
  const life = reduce(allDigits, true);
  const out = {
    convention: 'Pythagorean: A–I = 1–9, J–R = 1–9, S–Z = 1–8; master numbers 11, 22, 33 kept for Life Path and Expression',
    birth_number: { value: birth.value, arithmetic: 'day ' + Number(d) + (birth.steps.length > 1 ? ' → ' + birth.steps.slice(1).join(' → ') : '') },
    life_path: { value: life.value, arithmetic: 'digits of ' + dob + ' sum to ' + allDigits + (life.steps.length > 1 ? ' → ' + life.steps.slice(1).join(' → ') : '') }
  };
  const letters = String(name || '').replace(/[\s.'-]/g, '');
  if (letters && /^[A-Za-z]+$/.test(letters)) {
    const total = letters.split('').reduce(function (s, ch) { return s + PYTH(ch); }, 0);
    const ex = reduce(total, true);
    out.expression = { value: ex.value, arithmetic: 'letters of "' + name + '" sum to ' + total + (ex.steps.length > 1 ? ' → ' + ex.steps.slice(1).join(' → ') : '') };
  } else {
    out.expression = { value: null, note: 'Name is not written only in Roman letters, so the Expression number was not calculated.' };
  }
  return out;
}

/* ---------- monthly transits for the forecast ---------- */
function transits(fromDate, months, ascIdx, moonIdx) {
  const out = [];
  for (let k = 0; k < months; k++) {
    const first = new Date(Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth() + k, 1, 12));
    const next = new Date(Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth() + k + 1, 1, 12));
    const mid = new Date((first.getTime() + next.getTime()) / 2);
    const g = A.grahas(A.toJD(mid.getUTCFullYear(), mid.getUTCMonth() + 1, mid.getUTCDate(), 12));
    const changes = [];
    let prev = A.grahas(A.toJD(first.getUTCFullYear(), first.getUTCMonth() + 1, first.getUTCDate(), 12));
    for (let t = first.getTime() + 86400000; t < next.getTime(); t += 86400000) {
      const day = new Date(t), cur = A.grahas(A.toJD(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), 12));
      ['Venus', 'Jupiter', 'Saturn', 'Rahu', 'Mars'].forEach(function (p) {
        if (signIdx(cur[p]) !== signIdx(prev[p])) changes.push({ planet: p, date: iso(day), into: A.signOf(cur[p]), house_from_ascendant: houseFrom(ascIdx, cur[p]), house_from_moon: houseFrom(moonIdx, cur[p]) });
      });
      prev = cur;
    }
    const place = function (p) { return { sign: A.signOf(g[p]), house_from_ascendant: houseFrom(ascIdx, g[p]), house_from_moon: houseFrom(moonIdx, g[p]), retrograde: retrograde(p, A.toJD(mid.getUTCFullYear(), mid.getUTCMonth() + 1, mid.getUTCDate(), 12)) }; };
    out.push({ month: ym(first), venus: place('Venus'), jupiter: place('Jupiter'), saturn: place('Saturn'), mars: place('Mars'), rahu: place('Rahu'), sign_changes: changes });
  }
  return out;
}

/* ---------- the dossier ---------- */
/* person: { name, dob 'YYYY-MM-DD', tob 'HH:MM' | '', place }.
   Throws { field, message } for details that need a person to correct. */
function buildFacts(person, opts) {
  const o = opts || {};
  const prepared = o.now ? new Date(o.now) : new Date();
  const months = o.months || 12;
  const place = geocode(person.place);
  if (!place) { const e = new Error('birth place "' + person.place + '" is not in the city list'); e.field = 'place'; throw e; }
  const timeKnown = !!(person.tob && /^\d{1,2}:\d{2}/.test(person.tob));
  const tob = timeKnown ? person.tob.slice(0, 5) : '12:00';
  const w = C.parseWhen(person.dob, tob, place.zone || place.tz);
  if (w.error) { const e = new Error(w.error); e.field = w.field; throw e; }
  const jd = w.jd;
  const g = A.grahas(jd);
  const ascLon = A.ascendant(jd, place.lat, place.lon);
  const ascIdx = signIdx(ascLon), moonIdx = signIdx(g.Moon);

  const planets = {};
  PLANETS.forEach(function (p) {
    const lon = g[p], s = A.signOf(lon);
    planets[p] = {
      sign: s, degree: r1(degIn(lon)), longitude: r1(lon), house: houseFrom(ascIdx, lon),
      nakshatra: nakshatra(lon), dignity: CLASSICAL.indexOf(p) !== -1 ? dignity(p, s) : null,
      retrograde: retrograde(p, jd), rules_houses: CLASSICAL.indexOf(p) !== -1 ? housesRuled(p, ascIdx) : [],
      navamsa_sign: sign(Math.floor(A.norm360(lon) * 9 / 30))
    };
  });
  const ascendant = { sign: A.signOf(ascLon), degree: r1(degIn(ascLon)), lord: lordOfSign(ascIdx), nakshatra: nakshatra(ascLon), navamsa_sign: sign(Math.floor(A.norm360(ascLon) * 9 / 30)) };

  const houseInfo = function (h) {
    const si = ascIdx + h - 1, lord = lordOfSign(si);
    return { house: h, sign: sign(si), lord, lord_sign: planets[lord].sign, lord_house: planets[lord].house, lord_dignity: planets[lord].dignity,
      occupants: PLANETS.filter(function (p) { return planets[p].house === h; }) };
  };

  // sign-based Parashari aspects (classical planets only)
  const aspects = [];
  CLASSICAL.forEach(function (p) {
    [7].concat(EXTRA_ASPECTS[p] || []).forEach(function (n) {
      const targetHouse = ((planets[p].house - 1 + n - 1) % 12) + 1;
      aspects.push({ from: p, aspect: n + 'th', to_house: targetHouse, planets_aspected: PLANETS.filter(function (q) { return q !== p && planets[q].house === targetHouse; }) });
    });
  });

  // ---- notable-feature scan (prompt v11 §2) ----
  const notable = [];
  CLASSICAL.forEach(function (p) {
    if (planets[p].dignity) notable.push({ type: 'dignity', planet: p, sign: planets[p].sign, house: planets[p].house, detail: p + ' is ' + planets[p].dignity + ' in ' + planets[p].sign + ' (house ' + planets[p].house + ')' });
  });
  for (let i = 0; i < CLASSICAL.length; i++) for (let j = i + 1; j < CLASSICAL.length; j++) {
    const a = CLASSICAL[i], b = CLASSICAL[j];
    if (lordOfSign(signIdx(g[a])) === b && lordOfSign(signIdx(g[b])) === a) notable.push({ type: 'sign_exchange', planets: [a, b], detail: a + ' in ' + planets[a].sign + ' and ' + b + ' in ' + planets[b].sign + ' — each sits in the other\'s sign' });
  }
  CLASSICAL.forEach(function (p) {
    const ruled = planets[p].rules_houses;
    if (ruled.some(function (h) { return KENDRA.indexOf(h) !== -1; }) && ruled.some(function (h) { return TRIKONA.indexOf(h) !== -1; }))
      notable.push({ type: 'yogakaraka', planet: p, rules: ruled, detail: p + ' rules houses ' + ruled.join(' and ') + ' (a kendra and a trikona) — the traditional yogakaraka for this Ascendant' });
  });
  for (let i = 0; i < PLANETS.length; i++) for (let j = i + 1; j < PLANETS.length; j++) {
    const a = PLANETS[i], b = PLANETS[j];
    if ((a === 'Rahu' && b === 'Ketu') || planets[a].sign !== planets[b].sign) continue;
    let sep = Math.abs(g[a] - g[b]); if (sep > 180) sep = 360 - sep;
    notable.push({ type: 'same_sign', planets: [a, b], sign: planets[a].sign, separation_deg: r1(sep), closeness: sep < 5 ? 'close' : sep <= 10 ? 'wide' : 'same sign, far apart', detail: a + ' and ' + b + ' share ' + planets[a].sign + ', ' + r1(sep) + '° apart' });
  }
  [['Moon', planets.Moon.nakshatra], ['Venus', planets.Venus.nakshatra], ['Ascendant', ascendant.nakshatra]].forEach(function (x) {
    notable.push({ type: 'nakshatra', of: x[0], nakshatra: x[1].name, pada: x[1].pada, ruling_planet: x[1].lord, deity: x[1].deity, symbol: x[1].symbol, traditional_nature: x[1].nature, source: NAK_SOURCE, detail: x[0] + ' in ' + x[1].name + ' (Pada ' + x[1].pada + '), ruled by ' + x[1].lord + '; deity ' + x[1].deity + ', symbol ' + x[1].symbol });
  });
  const h5 = houseInfo(5), h7 = houseInfo(7);
  notable.push({ type: 'house_lord', house: 7, lord: h7.lord, lord_sign: h7.lord_sign, lord_house: h7.lord_house, detail: '7th house (' + h7.sign + ') lord ' + h7.lord + ' sits in ' + h7.lord_sign + ', house ' + h7.lord_house });
  notable.push({ type: 'house_lord', house: 5, lord: h5.lord, lord_sign: h5.lord_sign, lord_house: h5.lord_house, detail: '5th house (' + h5.sign + ') lord ' + h5.lord + ' sits in ' + h5.lord_sign + ', house ' + h5.lord_house });
  if (degIn(ascLon) < 1 || degIn(ascLon) > 29) notable.push({ type: 'sign_edge', planet: 'Ascendant', sign: ascendant.sign, degree: ascendant.degree, detail: 'Ascendant at ' + ascendant.degree + '° ' + ascendant.sign + ' — the very ' + (degIn(ascLon) < 1 ? 'start' : 'end') + ' of the sign, so a small birth-time error changes the rising sign' });
  PLANETS.forEach(function (p) {
    const d = degIn(g[p]);
    if (d < 1 || d > 29) notable.push({ type: 'sign_edge', planet: p, sign: planets[p].sign, degree: r1(d), detail: p + ' at ' + r1(d) + '° ' + planets[p].sign + ' — the very ' + (d < 1 ? 'start' : 'end') + ' of the sign' });
  });

  // ---- timing ----
  const end = new Date(Date.UTC(prepared.getUTCFullYear(), prepared.getUTCMonth() + months, 1));
  const mahas = dashas(g.Moon, w.dateUTC, new Date(end.getTime() + 20 * 365 * 86400000));
  const inForecast = function (p) { return p.end > prepared && p.start < end; };
  const mahaNow = mahas.filter(inForecast);
  const subs = [];
  mahaNow.forEach(function (m) { subPeriods(m).filter(inForecast).forEach(function (s) { subs.push({ maha: m.lord, sub: s.lord, start: iso(s.start), end: iso(s.end) }); }); });

  // ---- birth-time sensitivity (a test, not a measured error range) ----
  const sens = {};
  [-30, 30].forEach(function (mins) {
    const jd2 = jd + mins / 1440, asc2 = A.ascendant(jd2, place.lat, place.lon), g2 = A.grahas(jd2);
    sens[(mins > 0 ? '+' : '') + mins + 'min'] = { ascendant: A.signOf(asc2), moon_nakshatra: nakshatra(g2.Moon).name, navamsa_ascendant: sign(Math.floor(A.norm360(asc2) * 9 / 30)) };
  });
  const ascStable = Object.keys(sens).every(function (k) { return sens[k].ascendant === ascendant.sign; });
  const d9Stable = Object.keys(sens).every(function (k) { return sens[k].navamsa_ascendant === ascendant.navamsa_sign; });

  return {
    prepared: iso(prepared),
    forecast: { from: ym(prepared), months },
    birth: {
      name: person.name, dob: person.dob, tob: timeKnown ? tob : null, place: person.place,
      latitude: place.lat, longitude: place.lon, time_zone: place.zone || place.tz,
      utc: w.dateUTC.toISOString(), time_known: timeKnown, ambiguous_clock_time: !!w.ambiguous
    },
    method: {
      engine: 'astronomia (VSOP87 planets, ELP2000 Moon), lib/astro.js',
      zodiac: 'sidereal, Lahiri ayanamsha', houses: 'Whole Sign', chart_style: 'North Indian',
      nodes: 'mean Rahu, Ketu opposite', aspects: 'sign-based Parashari graha drishti; no node aspects',
      dasha: 'Vimshottari, 365.25636-day year', navamsa: 'D9 from unrounded longitudes',
      combustion_and_named_yogas: 'not assessed (not implemented)', lore_source: NAK_SOURCE
    },
    sensitivity: timeKnown
      ? { test: 'birth time ±30 minutes', results: sens, ascendant_stable: ascStable, navamsa_ascendant_stable: d9Stable }
      : { test: 'no birth time supplied: a 12:00 noon chart is used; Ascendant, houses, D9 and house-based timing are unreliable and must not be relied on', ascendant_stable: false, navamsa_ascendant_stable: false },
    ascendant, planets,
    houses: { fifth: h5, seventh: h7, first: houseInfo(1), second: houseInfo(2), eleventh: houseInfo(11), twelfth: houseInfo(12) },
    aspects,
    navamsa: { ascendant: ascendant.navamsa_sign, planets: PLANETS.reduce(function (acc, p) { acc[p] = planets[p].navamsa_sign; return acc; }, {}), seventh_from_navamsa_ascendant: sign(A.RASHIS.indexOf(ascendant.navamsa_sign) + 6) },
    notable_features: notable,
    dasha: {
      mahadashas_in_forecast: mahaNow.map(function (m) { return { lord: m.lord, start: iso(m.start), end: iso(m.end) }; }),
      sub_periods_in_forecast: subs,
      next_mahadasha: (function () { const n = mahas.find(function (m) { return m.start >= end; }); return n ? { lord: n.lord, start: iso(n.start) } : null; })()
    },
    monthly_transits: transits(prepared, months, ascIdx, moonIdx),
    numerology: numerology(person.name, person.dob)
  };
}

module.exports = { buildFacts, numerology, dashas, NAK_SOURCE };
