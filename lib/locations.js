'use strict';

/* Supported calculator locations. Each entry is latitude, longitude and an
   IANA timezone. IANA zones are used instead of fixed UTC offsets so a birth
   time follows the civil-time rules that applied on its date. */
const CITIES = {
  delhi: [28.61, 77.21, 'Asia/Kolkata'],
  'new delhi': [28.61, 77.21, 'Asia/Kolkata'],
  mumbai: [19.08, 72.88, 'Asia/Kolkata'], bombay: [19.08, 72.88, 'Asia/Kolkata'],
  bengaluru: [12.97, 77.59, 'Asia/Kolkata'], bangalore: [12.97, 77.59, 'Asia/Kolkata'],
  hyderabad: [17.39, 78.49, 'Asia/Kolkata'], chennai: [13.08, 80.27, 'Asia/Kolkata'],
  kolkata: [22.57, 88.36, 'Asia/Kolkata'], pune: [18.52, 73.86, 'Asia/Kolkata'],
  ahmedabad: [23.03, 72.58, 'Asia/Kolkata'], jaipur: [26.91, 75.79, 'Asia/Kolkata'],
  lucknow: [26.85, 80.95, 'Asia/Kolkata'], surat: [21.17, 72.83, 'Asia/Kolkata'],
  kanpur: [26.45, 80.33, 'Asia/Kolkata'], nagpur: [21.15, 79.09, 'Asia/Kolkata'],
  indore: [22.72, 75.86, 'Asia/Kolkata'], bhopal: [23.26, 77.41, 'Asia/Kolkata'],
  patna: [25.59, 85.14, 'Asia/Kolkata'], vadodara: [22.31, 73.18, 'Asia/Kolkata'],
  chandigarh: [30.73, 76.78, 'Asia/Kolkata'], guwahati: [26.14, 91.74, 'Asia/Kolkata'],
  amritsar: [31.63, 74.87, 'Asia/Kolkata'], ranchi: [23.34, 85.31, 'Asia/Kolkata'],
  varanasi: [25.32, 82.97, 'Asia/Kolkata'], agra: [27.18, 78.01, 'Asia/Kolkata'],
  noida: [28.54, 77.39, 'Asia/Kolkata'], gurugram: [28.46, 77.03, 'Asia/Kolkata'],
  coimbatore: [11.02, 76.96, 'Asia/Kolkata'], kochi: [9.93, 76.27, 'Asia/Kolkata'],
  thiruvananthapuram: [8.52, 76.94, 'Asia/Kolkata'], visakhapatnam: [17.69, 83.22, 'Asia/Kolkata'],
  prayagraj: [25.44, 81.85, 'Asia/Kolkata'], allahabad: [25.44, 81.85, 'Asia/Kolkata'],
  bhubaneswar: [20.30, 85.82, 'Asia/Kolkata'], raipur: [21.25, 81.63, 'Asia/Kolkata'],
  dehradun: [30.32, 78.03, 'Asia/Kolkata'], jammu: [32.73, 74.87, 'Asia/Kolkata'],
  srinagar: [34.08, 74.80, 'Asia/Kolkata'], rajkot: [22.30, 70.80, 'Asia/Kolkata'],
  nashik: [20.00, 73.79, 'Asia/Kolkata'], nasik: [20.00, 73.79, 'Asia/Kolkata'],
  madurai: [9.93, 78.12, 'Asia/Kolkata'], mysuru: [12.30, 76.64, 'Asia/Kolkata'], mysore: [12.30, 76.64, 'Asia/Kolkata'],
  meerut: [28.98, 77.71, 'Asia/Kolkata'], vijayawada: [16.51, 80.65, 'Asia/Kolkata'],
  jodhpur: [26.24, 73.02, 'Asia/Kolkata'], udaipur: [24.58, 73.71, 'Asia/Kolkata'],
  ludhiana: [30.90, 75.86, 'Asia/Kolkata'], faridabad: [28.41, 77.31, 'Asia/Kolkata'],
  ghaziabad: [28.67, 77.45, 'Asia/Kolkata'], gwalior: [26.22, 78.18, 'Asia/Kolkata'],
  jabalpur: [23.18, 79.99, 'Asia/Kolkata'], aurangabad: [19.88, 75.34, 'Asia/Kolkata'],
  jamshedpur: [22.80, 86.20, 'Asia/Kolkata'], tirupati: [13.63, 79.42, 'Asia/Kolkata'],
  mangaluru: [12.91, 74.86, 'Asia/Kolkata'], mangalore: [12.91, 74.86, 'Asia/Kolkata'],
  gurgaon: [28.46, 77.03, 'Asia/Kolkata'], panaji: [15.49, 73.83, 'Asia/Kolkata'],
  shimla: [31.10, 77.17, 'Asia/Kolkata'], jamnagar: [22.47, 70.06, 'Asia/Kolkata'],
  london: [51.51, -0.13, 'Europe/London'],
  'new york': [40.71, -74.01, 'America/New_York'],
  toronto: [43.65, -79.38, 'America/Toronto'],
  dubai: [25.20, 55.27, 'Asia/Dubai'],
  singapore: [1.35, 103.82, 'Asia/Singapore'],
  sydney: [-33.87, 151.21, 'Australia/Sydney'],
  'los angeles': [34.05, -118.24, 'America/Los_Angeles'],
  chicago: [41.88, -87.63, 'America/Chicago'],
  kathmandu: [27.72, 85.32, 'Asia/Kathmandu'],
  colombo: [6.93, 79.86, 'Asia/Colombo'],
  dhaka: [23.81, 90.41, 'Asia/Dhaka']
};

