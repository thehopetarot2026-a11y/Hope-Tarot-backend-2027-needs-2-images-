'use strict';
/* =====================================================================
   calculators.js — validation + per-tool run(). Vedic tools use astro.js;
   numerology tools use numerology.js. Every tool returns the shared contract
   { headline, overview, metrics[], visual?, disclaimer?, meta? } or { error }.
   Keeps calculation separate from UI: this module never renders HTML.
   ===================================================================== */
const A = require('./astro');
const N = require('./numerology');
const { geocode, localDateTimeToUTC } = require('./locations');

/* ---- validation ---- */
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/, RE_TIME = /^\d{1,2}:\d{2}$/;
function cleanName(s) { return String(s || '').replace(/[^\p{L}\s.'-]/gu, '').trim().slice(0, 60); }
function validDate(s) {
  if (!RE_DATE.test(s || '')) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1900 || dt > new Date()) return null;
  return { y, m, d };
}
function parseWhen(dob, tob, zoneOrOffset) {
  const dd = validDate(dob); if (!dd) return { error: 'Please enter a valid date of birth.', field: 'dob' };
  let hh = 12, mm = 0, approx = true;
  if (tob) {
    if (!RE_TIME.test(tob)) return { error: 'Please enter a valid time of birth.', field: 'tob' };
    const p = tob.split(':').map(Number);
    if (p[0] < 0 || p[0] >= 24 || p[1] < 0 || p[1] >= 60) return { error: 'Please enter a valid time of birth.', field: 'tob' };
    hh = p[0]; mm = p[1]; approx = false;
  }

  let dateUTC, ambiguous = false;
  if (typeof zoneOrOffset === 'string') {
    const converted = localDateTimeToUTC({ year: dd.y, month: dd.m, day: dd.d, hour: hh, minute: mm }, zoneOrOffset);
    if (converted.error) return { error: converted.error, field: 'tob' };
    dateUTC = converted.date;
    ambiguous = converted.ambiguous;
  } else {
    const offset = Number(zoneOrOffset) || 0;
    dateUTC = new Date(Date.UTC(dd.y, dd.m - 1, dd.d, hh, mm) - offset * 3600000);
  }
  const utcHour = dateUTC.getUTCHours() + dateUTC.getUTCMinutes() / 60 + dateUTC.getUTCSeconds() / 3600;
  const jd = A.toJD(dateUTC.getUTCFullYear(), dateUTC.getUTCMonth() + 1, dateUTC.getUTCDate(), utcHour);
  return { jd, dateUTC, approx, ambiguous };
}

/* ---- Ashtakoota (Guna Milan) tables — standard classical assignments ----
   Nakshatra order 0..26 = Ashwini..Revati. */
// Yoni animal per nakshatra (14 yonis): 0 Horse,1 Elephant,2 Sheep,3 Serpent,
// 4 Dog,5 Cat,6 Rat,7 Cow,8 Buffalo,9 Tiger,10 Deer,11 Monkey,12 Mongoose,13 Lion.
const NAK_YONI = [0, 1, 2, 3, 3, 4, 5, 2, 5, 6, 6, 7, 8, 9, 8, 9, 10, 10, 4, 11, 12, 11, 13, 0, 13, 7, 1];
const YONI_SCORE = [
  [4, 2, 2, 3, 2, 2, 2, 1, 0, 1, 3, 3, 2, 1],
  [2, 4, 3, 3, 2, 2, 2, 2, 3, 1, 2, 3, 2, 0],
  [2, 3, 4, 2, 1, 2, 1, 3, 3, 1, 2, 0, 3, 1],
  [3, 3, 2, 4, 2, 1, 1, 1, 1, 2, 2, 2, 0, 2],
  [2, 2, 1, 2, 4, 2, 1, 2, 2, 1, 0, 2, 1, 1],
  [2, 2, 2, 1, 2, 4, 0, 2, 2, 1, 3, 3, 2, 1],
  [2, 2, 1, 1, 1, 0, 4, 2, 2, 2, 2, 2, 1, 2],
  [1, 2, 3, 1, 2, 2, 2, 4, 3, 0, 3, 2, 2, 1],
  [0, 3, 3, 1, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 1, 2, 1, 1, 4, 1, 1, 2, 1],
  [3, 2, 2, 2, 0, 3, 2, 3, 2, 1, 4, 2, 2, 1],
  [3, 3, 0, 2, 2, 3, 2, 2, 2, 1, 2, 4, 3, 2],
  [2, 2, 3, 0, 1, 2, 1, 2, 2, 2, 2, 3, 4, 2],
  [1, 0, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 2, 4]
];
const NAK_GANA = [0, 1, 2, 1, 0, 1, 0, 0, 2, 2, 1, 1, 0, 2, 0, 2, 0, 2, 2, 1, 1, 0, 2, 2, 1, 1, 0]; // 0 Dev,1 Manushya,2 Rakshasa
const NAK_NADI = [0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2]; // 0 Adi,1 Madhya,2 Antya
// Water=Brahmin(4), fire=Kshatriya(3), air=Vaishya(2), earth=Shudra(1).
const VARNA_RANK = [3, 1, 2, 4, 3, 1, 2, 4, 3, 1, 2, 4];
function varna(sign) { return VARNA_RANK[sign]; }
// Vashya: 0 Chatushpada, 1 Nara, 2 Jalachara, 3 Vanachara, 4 Keeta.
const SIGN_VASHYA = [0, 0, 1, 2, 3, 1, 1, 4, 8, 9, 1, 2]; // 8/9 are half-sign markers.
const VASHYA_SCORE = [
  [2, 1, 1, 0, 1],
  [1, 2, 1, 0, 1],
  [1, 1, 2, 1, 1],
  [0, 0, 1, 2, 0],
  [1, 1, 1, 0, 2]
];
function vashyaGroup(sign, degree) {
  if (sign === 8) return degree < 15 ? 1 : 0; // Sagittarius: Nara then Chatushpada.
  if (sign === 9) return degree < 15 ? 0 : 2; // Capricorn: Chatushpada then Jalachara.
  return SIGN_VASHYA[sign];
}
function vashya(brideSign, groomSign, brideDegree, groomDegree) {
  return VASHYA_SCORE[vashyaGroup(brideSign, brideDegree || 0)][vashyaGroup(groomSign, groomDegree || 0)];
}
// classical Naisargika planetary friendship for Graha Maitri (sign lords)
const P_FRIEND = { Sun: ['Moon', 'Mars', 'Jupiter'], Moon: ['Sun', 'Mercury'], Mars: ['Sun', 'Moon', 'Jupiter'], Mercury: ['Sun', 'Venus'], Jupiter: ['Sun', 'Moon', 'Mars'], Venus: ['Mercury', 'Saturn'], Saturn: ['Mercury', 'Venus'] };
const P_ENEMY = { Sun: ['Venus', 'Saturn'], Moon: [], Mars: ['Mercury'], Mercury: ['Moon'], Jupiter: ['Mercury', 'Venus'], Venus: ['Sun', 'Moon'], Saturn: ['Sun', 'Moon', 'Mars'] };
function rel(a, b) { return (P_FRIEND[a] || []).includes(b) ? 1 : (P_ENEMY[a] || []).includes(b) ? -1 : 0; }
function grahaMaitri(l1, l2) { // 5 pts max
  if (l1 === l2) return 5;
  const s = rel(l1, l2) + rel(l2, l1);
  if (s === 2) return 5;            // mutual friend
  if (s === 1) return 4;            // friend + neutral
  if (s === 0 && rel(l1, l2) === 0) return 3; // mutual neutral
  if (s === 0) return 1;            // friend + enemy
  if (s === -1) return 0.5;         // neutral + enemy
  return 0;                         // mutual enemy
}
function tara(n1, n2) { // count both ways, remainder mod 9; 3/5/7 (Vipat/Pratyak/Vadha) inauspicious
  const c1 = (((n2 - n1 + 27) % 27) + 1) % 9, c2 = (((n1 - n2 + 27) % 27) + 1) % 9;
  const ok = r => ([3, 5, 7].indexOf(r) !== -1 ? 0 : 1.5);
  return ok(c1) + ok(c2);
}
function yoniScore(n1, n2) {
  const y1 = NAK_YONI[n1], y2 = NAK_YONI[n2];
  return YONI_SCORE[y1][y2];
}
const GANA_SCORE = [[6, 5, 1], [6, 6, 0], [1, 0, 6]]; // Rows bride, columns groom.
function ganaScore(brideGana, groomGana) { return GANA_SCORE[brideGana][groomGana]; }
function ashtakoota(b, g) { // b = bride/first, g = groom/second; each {nak, moonSign}
  const varnaP = varna(g.moonSign) >= varna(b.moonSign) ? 1 : 0;
  const vashyaP = vashya(b.moonSign, g.moonSign, b.moonDeg, g.moonDeg);
  const taraP = tara(b.nak, g.nak);
  const yoniP = yoniScore(b.nak, g.nak);
  const maitriP = grahaMaitri(A.RASHI_LORD[g.moonSign], A.RASHI_LORD[b.moonSign]);
  const ganaP = ganaScore(NAK_GANA[b.nak], NAK_GANA[g.nak]);
  const dist = ((g.moonSign - b.moonSign) + 12) % 12 + 1;
  const bhakootP = [2, 12, 5, 9, 6, 8].indexOf(dist) !== -1 ? 0 : 7; // 2/12, 5/9, 6/8 axes = dosha
  const nadiP = NAK_NADI[b.nak] === NAK_NADI[g.nak] ? 0 : 8;
  const kootas = { Varna: varnaP, Vashya: vashyaP, Tara: taraP, Yoni: yoniP, 'Graha Maitri': maitriP, Gana: ganaP, Bhakoot: bhakootP, Nadi: nadiP };
  let total = 0; for (const k in kootas) total += kootas[k];
  return { total: Math.round(total * 10) / 10, kootas, nadiDosha: nadiP === 0, bhakootDosha: bhakootP === 0 };
}
/* Maximum points + a plain-language meaning for each of the eight kootas. */
const KOOTA_MAX = { Varna: 1, Vashya: 2, Tara: 3, Yoni: 4, 'Graha Maitri': 5, Gana: 6, Bhakoot: 7, Nadi: 8 };
const KOOTA_EXPLAIN = {
  Varna: 'Spiritual harmony and ego balance between the two.',
  Vashya: 'Mutual attraction, control and how naturally you influence each other.',
  Tara: 'Shared health, fortune and destiny (from the birth-star count).',
  Yoni: 'Physical and intimate compatibility.',
  'Graha Maitri': 'Mental connection and friendship, from your Moon-sign lords.',
  Gana: 'Temperament — how your natures and behaviour blend.',
  Bhakoot: 'Emotional bond, love and family welfare (Moon-sign axis).',
  Nadi: 'Health and progeny; the deepest energetic compatibility.'
};
/* Build strengths / areas-to-note lists from the koota scores. */
function ashtaInsights(kootas) {
  const strengths = [], awareness = [];
  const label = { Varna: 'Spiritual harmony', Vashya: 'Mutual attraction', Tara: 'Shared fortune', Yoni: 'Intimate compatibility', 'Graha Maitri': 'Mental connection', Gana: 'Temperament', Bhakoot: 'Emotional bond', Nadi: 'Health & progeny' };
  for (const k in kootas) {
    const p = kootas[k], m = KOOTA_MAX[k], ratio = p / m;
    if (ratio >= 0.75) strengths.push(label[k] + ' is strong.');
    else if (p === 0) awareness.push(label[k] + ' scores low — worth conscious effort or a closer chart reading.');
  }
  return { strengths: strengths.slice(0, 4), awareness: awareness.slice(0, 4) };
}

/* ---- Nakshatra baby-name starting syllables (standard 4-pada table) ---- */
const NAK_SYLL = [['Chu', 'Che', 'Cho', 'La'], ['Li', 'Lu', 'Le', 'Lo'], ['A', 'I', 'U', 'E'], ['O', 'Va', 'Vi', 'Vu'], ['Ve', 'Vo', 'Ka', 'Ki'], ['Ku', 'Gha', 'Ang', 'Chha'], ['Ke', 'Ko', 'Ha', 'Hi'], ['Hu', 'He', 'Ho', 'Da'], ['Di', 'Du', 'De', 'Do'], ['Ma', 'Mi', 'Mu', 'Me'], ['Mo', 'Ta', 'Ti', 'Tu'], ['Te', 'To', 'Pa', 'Pi'], ['Pu', 'Sha', 'Na', 'Tha'], ['Pe', 'Po', 'Ra', 'Ri'], ['Ru', 'Re', 'Ro', 'Ta'], ['Ti', 'Tu', 'Te', 'To'], ['Na', 'Ni', 'Nu', 'Ne'], ['No', 'Ya', 'Yi', 'Yu'], ['Ye', 'Yo', 'Bha', 'Bhi'], ['Bhu', 'Dha', 'Pha', 'Dha'], ['Bhe', 'Bho', 'Ja', 'Ji'], ['Ju', 'Je', 'Jo', 'Gha'], ['Ga', 'Gi', 'Gu', 'Ge'], ['Go', 'Sa', 'Si', 'Su'], ['Se', 'So', 'Da', 'Di'], ['Du', 'Tha', 'Jha', 'Da'], ['De', 'Do', 'Cha', 'Chi']];

/* ---- descriptive tables for engaging Vedic results ---- */
// [deity, symbol, one-line nature] per nakshatra (0=Ashwini..26=Revati)
const NAK_DETAIL = [
  ['Ashwini Kumaras', "Horse's head", 'quick, healing and pioneering'],
  ['Yama', 'Yoni', 'intense, disciplined and transformative'],
  ['Agni', 'Razor / flame', 'sharp, driven and purifying'],
  ['Brahma', 'Ox-cart', 'charming, creative and sensual'],
  ['Soma', "Deer's head", 'curious, gentle and searching'],
  ['Rudra', 'Teardrop', 'passionate, transformative and emotional'],
  ['Aditi', 'Quiver of arrows', 'optimistic, nurturing and ever-renewing'],
  ['Brihaspati', 'Cow’s udder / lotus', 'caring, wise and nourishing'],
  ['The Nagas', 'Coiled serpent', 'perceptive, hypnotic and shrewd'],
  ['The Pitris', 'Royal throne', 'regal, proud and rooted in heritage'],
  ['Bhaga', 'Front of a bed', 'playful, warm and pleasure-loving'],
  ['Aryaman', 'Back of a bed', 'generous, reliable and helpful'],
  ['Savitar', 'Open hand', 'skilful, clever and hands-on'],
  ['Vishvakarma', 'Bright jewel', 'creative, charismatic and stylish'],
  ['Vayu', 'Young shoot / coral', 'independent, adaptable and diplomatic'],
  ['Indra & Agni', 'Triumphal arch', 'goal-driven, determined and ambitious'],
  ['Mitra', 'Lotus', 'devoted, friendly and disciplined'],
  ['Indra', 'Umbrella / earring', 'protective, senior and courageous'],
  ['Nirriti', 'Bunch of roots', 'probing, radical and truth-seeking'],
  ['The Apas (waters)', 'Winnowing basket', 'invincible, persuasive and proud'],
  ['The Vishvadevas', 'Elephant tusk', 'principled, patient and victorious'],
  ['Vishnu', 'Ear / three footprints', 'learned, attentive and wise'],
  ['The Vasus', 'Drum', 'rhythmic, prosperous and energetic'],
  ['Varuna', 'Empty circle', 'healing, secretive and independent'],
  ['Aja Ekapada', 'Funeral cot (front)', 'idealistic, intense and visionary'],
  ['Ahir Budhnya', 'Funeral cot (back)', 'wise, calm and deeply spiritual'],
  ['Pushan', 'Fish / drum', 'kind, nurturing and spiritual']
];
// emotional nature per Moon sign (Rashi)
const RASHI_TRAIT = { Aries: 'bold, impulsive and quick to act on feeling', Taurus: 'steady, sensual and craving security', Gemini: 'restless, curious and mentally alive', Cancer: 'tender, nurturing and deeply intuitive', Leo: 'warm, proud and generous of heart', Virgo: 'careful, helpful and quietly analytical', Libra: 'harmonious, charming and partnership-minded', Scorpio: 'intense, private and emotionally powerful', Sagittarius: 'optimistic, free-spirited and philosophical', Capricorn: 'disciplined, patient and self-contained', Aquarius: 'independent, humane and unconventional', Pisces: 'compassionate, dreamy and highly sensitive' };

/* ---- Vedic tool shapers ---- */
const VEDIC = {
  kundli: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), asc = A.ascendant(w.jd, place.lat, place.lon);
    const nak = A.nakshatraOf(g.Moon);
    const vim = A.vimshottari(g.Moon, w.dateUTC), cur = A.currentDasha(vim);
    const ks = A.kaalSarp(g), mang = A.manglik(g.Mars, asc);
    return { headline: A.signOf(asc) + ' Lagna · ' + A.signOf(g.Moon) + ' Moon',
      overview: 'Ascendant ' + A.signOf(asc) + ', Moon in ' + A.signOf(g.Moon) + ' (' + nak.name + '). Currently in ' + cur.lord + ' Mahadasha.',
      metrics: [{ label: 'Sun sign (Western / tropical)', value: A.signOf(A.sunLongitude(w.jd)) }, { label: 'Sun sign (Vedic / sidereal)', value: A.signOf(g.Sun) }, { label: 'Nakshatra', value: nak.name + ' · Pada ' + nak.pada }, { label: 'Mahadasha', value: cur.lord + ' (to ' + cur.end.getFullYear() + ')' }, { label: 'Doshas', value: (ks ? 'Kaal Sarp ' : '') + (mang ? 'Manglik' : (!ks ? 'None flagged' : '')) }],
      visual: { type: 'chart', data: { lagna: A.signIndex(asc), planets: Object.keys(g).reduce((o, k) => (o[k] = A.signIndex(g[k]), o), {}) } },
      meta: { approx: w.approx } };
  },
  nakshatra: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), nak = A.nakshatraOf(g.Moon), det = NAK_DETAIL[nak.index] || ['—', '—', 'unique'];
    return { headline: nak.name + ' · Pada ' + nak.pada,
      overview: 'The Moon was in ' + nak.name + ', Pada ' + nak.pada + ', at the birth time used for this calculation.',
      metrics: [{ label: 'Ruling planet', value: nak.lord }, { label: 'Deity', value: det[0] }, { label: 'Symbol', value: det[1] }, { label: 'Pada', value: String(nak.pada) }], meta: { approx: w.approx } };
  },
  moonSign: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), ms = A.signOf(g.Moon), nak = A.nakshatraOf(g.Moon);
    return { headline: ms + ' Moon', overview: 'Your Vedic Moon sign is ' + ms + ', with the Moon in ' + nak.name + ' Nakshatra at birth.',
      metrics: [{ label: 'Rashi', value: ms }, { label: 'Nakshatra', value: nak.name }, { label: 'Sign lord', value: A.RASHI_LORD[A.signIndex(g.Moon)] }],
      disclaimer: w.approx ? 'No birth time given — result uses a noon chart and may shift near a sign boundary.' : null, meta: { approx: w.approx } };
  },
  lagnaNavamsa: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const asc = A.ascendant(w.jd, place.lat, place.lon);
    const navSign = Math.floor(A.norm360(asc) / (30 / 9)) % 12;
    return { headline: A.signOf(asc) + ' Lagna · ' + A.RASHIS[navSign] + ' Navamsa', overview: 'Your Ascendant signs in the birth chart (D1) and Navamsa (D9), calculated from the recorded birth time and place.',
      metrics: [{ label: 'Lagna (D1)', value: A.signOf(asc) }, { label: 'Navamsa Lagna (D9)', value: A.RASHIS[navSign] }], meta: { approx: w.approx } };
  },
  predictive: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), ms = A.signOf(g.Moon);
    const TR = { Aries: 'bold, driven, pioneering', Taurus: 'steady, grounded, loyal', Gemini: 'curious, witty, adaptable', Cancer: 'caring, intuitive, protective', Leo: 'confident, warm, expressive', Virgo: 'precise, helpful, analytical', Libra: 'balanced, charming, fair', Scorpio: 'intense, deep, determined', Sagittarius: 'optimistic, free, philosophical', Capricorn: 'disciplined, ambitious, patient', Aquarius: 'original, humane, independent', Pisces: 'compassionate, imaginative, gentle' };
    return { headline: 'Your Personality Snapshot', overview: 'In Vedic astrology, a ' + ms + ' Moon is associated with these traits. This is a general Moon-sign interpretation.',
      metrics: [{ label: 'Moon sign', value: ms }, { label: 'Core traits', value: TR[ms] }], meta: { approx: w.approx } };
  },
  babyName: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), nak = A.nakshatraOf(g.Moon), syll = NAK_SYLL[nak.index];
    return { headline: 'Start with: ' + syll.join(', '), overview: "Your baby's Nakshatra is " + nak.name + '. Traditionally, names beginning with these syllables are auspicious.',
      metrics: [{ label: 'Nakshatra', value: nak.name }, { label: 'Pada', value: String(nak.pada) }, { label: 'Best syllable', value: syll[nak.pada - 1] }],
      visual: { type: 'letters', data: { letters: syll } }, meta: { approx: w.approx } };
  },
  rahuKetu: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), ks = A.kaalSarp(g);
    return { headline: 'Rahu ' + A.signOf(g.Rahu) + ' · Ketu ' + A.signOf(g.Ketu), overview: 'Rahu and Ketu occupy opposite signs in the birth chart. ' + (ks ? 'The seven classical planets fall on one side of their axis in the Kaal Sarp check used here.' : 'The seven classical planets lie on both sides of their axis, so the Kaal Sarp check used here is not flagged.'),
      metrics: [{ label: 'Rahu', value: A.signOf(g.Rahu) }, { label: 'Ketu', value: A.signOf(g.Ketu) }],
      visual: { type: 'verdict', data: { verdict: ks ? 'Kaal Sarp: Present' : 'Kaal Sarp: Absent', tone: ks ? 'mid' : 'good' } }, meta: { approx: w.approx } };
  },
  sadeSati: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd); const now = new Date();
    const jdNow = A.toJD(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate(), now.getUTCHours());
    const ss = A.sadeSati(g.Moon, jdNow);
    const win = A.sadeSatiWindow(g.Moon, now);
    const fmtMY = (d) => d ? d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
    const PH = { Rising: 'the first (Rising) phase — Saturn in the 12th from your Moon, when old patterns, expenses and hidden matters surface', Peak: 'the second (Peak) phase — Saturn over your natal Moon, the most demanding but most maturing stretch', Setting: 'the third (Setting) phase — Saturn in the 2nd from your Moon, when the pressure eases and the lessons pay off' };
    const dateLine = win ? (ss.active
      ? ' This passage runs approximately ' + fmtMY(win.start) + ' to ' + fmtMY(win.end) + '.'
      : ' Your next Sade Sati is approximately ' + fmtMY(win.start) + ' to ' + fmtMY(win.end) + '.') : '';
    const dateMetrics = win ? (ss.active
      ? [{ label: 'Started', value: fmtMY(win.start) }, { label: 'Ends (approx.)', value: fmtMY(win.end) }]
      : [{ label: 'Next Sade Sati', value: fmtMY(win.start) + ' – ' + fmtMY(win.end) }]) : [];
    return { headline: ss.active ? 'In Sade Sati · ' + ss.phase + ' phase' : 'Not in Sade Sati', overview: 'Saturn is currently in ' + ss.saturnSign + ', relative to your ' + ss.moonSign + ' birth Moon. ' + (ss.active ? 'This corresponds to the ' + ss.phase.toLowerCase() + ' phase of Sade Sati.' : 'This position falls outside the Sade Sati signs.'),
      metrics: [{ label: 'Moon sign', value: ss.moonSign }, { label: 'Saturn now', value: ss.saturnSign }].concat(dateMetrics),
      visual: { type: 'verdict', data: { verdict: ss.active ? ss.phase : 'Clear', tone: ss.active ? 'mid' : 'good' } }, meta: { approx: w.approx, approximateDates: true } };
  },
  lalKitab: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), asc = A.ascendant(w.jd, place.lat, place.lon);
    const houseOf = lon => ((A.signIndex(lon) - A.signIndex(asc)) + 12) % 12 + 1;
    const debts = [];
    if (houseOf(g.Sun) === 9 || houseOf(g.Sun) === 12) debts.push('Pitru Rin (ancestral)');
    if (houseOf(g.Moon) === 6 || houseOf(g.Moon) === 12) debts.push('Matri Rin (maternal)');
    if (houseOf(g.Venus) === 6 || houseOf(g.Venus) === 7) debts.push('Stri Rin');
    return { headline: debts.length ? 'Lal Kitab: ' + debts.length + ' pattern(s) found' : 'No checked Lal Kitab pattern found',
      overview: 'A limited check of Sun, Moon and Venus house placements. These traditional rules do not amount to a full Lal Kitab reading.',
      metrics: [{ label: 'Lagna', value: A.signOf(asc) }, { label: 'Checked patterns', value: debts.join(', ') || 'None' }], meta: { approx: w.approx } };
  },
  memorablePeriod: function (I, place) {
    const w = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w.error) return w;
    const g = A.grahas(w.jd), vim = A.vimshottari(g.Moon, w.dateUTC), cur = A.currentDasha(vim);
    const idx = vim.indexOf(cur), next = vim[idx + 1];
    const subs = A.antardashas(cur), ca = A.currentAntardasha(subs, new Date());
    const fmtMY = (d) => d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const subNext = subs[subs.indexOf(ca) + 1];
    return { headline: cur.lord + ' Mahadasha · ' + ca.lord + ' Antardasha',
      overview: 'You are in your ' + cur.lord + ' Mahadasha (to ' + cur.end.getFullYear() + ')' + (next ? ', then ' + next.lord + ' begins.' : '.') + ' Within it you are running the ' + cur.lord + '–' + ca.lord + ' sub-period (Antardasha), to about ' + fmtMY(ca.end) + (subNext ? ', followed by ' + cur.lord + '–' + subNext.lord + '.' : '.'),
      metrics: [
        { label: 'Mahadasha', value: cur.lord + ' · ' + cur.start.getFullYear() + '–' + cur.end.getFullYear() },
        { label: 'Antardasha now', value: cur.lord + '–' + ca.lord + ' · to ' + fmtMY(ca.end) },
        { label: 'Next Antardasha', value: subNext ? cur.lord + '–' + subNext.lord : (next ? next.lord + ' Mahadasha' : '—') }
      ],
      visual: { type: 'timeline', data: { periods: vim.map(p => ({ lord: p.lord, from: p.start.getFullYear(), to: p.end.getFullYear(), current: p === cur })), subperiods: subs.map(sp => ({ lord: cur.lord + '–' + sp.lord, from: sp.start.getFullYear(), to: sp.end.getFullYear(), current: sp === ca })) } }, meta: { approx: w.approx } };
  },
  matchMaking: function (I, place) {
    const w1 = parseWhen(I.dob, I.tob, place.zone || place.tz); if (w1.error) return w1;
    const p2 = geocode(I.partner_place);
    if (!p2) return { error: "Please select your partner's city from the supported list.", field: 'partner_place' };
    const w2 = parseWhen(I.partner_dob, I.partner_tob, p2.zone || p2.tz);
    if (w2.error) return { error: w2.error, field: w2.field === 'tob' ? 'partner_tob' : 'partner_dob' };
    const g1 = A.grahas(w1.jd), g2 = A.grahas(w2.jd);
    const first = { nak: A.nakshatraOf(g1.Moon).index, moonSign: A.signIndex(g1.Moon), moonDeg: A.norm360(g1.Moon) % 30 };
    const partner = { nak: A.nakshatraOf(g2.Moon).index, moonSign: A.signIndex(g2.Moon), moonDeg: A.norm360(g2.Moon) % 30 };
    const b = first, gg = partner; // Keep result labels tied to the submitted order.
    const firstRole = I.first_role === 'groom' ? 'groom' : 'bride';
    const bride = firstRole === 'bride' ? first : partner;
    const groom = firstRole === 'groom' ? first : partner;
    const res = ashtakoota(bride, groom);
    const verdict = res.total >= 31 ? 'Excellent' : res.total >= 21 ? 'Very Good' : res.total >= 17 ? 'Average' : 'Low';
    const ins = ashtaInsights(res.kootas);

    // Manglik (Mangal Dosha) — assessed SEPARATELY, never added to the 36-point score.
    // Only reliable with exact birth time + a located birthplace (needs the Ascendant).
    let manglik = null;
    const haveExact1 = !w1.approx && place && place.lat != null;
    const haveExact2 = !w2.approx && p2 && p2.lat != null;
    if (haveExact1 && haveExact2) {
      const asc1 = A.ascendant(w1.jd, place.lat, place.lon);
      const asc2 = A.ascendant(w2.jd, p2.lat, p2.lon);
      const m1 = A.manglik(g1.Mars, asc1), m2 = A.manglik(g2.Mars, asc2);
      manglik = { you: m1, partner: m2,
        note: (m1 === m2)
          ? (m1 ? 'Both partners are Manglik — traditionally this cancels much of the concern.' : 'Neither partner is Manglik.')
          : 'One partner is Manglik and the other is not — traditionally reviewed with a full chart; remedies exist.' };
    }

    const kootasMax = KOOTA_MAX;
    const kootaExplain = KOOTA_EXPLAIN;
    return { headline: res.total + ' / 36 - ' + verdict,
      overview: (res.total >= 17 ? 'The score is in the traditional average-or-higher band. ' : 'The score is in the traditional low band. ') + (res.nadiDosha ? 'Nadi dosha is present. ' : '') + (res.bhakootDosha ? 'Bhakoot dosha is present.' : ''),
      disclaimer: 'Guna Milan is a traditional astrology method and one input among many. It cannot guarantee relationship outcomes and should not decide a marriage on its own.',
      metrics: [{ label: 'Total', value: res.total + ' / 36' }, { label: 'Level', value: verdict }, { label: 'Your Moon', value: A.RASHIS[b.moonSign] + ' · ' + A.nakshatraOf(g1.Moon).name }, { label: "Partner's Moon", value: A.RASHIS[gg.moonSign] + ' · ' + A.nakshatraOf(g2.Moon).name }],
      visual: { type: 'gunamilan', data: {
        score: res.total, max: 36, level: verdict,
        kootas: res.kootas, kootasMax: kootasMax, explain: kootaExplain,
        nadiDosha: res.nadiDosha, bhakootDosha: res.bhakootDosha,
        strengths: ins.strengths, awareness: ins.awareness,
        manglik: manglik,
        roles: { you: firstRole, partner: firstRole === 'bride' ? 'groom' : 'bride' },
        you: { moonSign: A.RASHIS[b.moonSign], nakshatra: A.nakshatraOf(g1.Moon).name },
        partner: { moonSign: A.RASHIS[gg.moonSign], nakshatra: A.nakshatraOf(g2.Moon).name }
      } },
      meta: { approx: w1.approx || w2.approx, ambiguousTime: w1.ambiguous || w2.ambiguous, firstRole: firstRole } };
  }
};

