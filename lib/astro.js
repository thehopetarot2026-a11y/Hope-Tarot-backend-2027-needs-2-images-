'use strict';
/* =====================================================================
   astro.js — pure Vedic-astronomy helpers (no UI, no I/O).
   Positions via VSOP87 (planets) + ELP2000 (Moon) through `astronomia`,
   converted to sidereal with the Lahiri (Chitra-paksha) ayanamsa.
   Accuracy ~arc-minute — used only for sign / nakshatra / dosha / dasha.
   Sources: Meeus, Astronomical Algorithms; VSOP87 (Bretagnon & Francou);
   ELP2000 (Chapront); Lahiri ayanamsa (Govt. of India standard).
   ===================================================================== */
const astronomia = require('astronomia');
const { planetposition, moonposition } = astronomia;

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const norm360 = d => ((d % 360) + 360) % 360;

/* ---- planet ephemeris data (loaded once) ----
   Static requires (literal paths) so Vercel's dependency tracer (@vercel/nft)
   bundles the data files; a dynamic `require('astronomia/data/'+n)` was dropped
   at build time -> "Cannot find module .../vsop87Bearth.cjs" at runtime. */
const mkPlanet = m => new planetposition.Planet(m.default || m);
const EARTH = mkPlanet(require('astronomia/data/vsop87Bearth'));
const PLANETS = {
  mercury: mkPlanet(require('astronomia/data/vsop87Bmercury')),
  venus: mkPlanet(require('astronomia/data/vsop87Bvenus')),
  mars: mkPlanet(require('astronomia/data/vsop87Bmars')),
  jupiter: mkPlanet(require('astronomia/data/vsop87Bjupiter')),
  saturn: mkPlanet(require('astronomia/data/vsop87Bsaturn'))
};

/* ---- constant tables (standard) ---- */
const RASHIS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const RASHI_LORD = ['Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Saturn', 'Jupiter'];
const NAKSHATRAS = ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'];
/* Vimshottari lord cycle (repeats ×3) and Mahadasha years — Σ=120 */
const VIM_LORDS = ['Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'];
const VIM_YEARS = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };

/* ---- time ---- */
// Gregorian calendar date + UT decimal hour -> Julian Day
function toJD(year, month, day, hourUT) {
  let y = year, m = month;
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  const dd = day + (hourUT || 0) / 24;
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + dd + B - 1524.5;
}
const T_centuries = jd => (jd - 2451545.0) / 36525.0;

/* Lahiri ayanamsa (deg). Anchor 23.85° at J2000, precession 50.2909"/yr. */
function ayanamsa(jd) {
  return 23.85 + ((jd - 2451545.0) / 365.25) * (50.2909 / 3600);
}
/* mean obliquity of ecliptic (deg) — Meeus 22.2 */
function obliquity(jd) {
  const T = T_centuries(jd);
  return 23.439291 - 0.0130042 * T - 1.64e-7 * T * T + 5.04e-7 * T * T * T;
}
/* mean lunar ascending node Ω (deg) — Rahu (mean node), Meeus 47.7 */
function meanNode(jd) {
  const T = T_centuries(jd);
  return norm360(125.04452 - 1934.136261 * T + 0.0020708 * T * T + (T * T * T) / 450000);
}
/* Greenwich apparent sidereal time (deg) then local */
function localSiderealDeg(jd, lonEastDeg) {
  const T = T_centuries(jd);
  let gmst = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T - (T * T * T) / 38710000;
  return norm360(norm360(gmst) + lonEastDeg);
}

/* geocentric ecliptic longitude (tropical, deg) of a VSOP planet */
function geoTropLon(planet, jd) {
  const p = planet.position(jd), e = EARTH.position(jd);
  const pr = [p.range * Math.cos(p.lat) * Math.cos(p.lon), p.range * Math.cos(p.lat) * Math.sin(p.lon), p.range * Math.sin(p.lat)];
  const er = [e.range * Math.cos(e.lat) * Math.cos(e.lon), e.range * Math.cos(e.lat) * Math.sin(e.lon), e.range * Math.sin(e.lat)];
  return norm360(Math.atan2(pr[1] - er[1], pr[0] - er[0]) * R2D);
}

/* Apparent tropical Sun: VSOP87 with nutation, aberration and UT-to-TT.
   Keep this separate from the sidereal conversion so the UI can label both. */
function sunLongitude(jd) {
  const jde = new astronomia.julian.CalendarGregorian().fromJD(jd).toJDE();
  return norm360(astronomia.solar.apparentVSOP87(EARTH, jde).lon * R2D);
}

