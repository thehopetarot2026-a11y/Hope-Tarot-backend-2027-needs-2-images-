'use strict';

/* Daily Panchang values from the project's sidereal Sun/Moon ephemeris.
   Sunrise and sunset follow NOAA's solar equations with the standard
   apparent-horizon zenith of 90.833 degrees:
   https://gml.noaa.gov/grad/solcalc/solareqns.PDF */
const A = require('./astro');
const { geocode, cityDate, offsetMinutesAt, localDateTimeToUTC } = require('./locations');

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PAKSHA_TITHIS = [
  'Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi',
  'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi',
  'Trayodashi', 'Chaturdashi'
];
const YOGAS = [
  'Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda',
  'Sukarma', 'Dhriti', 'Shula', 'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata',
  'Harshana', 'Vajra', 'Siddhi', 'Vyatipata', 'Variyana', 'Parigha',
  'Shiva', 'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti'
];
const MOVABLE_KARANAS = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Garaja', 'Vanija', 'Vishti'];

function pad(value) { return String(value).padStart(2, '0'); }
function clampUnit(value) { return Math.max(-1, Math.min(1, value)); }
function normMinutes(value) { return ((value % 1440) + 1440) % 1440; }
function formatMinutes(value) {
  const minutes = Math.round(normMinutes(value));
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
}

function julianCentury(jd) { return (jd - 2451545.0) / 36525; }
function geomMeanLongSun(t) { return A.norm360(280.46646 + t * (36000.76983 + t * 0.0003032)); }
function geomMeanAnomalySun(t) { return 357.52911 + t * (35999.05029 - 0.0001537 * t); }
function eccentricityEarthOrbit(t) { return 0.016708634 - t * (0.000042037 + 0.0000001267 * t); }
function sunEquationOfCenter(t) {
  const m = geomMeanAnomalySun(t) * D2R;
  return Math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * m) * (0.019993 - 0.000101 * t) + Math.sin(3 * m) * 0.000289;
}
function sunApparentLongitude(t) {
  const omega = (125.04 - 1934.136 * t) * D2R;
  return geomMeanLongSun(t) + sunEquationOfCenter(t) - 0.00569 - 0.00478 * Math.sin(omega);
}
function meanObliquity(t) {
  const seconds = 21.448 - t * (46.815 + t * (0.00059 - t * 0.001813));
  return 23 + (26 + seconds / 60) / 60;
}
function obliquityCorrection(t) {
  return meanObliquity(t) + 0.00256 * Math.cos((125.04 - 1934.136 * t) * D2R);
}
function solarDeclination(t) {
  const e = obliquityCorrection(t) * D2R;
  const lambda = sunApparentLongitude(t) * D2R;
  return Math.asin(Math.sin(e) * Math.sin(lambda)) * R2D;
}
function equationOfTime(t) {
  const epsilon = obliquityCorrection(t) * D2R;
  const l0 = geomMeanLongSun(t) * D2R;
  const m = geomMeanAnomalySun(t) * D2R;
  const e = eccentricityEarthOrbit(t);
  const y = Math.tan(epsilon / 2) ** 2;
  const value = y * Math.sin(2 * l0) - 2 * e * Math.sin(m) +
    4 * e * y * Math.sin(m) * Math.cos(2 * l0) - 0.5 * y * y * Math.sin(4 * l0) -
    1.25 * e * e * Math.sin(2 * m);
  return value * 4 * R2D;
}

function eventMinutesUTC(jd, lat, lon, sunrise) {
  function estimate(t) {
    const decl = solarDeclination(t) * D2R;
    const latitude = lat * D2R;
    const cosH = clampUnit((Math.cos(90.833 * D2R) / (Math.cos(latitude) * Math.cos(decl))) - Math.tan(latitude) * Math.tan(decl));
    const hourAngle = Math.acos(cosH) * R2D;
    return 720 - 4 * (lon + (sunrise ? hourAngle : -hourAngle)) - equationOfTime(t);
  }
  const first = estimate(julianCentury(jd + 0.5));
  return estimate(julianCentury(jd + first / 1440));
}

