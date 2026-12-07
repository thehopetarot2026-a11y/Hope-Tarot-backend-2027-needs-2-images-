/* =====================================================================
   numerology.js — pure numerology (isomorphic: Node require + browser global).
   Exports math helpers + a TOOLS map of shapers that each return the shared
   result contract: { headline, overview, metrics[], visual?, disclaimer? }.
   No UI, no I/O. Reused by the server API and the browser overlay.
   Source: classical Vedic/Chaldean numerology (Cheiro), Lo Shu magic square,
   Naisargika-Maitri planetary friendship, Feng-Shui Kua.
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HopeNumerology = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---- helpers ---- */
  function red(n, master) {
    n = Math.abs(parseInt(n, 10)) || 0;
    while (n > 9) { if (master && (n === 11 || n === 22 || n === 33)) break; n = String(n).split('').reduce(function (a, d) { return a + (+d); }, 0); }
    return n;
  }
  function digitsSum(s) { return String(s).replace(/\D/g, '').split('').reduce(function (a, d) { return a + (+d); }, 0); }
  function dayOf(dob) { return parseInt(String(dob).slice(8, 10), 10) || 0; }
  function monthOf(dob) { return parseInt(String(dob).slice(5, 7), 10) || 0; }
  function yearOf(dob) { return parseInt(String(dob).slice(0, 4), 10) || 0; }
  function moolank(dob) { return red(dayOf(dob)); }
  function bhagyank(dob) { return red(digitsSum(dob)); }
  function firstName(s) { return String(s || '').trim().split(/\s+/)[0] || 'friend'; }

  var PLANET = { 1: 'Sun', 2: 'Moon', 3: 'Jupiter', 4: 'Rahu', 5: 'Mercury', 6: 'Venus', 7: 'Ketu', 8: 'Saturn', 9: 'Mars' };
  var COLOR = { 1: ['Orange', '#d98324'], 2: ['Pearl White', '#f3ede6'], 3: ['Yellow', '#e3b53a'], 4: ['Smoky Grey', '#8a8078'], 5: ['Green', '#4f7a3a'], 6: ['Soft Pink', '#e6a4b4'], 7: ['Sea Green', '#5aa9a3'], 8: ['Deep Blue', '#2f3b6b'], 9: ['Red', '#b0342b'] };
  var UNLUCKY = { 1: ['Black', '#222'], 2: ['Dark Red', '#5b1a1a'], 3: ['Black', '#222'], 4: ['Bright Red', '#c0392b'], 5: ['Deep Brown', '#4a352b'], 6: ['Black', '#222'], 7: ['Dark Blue', '#1c2540'], 8: ['Yellow', '#e3b53a'], 9: ['Black', '#222'] };
  var DAY = { 1: 'Sunday', 2: 'Monday', 3: 'Thursday', 4: 'Sunday', 5: 'Wednesday', 6: 'Friday', 7: 'Monday', 8: 'Saturday', 9: 'Tuesday' };

  /* Friendly / neutral / enemy NUMBERS per number, derived from the classical
     Naisargika-Maitri planetary friendship table (self is always friendly) with
     Rahu (4) treated Saturn-like and Ketu (7) Mars-like. Each row partitions
     1..9 exactly once. (e.g. Mercury 5 -> friends 1,4,5,6 · enemies 2,7.) */
  var FRIEND = { 1: [1, 2, 3, 7, 9], 2: [1, 2, 5, 7], 3: [1, 2, 3, 7, 9], 4: [4, 5, 6, 8], 5: [1, 4, 5, 6], 6: [4, 5, 6, 8], 7: [1, 2, 3, 7], 8: [4, 5, 6, 8], 9: [1, 2, 3, 9] };
  var NEUTRAL = { 1: [5], 2: [3, 6, 8, 9], 3: [4, 8], 4: [3, 7], 5: [3, 8, 9], 6: [3, 7, 9], 7: [4, 6, 9], 8: [3], 9: [5, 6, 7] };
  var ENEMY = { 1: [4, 6, 8], 2: [4], 3: [5, 6], 4: [1, 2, 9], 5: [2, 7], 6: [1, 2], 7: [5, 8], 8: [1, 2, 7, 9], 9: [4, 8] };

  var TRAIT = { 1: 'leadership, drive and independence', 2: 'sensitivity, intuition and harmony', 3: 'creativity, optimism and expression', 4: 'discipline, structure and reliability', 5: 'adaptability, freedom and quick thinking', 6: 'warmth, responsibility and care', 7: 'depth, analysis and a spiritual streak', 8: 'ambition, resilience and mastery', 9: 'courage, compassion and energy' };
  /* fuller, engaging one-line personality per number (used in overviews) */
  var DESC = { 1: 'a natural leader — independent, ambitious and original, happiest carving your own path', 2: 'gentle, intuitive and diplomatic — you read people well and bring calm wherever you go', 3: 'expressive, optimistic and creative — ideas, words and art flow through you and lift every room', 4: 'grounded, disciplined and dependable — you build things that last through patience and honest work', 5: 'curious, versatile and freedom-loving — you thrive on change, travel and quick thinking', 6: 'warm, responsible and loving — home, family and beauty matter deeply and you care for others naturally', 7: 'thoughtful, analytical and spiritual — you seek the meaning beneath the surface and trust your inner world', 8: 'ambitious, resilient and shrewd — you understand power, money and the long view', 9: 'compassionate, courageous and idealistic — you feel deeply and are driven to help on a big scale' };
  /* pre-written Personal-Year paragraphs (1–9) */
  var PY_DESC = {
    1: 'A powerful year of fresh starts. Plant your seeds now — new jobs, moves, relationships and bold decisions are strongly favoured. Take initiative; whatever you begin this year sets the tone for the next nine.',
    2: 'A gentler year of patience, partnership and quiet growth. Progress comes through cooperation rather than force. Nurture your relationships, listen closely and let things ripen — small, steady steps win.',
    3: 'A bright, social and creative year. Self-expression, joy and communication flow easily. Share your ideas, widen your circle and let your talents show — just keep enough focus that your energy is not scattered.',
    4: 'A year of building foundations. Discipline, structure and honest effort pay off. It can feel slow, but you are laying stable ground — give real care to health, finances and the details.',
    5: 'A dynamic year of change, travel and freedom. Expect the unexpected and stay flexible. Wonderful for new experiences and breaking old routines — just avoid impulsive choices you cannot undo.',
    6: 'A year centred on home, love and responsibility. Family, relationships and beauty take the spotlight. A lovely year for commitment and healing bonds — balance how much you give with caring for yourself.',
    7: 'A reflective, inward year. Slow down, study and reconnect with yourself. Answers arrive through solitude, learning and intuition rather than hustle — trust the quiet and go deep.',
    8: 'A year of ambition, money and recognition. Effort meets reward as career, finances and authority come into focus. Act with integrity and think big — this is a harvest year, so reap it.',
    9: 'A year of completion and release. Endings clear space for what comes next. Let go of what no longer serves you, finish what is pending and give back — you are closing a nine-year chapter.'
  };
  var CHALD = { A: 1, I: 1, J: 1, Q: 1, Y: 1, B: 2, K: 2, R: 2, C: 3, G: 3, L: 3, S: 3, D: 4, M: 4, T: 4, E: 5, H: 5, N: 5, X: 5, U: 6, V: 6, W: 6, O: 7, Z: 7, F: 8, P: 8 };
  var VOWELS = 'AEIOU';

  function latinName(name) {
    return String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
  }
  function validate(tool, d) {
    d = d || {};
    if (['numerology', 'nameNumerology', 'love', 'flames'].indexOf(tool) !== -1) {
      var names = tool === 'love' || tool === 'flames' ? ['name', 'partner'] : ['name'];
      for (var j = 0; j < names.length; j++) {
        var key = names[j], value = latinName(d[key]);
        if (!/[a-z]/i.test(value) || !/^[a-z .'-]+$/i.test(value)) return { error: 'Enter ' + (key === 'partner' ? "your partner's" : 'your') + ' name using its English spelling for this letter-based calculation.', field: key };
      }
    }
    if (tool !== 'love' && tool !== 'flames') {
      var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.dob || '');
      var date = match && new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
      if (!match || +match[1] < 1900 || date.getUTCFullYear() !== +match[1] || date.getUTCMonth() !== +match[2] - 1 || date.getUTCDate() !== +match[3] || date > new Date()) return { error: 'Enter a valid date of birth that is not in the future.', field: 'dob' };
    }
    if (tool === 'personalYear' && d.year && (!/^\d{4}$/.test(d.year) || +d.year < 1900 || +d.year > 2200)) return { error: 'Enter a year between 1900 and 2200.', field: 'year' };
    if (tool === 'vehicle') {
      var digits = String(d.vehicle || '').replace(/\D/g, '').slice(-4);
      if (digits.length !== 4 || +digits === 0) return { error: 'Enter a registration number with four final digits, other than 0000.', field: 'vehicle' };
    }
    return null;
  }

  function nameNumber(name, mode, master) {
    var sum = 0;
    latinName(name).toUpperCase().replace(/[A-Z]/g, function (c) {
      var isV = VOWELS.indexOf(c) !== -1;
      if (mode === 'vowels' && !isV) return c;
      if (mode === 'consonants' && isV) return c;
      sum += CHALD[c] || 0; return c;
    });
    return red(sum, master);
  }

  /* Kua (Gua) number — Feng-Shui standard.
     year digit = reduce(last two digits of birth year); female/male + era rules;
     result 5 -> male 2, female 8. gender: 'male' (default) | 'female'. */
  function kua(dob, gender) {
    var yr = yearOf(dob);
    var d = red(String(yr).slice(-2));
    var female = /^f/i.test(String(gender || ''));
    var k;
    if (female) { k = red((yr >= 2000 ? 6 : 5) + d); }
    else { k = (yr >= 2000 ? 9 : 10) - d; k = k <= 0 ? k + 9 : red(k); }
    if (k === 5) k = female ? 8 : 2;
    return k;
  }

  /* Success number — combines self, destiny and name energy. Convention varies
     between numerologists; this uses reduce(Moolank + Bhagyank + Name number). */
  function successNumber(dob, name) { return red(moolank(dob) + bhagyank(dob) + nameNumber(name, 'all')); }

  function favLetters(num) { var want = FRIEND[num] || [num]; var out = []; for (var L in CHALD) { if (want.indexOf(CHALD[L]) !== -1) out.push(L); } return out.sort(); }

  /* ---- tool shapers: data -> result contract ---- */
  var TOOLS = {
    numerology: function (d) {
      var m = moolank(d.dob), b = bhagyank(d.dob);
      var name = nameNumber(d.name, 'all'), soul = nameNumber(d.name, 'vowels');
      var k = /^(male|female)$/i.test(d.gender || '') ? kua(d.dob, d.gender) : null, success = red(m + b + name);
      var items = [
        { label: 'Mulank', nums: [m] }, { label: 'Bhagyank', nums: [b] }, { label: 'Name Number', nums: [name] },
        { label: 'Calendar-Year Kua', nums: [k == null ? '-' : k] }, { label: 'Success Number', nums: [success] }, { label: 'Soul Urge Number', nums: [soul] },
        { label: 'Lucky Number', nums: FRIEND[m] }, { label: 'Enemy Number', nums: ENEMY[m] }
      ];
      return { headline: 'Mulank ' + m + ' · Bhagyank ' + b,
        overview: 'Mulank comes from your birth day; Bhagyank uses your full birth date. Name numbers use the Chaldean English-letter table. Kua is a calendar-year estimate; some traditions use a solar-year boundary. These associations follow traditional numerology.',
        metrics: [{ label: 'Ruling planet', value: PLANET[m] }, { label: 'Lucky colour', value: COLOR[m][0] }, { label: 'Lucky day', value: DAY[m] }, { label: 'Kua estimate', value: k == null ? 'Not calculated' : String(k) }],
        visual: { type: 'numgrid', data: { items: items } } };
    },
    destiny: function (d) { var b = bhagyank(d.dob);
      return { headline: 'Destiny Number ' + b, overview: 'Your full birth date reduces to ' + b + '. In numerology, this is called Bhagyank or the destiny number.',
        metrics: [{ label: 'Ruling planet', value: PLANET[b] }, { label: 'Lucky day', value: DAY[b] }, { label: 'Friendly numbers', value: FRIEND[b].join(', ') }], visual: { type: 'badges', data: [{ n: b, label: 'Destiny' }] } }; },
    personalYear: function (d) {
      var y = d.year ? parseInt(d.year, 10) : new Date().getFullYear();
      var py = red(red(dayOf(d.dob)) + red(monthOf(d.dob)) + red(digitsSum(String(y))));
      return { headline: y + ' · Personal Year ' + py, overview: 'Your birth day and month, combined with ' + y + ', reduce to Personal Year ' + py + ' in the nine-year numerology cycle.',
        metrics: [{ label: 'Year', value: String(y) }, { label: 'Personal Year', value: String(py) }, { label: 'Cycle position', value: py + ' of 9' }], visual: { type: 'wheel', data: { current: py } } };
    },
    loShu: function (d) {
      var digs = String(d.dob).replace(/\D/g, '').split('').filter(function (x) { return x !== '0'; });
      var count = {}; digs.forEach(function (x) { count[x] = (count[x] || 0) + 1; });
      var present = [], missing = []; for (var i = 1; i <= 9; i++) { (count[i] ? present : missing).push(i); }
      var repeated = present.filter(function (x) { return count[x] > 1; });
      return { headline: 'Your Lo Shu Grid', overview: 'This grid counts the digits in your birth date, excluding zero. See which numbers are present, repeated or missing.',
        metrics: [{ label: 'Present', value: present.join(', ') || 'none' }, { label: 'Repeated', value: repeated.join(', ') || 'none' }, { label: 'Missing', value: missing.join(', ') || 'none' }],
        visual: { type: 'loshu', data: { count: count } } };
    },
    nameNumerology: function (d) {
      var dst = nameNumber(d.name, 'all', true), soul = nameNumber(d.name, 'vowels', true), per = nameNumber(d.name, 'consonants', true), m = moolank(d.dob);
      var harmon = FRIEND[m].indexOf(red(dst)) !== -1;
      return { headline: 'Name Number ' + dst,
        overview: 'Your English name is calculated with the Chaldean letter table. Soul Urge uses vowels and Personality uses consonants; a dash means no matching letters.',
        metrics: [{ label: 'Name Number', value: String(dst) }, { label: 'Soul Urge', value: soul ? String(soul) : '—' }, { label: 'Personality', value: per ? String(per) : '—' }],
        visual: { type: 'badges', data: [{ n: dst, label: 'Name' }, { n: soul || '—', label: 'Soul' }, { n: per || '—', label: 'Personality' }] } };
    },
    favAlphabet: function (d) {
      var m = moolank(d.dob);
      return { headline: 'Your Favourable Letters', overview: 'These letters share values with the numbers traditionally associated with your Mulank ' + m + '.',
        metrics: [{ label: 'Friendly numbers', value: FRIEND[m].join(', ') }, { label: 'Best day', value: DAY[m] }, { label: 'Lucky colour', value: COLOR[m][0] }],
        visual: { type: 'letters', data: { letters: favLetters(m) } } };
    },
    luckyColor: function (d) { var m = moolank(d.dob), c = COLOR[m];
      return { headline: 'Lucky Colour: ' + c[0], overview: 'In the numerology table used here, Mulank ' + m + ' is associated with ' + c[0] + '.',
        metrics: [{ label: 'Ruling planet', value: PLANET[m] }, { label: 'Moolank', value: String(m) }], visual: { type: 'swatch', data: { name: c[0], hex: c[1] } } }; },
    unluckyColor: function (d) { var m = moolank(d.dob), c = UNLUCKY[m];
      return { headline: 'Go Easy On: ' + c[0], overview: 'This traditional table associates Mulank ' + m + ' less strongly with ' + c[0] + '. It does not mean the colour will cause harm.',
        metrics: [{ label: 'Lean on instead', value: COLOR[m][0] }, { label: 'Moolank', value: String(m) }], visual: { type: 'swatch', data: { name: c[0], hex: c[1] } } }; },
    luckyDates: function (d) { var m = moolank(d.dob), b = bhagyank(d.dob), set = {}; FRIEND[m].concat(FRIEND[b]).forEach(function (x) { set[x] = 1; });
      var dates = []; for (var i = 1; i <= 31; i++) { if (set[red(i)]) dates.push(i); }
      return { headline: 'Your Favourable Dates', overview: 'These day numbers reduce to values associated with your Mulank ' + m + ' or Bhagyank ' + b + '. This is a numerology convention, not a prediction of events.',
        metrics: [{ label: 'Best dates', value: dates.join(', ') }], visual: { type: 'calendar', data: { highlight: dates, tone: 'good' } } }; },
    unluckyDates: function (d) { var m = moolank(d.dob), b = bhagyank(d.dob), fr = {}; FRIEND[m].concat(FRIEND[b]).forEach(function (x) { fr[x] = 1; });
      var dates = []; for (var i = 1; i <= 31; i++) { if (!fr[red(i)]) dates.push(i); }
      return { headline: 'Dates to Take It Slow', overview: 'These day numbers fall outside the favourable values in this numerology table. They are not a reason to delay necessary decisions.',
        metrics: [{ label: 'Caution dates', value: dates.join(', ') }], visual: { type: 'calendar', data: { highlight: dates, tone: 'bad' } } }; },
    vehicle: function (d) {
      var digits = String(d.vehicle || '').replace(/\D/g, '').slice(-4);
      var n = red(digitsSum(digits)), m = moolank(d.dob);
      var friendly = FRIEND[m].indexOf(n) !== -1, neutral = !friendly && NEUTRAL[m].indexOf(n) !== -1;
      var v = friendly ? 'Great Match' : neutral ? 'Workable' : 'Avoid';
      return { headline: 'Vehicle Number ' + n + ' — ' + v, overview: 'The last four digits reduce to ' + n + '. This is a traditional numerology comparison with your Mulank ' + m + '; it does not assess driving safety.',
        metrics: [{ label: 'Last 4 digits', value: digits || '—' }, { label: 'Reduces to', value: String(n) }, { label: 'Your Mulank', value: m + ' · ' + PLANET[m] }],
        visual: { type: 'verdict', data: { verdict: v, tone: friendly ? 'good' : neutral ? 'mid' : 'bad' } } }; },
    rudraksha: function (d) { var n = red(dayOf(d.dob)) || 1;
      var MUKHI = { 1: ['1 Mukhi', 'Sun', 'clarity & leadership'], 2: ['2 Mukhi', 'Moon', 'calm & relationships'], 3: ['3 Mukhi', 'Mars', 'confidence'], 4: ['4 Mukhi', 'Mercury', 'communication & learning'], 5: ['5 Mukhi', 'Jupiter', 'health & wisdom'], 6: ['6 Mukhi', 'Venus', 'love & charisma'], 7: ['7 Mukhi', 'Saturn', 'prosperity'], 8: ['8 Mukhi', 'Ketu', 'removing obstacles'], 9: ['9 Mukhi', 'Durga', 'courage & protection'] };
      var mk = MUKHI[n];
      return { headline: mk[0] + ' Rudraksha', overview: 'A traditional suggestion based on your birth-day number. The table associates this bead with ' + mk[1] + '.',
        metrics: [{ label: 'Ruling', value: mk[1] }, { label: 'Start day', value: DAY[n] }], visual: { type: 'bead', data: { mukhi: n } }, disclaimer: 'Buy genuine, tested beads from a trusted source.' }; },
    flames: function (d) {
      var a = latinName(d.name).toLowerCase().replace(/[^a-z]/g, ''), b = latinName(d.partner).toLowerCase().replace(/[^a-z]/g, '');
      var A = a.split(''), B = b.split('');
      for (var i = 0; i < A.length; i++) { var j = B.indexOf(A[i]); if (j !== -1 && A[i]) { B[j] = ''; A[i] = ''; } }
      var count = (A.join('') + B.join('')).replace(/[^a-z]/g, '').length;
      if (!count) return { headline: 'All letters match', overview: 'The two names leave no letters after cancellation, so there is no FLAMES category.', metrics: [], disclaimer: 'Just for fun.' };
      var arr = ['Friends', 'Lovers', 'Affection', 'Marriage', 'Enemies', 'Siblings'], idx = 0;
      while (arr.length > 1) { idx = (idx + count - 1) % arr.length; arr.splice(idx, 1); }
      var DESC = { Friends: 'a warm, easy friendship', Lovers: 'a spark of romance', Affection: 'genuine fondness', Marriage: 'long-term potential', Enemies: 'friendly rivalry', Siblings: 'a protective bond' };
      return { headline: arr[0] + '!', overview: 'The FLAMES name match gives ' + arr[0].toLowerCase() + ' after cancelling shared letters. It does not measure your relationship.',
        metrics: [], visual: { type: 'flames', data: { word: arr[0] } }, disclaimer: 'A light-hearted name activity — not a real compatibility reading.' };
    },
    love: function (d) {
      var combo = (latinName(d.name) + latinName(d.partner)).toLowerCase().replace(/[^a-z]/g, '');
      var counts = 'loves'.split('').map(function (ch) { return (combo.match(new RegExp(ch, 'g')) || []).length; });
      // Use units digits at each step so each pass strictly shortens the list.
      var digits = counts.map(function (n) { return n % 10; });
      while (digits.length > 2) { var next = []; for (var i = 0; i < digits.length - 1; i++) next.push((digits[i] + digits[i + 1]) % 10); digits = next; }
      var pct = digits[0] * 10 + digits[1];
      if (!Number.isFinite(pct)) pct = 0;
      return { headline: pct + '% Love Score', overview: 'This name match counts the letters in LOVES and reduces the totals. The score is for entertainment and does not measure relationship compatibility.',
        metrics: [], visual: { type: 'meter', data: { pct: pct } }, disclaimer: 'Just for fun.' };
    }
  };

  return { validate: validate, red: red, moolank: moolank, bhagyank: bhagyank, nameNumber: nameNumber, kua: kua, successNumber: successNumber, TOOLS: TOOLS, PLANET: PLANET, COLOR: COLOR, FRIEND: FRIEND, NEUTRAL: NEUTRAL, ENEMY: ENEMY };
}));