/* All nine grahas as SIDEREAL longitudes (deg) at jd */
function grahas(jd) {
  const ay = ayanamsa(jd);
  const sid = tropLon => norm360(tropLon - ay);
  const sunTrop = sunLongitude(jd);
  const moonTrop = norm360(moonposition.position(jd).lon * R2D);
  const node = meanNode(jd);
  return {
    Sun: sid(sunTrop), Moon: sid(moonTrop),
    Mars: sid(geoTropLon(PLANETS.mars, jd)), Mercury: sid(geoTropLon(PLANETS.mercury, jd)),
    Jupiter: sid(geoTropLon(PLANETS.jupiter, jd)), Venus: sid(geoTropLon(PLANETS.venus, jd)),
    Saturn: sid(geoTropLon(PLANETS.saturn, jd)), Rahu: sid(node), Ketu: sid(norm360(node + 180))
  };
}

/* sidereal Ascendant (Lagna) longitude (deg). Needs lat/lon. */
function ascendant(jd, latDeg, lonEastDeg) {
  const ramc = localSiderealDeg(jd, lonEastDeg) * D2R;
  const eps = obliquity(jd) * D2R, lat = latDeg * D2R;
  let asc = Math.atan2(Math.cos(ramc), -(Math.sin(eps) * Math.tan(lat) + Math.cos(eps) * Math.sin(ramc)));
  asc = norm360(asc * R2D);
  return norm360(asc - ayanamsa(jd)); // sidereal
}

/* ---- helpers on longitudes ---- */
const signIndex = lon => Math.floor(norm360(lon) / 30);            // 0..11
const signOf = lon => RASHIS[signIndex(lon)];
function nakshatraOf(moonLon) {
  const span = 360 / 27;                    // 13°20'
  const idx = Math.floor(norm360(moonLon) / span);
  const pada = Math.floor((norm360(moonLon) % span) / (span / 4)) + 1;
  return { index: idx, name: NAKSHATRAS[idx], pada, lord: VIM_LORDS[idx % 9] };
}

/* Vimshottari dasha timeline from Moon's nakshatra fraction.
   birthDateUTC: JS Date (UTC) of birth. Returns [{lord, start, end}] Mahadashas. */
function vimshottari(moonLon, birthDate, throughDate) {
  const span = 360 / 27;
  const nak = Math.floor(norm360(moonLon) / span);
  const frac = (norm360(moonLon) % span) / span;         // fraction elapsed in nakshatra
  const startLord = VIM_LORDS[nak % 9];
  let li = VIM_LORDS.indexOf(startLord);
  const YEAR_MS = 365.2425 * 24 * 3600 * 1000;
  // balance of first dasha at birth
  let remaining = VIM_YEARS[startLord] * (1 - frac);
  let t = birthDate.getTime();
  const out = [];
  // first (partial) period started before birth; its end:
  let end = t + remaining * YEAR_MS;
  out.push({ lord: startLord, start: new Date(t - VIM_YEARS[startLord] * frac * YEAR_MS), end: new Date(end) });
  t = end;
  const through = (throughDate || new Date()).getTime();
  for (let k = 1; k < 9 || t <= through; k++) {
    li = (li + 1) % 9; const lord = VIM_LORDS[li];
    end = t + VIM_YEARS[lord] * YEAR_MS;
    out.push({ lord, start: new Date(t), end: new Date(end) });
    t = end;
  }
  return out;
}
function currentDasha(periods, when) {
  const w = (when || new Date()).getTime();
  return periods.find(p => p.start.getTime() <= w && w < p.end.getTime()) || null;
}

/* Sade Sati: Saturn in 12th/1st/2nd sign from natal Moon sign. */
function sadeSati(natalMoonLon, whenJd) {
  const moonSign = signIndex(natalMoonLon);
  const satSign = signIndex(grahas(whenJd).Saturn);
  const diff = ((satSign - moonSign) + 12) % 12; // 0=same,11=12th,1=2nd
  const active = diff === 11 || diff === 0 || diff === 1;
  const phase = diff === 11 ? 'Rising' : diff === 0 ? 'Peak' : diff === 1 ? 'Setting' : null;
  return { active, phase, moonSign: RASHIS[moonSign], saturnSign: RASHIS[satSign] };
}

/* Approximate start/end dates of the current (or next upcoming) Sade Sati —
   Saturn's ~7.5-year passage over the 12th, 1st and 2nd signs from the natal
   Moon. Dates are approximate: brief retrograde exits near a sign edge are
   bridged so the window stays contiguous. Returns null if none found ahead. */