const FORMATTERS = new Map();

function formatter(zone) {
  if (!FORMATTERS.has(zone)) {
    FORMATTERS.set(zone, new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23'
    }));
  }
  return FORMATTERS.get(zone);
}

function partsInZone(value, zone) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid date.');
  const values = {};
  formatter(zone).formatToParts(date).forEach((part) => {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  });
  return {
    year: values.year, month: values.month, day: values.day,
    hour: values.hour, minute: values.minute, second: values.second
  };
}

function offsetMinutesAt(value, zone) {
  const date = value instanceof Date ? value : new Date(value);
  const rounded = new Date(Math.floor(date.getTime() / 1000) * 1000);
  const p = partsInZone(rounded, zone);
  const shownAsUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((shownAsUTC - rounded.getTime()) / 60000);
}

function sameLocalParts(actual, expected) {
  return actual.year === expected.year && actual.month === expected.month && actual.day === expected.day &&
    actual.hour === expected.hour && actual.minute === expected.minute;
}

/* Convert a wall-clock time in an IANA zone to a UTC instant. Around a repeated
   fall-back hour the earlier valid instant is selected deterministically. A
   skipped spring-forward time is rejected instead of silently shifting it. */
function localDateTimeToUTC(local, zone) {
  const target = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, 0);
  const probes = [target - 36 * 3600000, target, target + 36 * 3600000];
  const offsets = Array.from(new Set(probes.map((ms) => offsetMinutesAt(new Date(ms), zone))));
  const matches = offsets.map((offset) => ({
    date: new Date(target - offset * 60000),
    offsetMinutes: offset
  })).filter((candidate) => sameLocalParts(partsInZone(candidate.date, zone), local));

  if (!matches.length) {
    return { error: 'That local birth time does not exist because the clock changed. Please choose the recorded valid time.' };
  }
  matches.sort((a, b) => a.date.getTime() - b.date.getTime());
  return { date: matches[0].date, offsetMinutes: matches[0].offsetMinutes, ambiguous: matches.length > 1 };
}

function geocode(place, at) {
  if (!place) return null;
  const raw = String(place).trim();
  const reference = at instanceof Date ? at : new Date();

  // Coordinate-carrying value from the city autocomplete: "Name|lat|lon|IANAzone".
  // Lets any city in the world resolve without a fixed list — the frontend
  // supplies real coordinates + timezone from a geocoding lookup.
  if (raw.indexOf('|') !== -1) {
    const parts = raw.split('|');
    const lat = parts[1] && parts[1].trim() ? Number(parts[1]) : NaN;
    const lon = parts[2] && parts[2].trim() ? Number(parts[2]) : NaN;
    let zone = (parts[3] || '').trim();
    if (parts.length === 4 && zone && isFinite(lat) && isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      let tz;
      try { tz = offsetMinutesAt(reference, zone) / 60; }
      catch (e) { return null; }
      return { lat: lat, lon: lon, zone: zone || 'UTC', tz: tz };
    }
    return null;
  }

  // Fallback: built-in city-name lookup (keeps older links / typed names working).
  const key = raw.toLowerCase();
  let match = CITIES[key];
  if (!match && key.includes(',')) {
    const parts = key.split(',').map(part => part.trim());
    const candidate = CITIES[parts[0]];
    const countries = {
      'Asia/Kolkata': ['india', 'in'], 'Europe/London': ['uk', 'united kingdom', 'gb', 'england'],
      'America/New_York': ['usa', 'us', 'united states', 'united states of america'],
      'America/Los_Angeles': ['usa', 'us', 'united states', 'united states of america'],
      'America/Chicago': ['usa', 'us', 'united states', 'united states of america'],
      'America/Toronto': ['canada', 'ca'], 'Asia/Dubai': ['uae', 'united arab emirates', 'ae'],
      'Asia/Singapore': ['singapore', 'sg'], 'Australia/Sydney': ['australia', 'au'],
      'Asia/Kathmandu': ['nepal', 'np'], 'Asia/Colombo': ['sri lanka', 'lk'], 'Asia/Dhaka': ['bangladesh', 'bd']
    };
    // A qualifier must agree with the city. Never silently turn Delhi, USA into India.
    if (candidate && (countries[candidate[2]] || []).includes(parts[parts.length - 1])) match = candidate;
  }
  if (!match) return null;
  return {
    lat: match[0], lon: match[1], zone: match[2],
    tz: offsetMinutesAt(reference, match[2]) / 60
  };
}

function cityDate(value, zone) { return partsInZone(value, zone); }

module.exports = { CITIES, geocode, partsInZone, cityDate, offsetMinutesAt, localDateTimeToUTC };