const NEED_PLACE = ['kundli', 'nakshatra', 'moonSign', 'lagnaNavamsa', 'predictive', 'babyName', 'rahuKetu', 'sadeSati', 'lalKitab', 'memorablePeriod', 'matchMaking'];

/* ---- public: run a tool ---- */
function run(tool, inputsRaw) {
  const I = Object.assign({}, inputsRaw);
  I.name = cleanName(I.name);
  I.partner = cleanName(I.partner);
  // numerology (client also does this, but server supports it)
  if (N.TOOLS[tool]) {
    const invalid = N.validate(tool, I);
    if (invalid) return Object.assign({ ok: false }, invalid);
    if (!validDate(I.dob) && tool !== 'flames' && tool !== 'love') return { ok: false, error: 'Please enter a valid date of birth.', field: 'dob' };
    if ((tool === 'flames' || tool === 'love') && !I.partner) return { ok: false, error: "Please enter the other person's name.", field: 'partner' };
    if (tool === 'vehicle' && !/\d/.test(I.vehicle || '')) return { ok: false, error: 'Please enter your vehicle number.', field: 'vehicle' };
    try { return { ok: true, tool, result: N.TOOLS[tool](I) }; }
    catch (e) { return { ok: false, error: 'Could not compute — please check your inputs.' }; }
  }
  // vedic
  if (VEDIC[tool]) {
    if (['kundli', 'lagnaNavamsa', 'lalKitab'].includes(tool) && !I.tob) {
      return { ok: false, error: 'Enter the recorded birth time to calculate the Ascendant and houses. If it is unknown, use the Moon Sign calculator for an estimate.', field: 'tob' };
    }
    if (tool === 'matchMaking' && !['bride', 'groom'].includes(I.first_role)) {
      return { ok: false, error: 'Choose your traditional scoring role.', field: 'first_role' };
    }
    let place = geocode(I.place);
    if (NEED_PLACE.indexOf(tool) !== -1 && !place) {
      return { ok: false, error: 'Please select a supported city of birth.', field: 'place' };
    }
    try {
      const res = VEDIC[tool](I, place);
      if (res.error) return { ok: false, error: res.error, field: res.field };
      res.meta = Object.assign({ zodiac: 'Lahiri sidereal' }, res.meta);
      if (res.meta.approx) res.meta.note = 'Birth time was not provided for one or more people. The estimate uses 12:00 noon; Moon sign, Nakshatra and time periods may change with the recorded time.';
      if (res.meta.approximateDates) res.meta.dateNote = 'Transit dates are approximate and combine brief retrograde exits into one period.';
      if (res.meta.ambiguousTime) res.meta.timeNote = 'This birth time occurred twice when clocks changed. The earlier occurrence was used.';
      return { ok: true, tool, result: res };
    } catch (e) { return { ok: false, error: 'Could not compute the chart — please check your birth details.' }; }
  }
  return { ok: false, error: 'Unknown calculator.' };
}

module.exports = { run, geocode,
  /* shared with report-facts.js (paid-report chart dossier) */
  _internal: { parseWhen, NAK_DETAIL, RASHI_TRAIT },
  /* exposed for unit tests - the eight Guna Milan koota calculations */
  _koota: { varna, vashya, vashyaGroup, tara, yoniScore, grahaMaitri, ganaScore, ashtakoota, KOOTA_MAX, NAK_GANA, NAK_NADI, NAK_YONI, VARNA_RANK, VASHYA_SCORE, YONI_SCORE, GANA_SCORE } };