function jdOfDate(d) { return toJD(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours()); }
function dateOfJd(jd) { return new Date((jd - 2440587.5) * 86400000); }
function sadeSatiWindow(natalMoonLon, refDate) {
  const moonSign = signIndex(natalMoonLon);
  const arcStart = ((moonSign + 11) % 12) * 30;               // start of the 12th sign from Moon
  const arcPos = (jd) => norm360(grahas(jd).Saturn - arcStart); // 0..90 => inside Sade Sati (12th–1st–2nd)
  const inWin = (jd) => arcPos(jd) < 90;
  // Bridge Saturn's retrograde wobble near the edges (up to ~120 days) so the
  // ~7.5-year passage isn't split into fragments.
  const solidBack = (jd) => inWin(jd) || inWin(jd - 35) || inWin(jd - 70) || inWin(jd - 120);
  const solidFwd = (jd) => inWin(jd) || inWin(jd + 35) || inWin(jd + 70) || inWin(jd + 120);
  const nowJd = jdOfDate(refDate);
  const activeNow = inWin(nowJd);
  // Anchor DEEP inside a window (Saturn over the Moon's own sign, arcPos 30–60)
  // so we never latch onto a brief boundary flicker.
  let anchor = null;
  if (activeNow) {
    anchor = nowJd; // already inside the current window — walking outward finds both edges
  } else {
    let jd = nowJd; // scan forward for the next window's deep point (Saturn over the Moon sign)
    for (let i = 0; i < 1400; i++) { const a = arcPos(jd); if (a >= 30 && a < 60) { anchor = jd; break; } jd += 10; }
    if (anchor === null) return null;
  }
  let s = anchor; while (solidBack(s - 10)) s -= 10;
  let startJd = anchor; for (let jd = s - 30; jd <= anchor; jd += 1) { if (inWin(jd)) { startJd = jd; break; } }
  let e = anchor; while (solidFwd(e + 10)) e += 10;
  let endJd = anchor; for (let jd = e + 30; jd >= anchor; jd -= 1) { if (inWin(jd)) { endJd = jd; break; } }
  return { active: activeNow, moonSign: RASHIS[moonSign], startJd, endJd, start: dateOfJd(startJd), end: dateOfJd(endJd) };
}

/* Antardasha (sub-periods) inside one Mahadasha. Same Vimshottari order starting
   from the Maha lord; each sub-period's length is proportional to its lord's
   dasha years. Returns [{lord, start, end}]. */
function antardashas(maha) {
  const total = maha.end.getTime() - maha.start.getTime();
  const li = VIM_LORDS.indexOf(maha.lord);
  let t = maha.start.getTime();
  const out = [];
  for (let k = 0; k < 9; k++) {
    const lord = VIM_LORDS[(li + k) % 9];
    const dur = total * (VIM_YEARS[lord] / 120);
    out.push({ lord, start: new Date(t), end: new Date(t + dur) });
    t += dur;
  }
  return out;
}
function currentAntardasha(subs, when) {
  const w = (when || new Date()).getTime();
  return subs.find(p => p.start.getTime() <= w && w < p.end.getTime()) || null;
}

/* Kaal Sarp: all 7 classical planets between Rahu->Ketu arc (one side). */
function kaalSarp(g) {
  const rahu = g.Rahu, ketu = g.Ketu;
  const arc = (lon) => ((lon - rahu) + 360) % 360; // 0..360 from Rahu
  const ketuArc = arc(ketu); // ~180
  const planets = [g.Sun, g.Moon, g.Mars, g.Mercury, g.Jupiter, g.Venus, g.Saturn];
  const allOneSide = planets.every(p => arc(p) < ketuArc) || planets.every(p => arc(p) > ketuArc);
  return allOneSide;
}

/* Manglik: Mars in house 1,2,4,7,8,12 from Lagna (and from Moon). */
function manglik(marsLon, lagnaLon) {
  const h = ((signIndex(marsLon) - signIndex(lagnaLon)) + 12) % 12 + 1;
  return [1, 2, 4, 7, 8, 12].includes(h);
}

module.exports = {
  norm360, toJD, ayanamsa, obliquity, meanNode, localSiderealDeg,
  grahas, sunLongitude, ascendant, signIndex, signOf, nakshatraOf, vimshottari, currentDasha,
  sadeSati, sadeSatiWindow, antardashas, currentAntardasha, dateOfJd,
  kaalSarp, manglik, RASHIS, RASHI_LORD, NAKSHATRAS, VIM_LORDS, VIM_YEARS
};