function sunTimes(date, place) {
  const jd = A.toJD(date.year, date.month, date.day, 0);
  const localNoon = localDateTimeToUTC({ year: date.year, month: date.month, day: date.day, hour: 12, minute: 0 }, place.zone);
  const timezoneMinutes = localNoon.error ? place.tz * 60 : localNoon.offsetMinutes;
  return {
    sunrise: formatMinutes(eventMinutesUTC(jd, place.lat, place.lon, true) + timezoneMinutes),
    sunset: formatMinutes(eventMinutesUTC(jd, place.lat, place.lon, false) + timezoneMinutes)
  };
}

function tithiName(index) {
  if (index === 14) return 'Purnima';
  if (index === 29) return 'Amavasya';
  return `${index < 15 ? 'Shukla' : 'Krishna'} ${PAKSHA_TITHIS[index % 15]}`;
}

function karanaName(index) {
  if (index === 0) return 'Kimstughna';
  if (index === 57) return 'Shakuni';
  if (index === 58) return 'Chatushpada';
  if (index === 59) return 'Naga';
  return MOVABLE_KARANAS[(index - 1) % MOVABLE_KARANAS.length];
}

function calculate(city, requestedDate, now) {
  const place = geocode(city);
  if (!place) return { ok: false, error: 'Choose a supported city.' };

  const current = cityDate(now || new Date(), place.zone);
  const parsed = requestedDate ? parseDate(requestedDate) : current;
  if (!parsed) return { ok: false, error: 'Use a valid date in YYYY-MM-DD format.' };

  const isToday = parsed.year === current.year && parsed.month === current.month && parsed.day === current.day;
  const localHour = isToday ? current.hour + current.minute / 60 + current.second / 3600 : 12;
  const localMinute = Math.floor((localHour % 1) * 60);
  const instant = localDateTimeToUTC({ year: parsed.year, month: parsed.month, day: parsed.day, hour: Math.floor(localHour), minute: localMinute }, place.zone);
  if (instant.error) return { ok: false, error: instant.error };
  const utc = instant.date;
  const jd = A.toJD(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate(), utc.getUTCHours() + utc.getUTCMinutes() / 60 + utc.getUTCSeconds() / 3600);
  const grahas = A.grahas(jd);
  const elongation = A.norm360(grahas.Moon - grahas.Sun);
  const tithiIndex = Math.floor(elongation / 12);
  const karanaIndex = Math.floor(elongation / 6);
  const nakshatraIndex = Math.floor(A.norm360(grahas.Moon) / (360 / 27));
  const yogaIndex = Math.floor(A.norm360(grahas.Sun + grahas.Moon) / (360 / 27));
  const dateUTC = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  const dateISO = `${parsed.year}-${pad(parsed.month)}-${pad(parsed.day)}`;
  const solar = sunTimes(parsed, place);

  return {
    ok: true,
    city: String(city).trim(),
    date: dateISO,
    displayDate: `${WEEKDAYS[dateUTC.getUTCDay()]}, ${pad(parsed.day)} ${dateUTC.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })} ${parsed.year}`,
    weekday: WEEKDAYS[dateUTC.getUTCDay()],
    tithi: tithiName(tithiIndex),
    nakshatra: A.NAKSHATRAS[nakshatraIndex],
    yoga: YOGAS[yogaIndex],
    karana: karanaName(karanaIndex),
    moonSign: A.signOf(grahas.Moon),
    sunSign: A.signOf(grahas.Sun),
    paksha: tithiIndex < 15 ? 'Shukla (waxing)' : 'Krishna (waning)',
    sunrise: solar.sunrise,
    sunset: solar.sunset,
    timezoneOffset: offsetMinutesAt(instant.date, place.zone) / 60,
    effectiveTime: formatMinutes(localHour * 60),
    updatedAt: new Date().toISOString(),
    method: 'Sidereal Lahiri ephemeris; NOAA apparent sunrise/sunset equations'
  };
}

module.exports = { calculate, parseDate, sunTimes, tithiName, karanaName, YOGAS };
