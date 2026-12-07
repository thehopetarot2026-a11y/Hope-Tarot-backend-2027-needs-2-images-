'use strict';

const assert = require('node:assert/strict');
const { run } = require('../lib/calculators');
const { calculate: calculatePanchang, parseDate: parsePanchangDate } = require('../lib/panchang');
const { sanitizeInputs, validDob, validPhone, validateCalculatorInputs } = require('../lib/calculator-inputs');

const birth = { dob: '1990-01-01', tob: '12:00', place: 'Delhi' };
const partner = { partner: 'Ravi', partner_dob: '1992-02-02', partner_tob: '14:00', partner_place: 'Mumbai', first_role: 'bride' };

const cases = {
  flames: { name: 'Asha', partner: 'Ravi' },
  love: { name: 'Asha', partner: 'Ravi' },
  numerology: { name: 'Asha Jain', dob: birth.dob },
  destiny: { dob: birth.dob },
  personalYear: { dob: birth.dob, year: '2026' },
  loShu: { dob: birth.dob },
  nameNumerology: { name: 'Asha Jain', dob: birth.dob },
  favAlphabet: { dob: birth.dob },
  luckyColor: { dob: birth.dob },
  unluckyColor: { dob: birth.dob },
  luckyDates: { dob: birth.dob },
  unluckyDates: { dob: birth.dob },
  vehicle: { dob: birth.dob, vehicle: '3245' },
  rudraksha: { dob: birth.dob },
  kundli: birth,
  nakshatra: birth,
  moonSign: birth,
  lagnaNavamsa: birth,
  predictive: birth,
  babyName: birth,
  rahuKetu: birth,
  sadeSati: birth,
  lalKitab: birth,
  memorablePeriod: birth,
  matchMaking: Object.assign({}, birth, partner)
};

for (const [tool, inputs] of Object.entries(cases)) {
  const output = run(tool, inputs);
  assert.equal(output.ok, true, `${tool}: ${output.error || 'calculation failed'}`);
  assert.equal(output.tool, tool, `${tool}: wrong result identifier`);
  assert.equal(typeof output.result.headline, 'string', `${tool}: missing headline`);
  assert.ok(output.result.headline.trim(), `${tool}: empty headline`);
  assert.equal(typeof output.result.overview, 'string', `${tool}: missing overview`);
  assert.ok(Array.isArray(output.result.metrics), `${tool}: metrics must be an array`);
}

assert.match(run('moonSign', birth).result.headline, /Aquarius Moon/);
assert.match(run('nakshatra', birth).result.headline, /Dhanishta/);
assert.match(run('kundli', birth).result.headline, /Pisces Lagna/);
assert.match(run('memorablePeriod', birth).result.headline, /Saturn Mahadasha/);
assert.match(run('matchMaking', Object.assign({}, birth, partner)).result.headline, /17\.5 \/ 36/);

const forwardMatch = run('matchMaking', Object.assign({ name: 'Asha' }, birth, partner));
const reversedMatch = run('matchMaking', {
  name: partner.partner, dob: partner.partner_dob, tob: partner.partner_tob, place: partner.partner_place,
  partner: 'Asha', partner_dob: birth.dob, partner_tob: birth.tob, partner_place: birth.place,
  first_role: 'groom'
});
assert.equal(forwardMatch.result.visual.data.score, reversedMatch.result.visual.data.score);
assert.deepEqual(forwardMatch.result.visual.data.kootas, reversedMatch.result.visual.data.kootas);
assert.equal(run('matchMaking', Object.assign({}, birth, partner, { partner_place: 'Unsupported City' })).field, 'partner_place');
assert.equal(run('moonSign', Object.assign({}, birth, { place: 'Unsupported City' })).field, 'place');

const shared = { name: 'Asha Jain', dob: birth.dob, phone: '+91 98765 43210' };
assert.equal(validateCalculatorInputs('kundli', shared).ok, true);
assert.equal(validateCalculatorInputs('kundli', { dob: birth.dob, phone: shared.phone }).field, 'name');
assert.equal(validateCalculatorInputs('kundli', { name: shared.name, phone: shared.phone }).field, 'dob');
assert.equal(validateCalculatorInputs('kundli', { name: shared.name, dob: birth.dob }).field, 'phone');
assert.equal(validateCalculatorInputs('babyName', { phone: shared.phone }).ok, true);
assert.equal(validateCalculatorInputs('babyName', {}).field, 'phone');
const validMatchInput = Object.assign({}, shared, partner, { place: birth.place });
assert.equal(validateCalculatorInputs('matchMaking', validMatchInput).ok, true);
assert.equal(validateCalculatorInputs('matchMaking', Object.assign({}, validMatchInput, { partner: '' })).field, 'partner');
assert.equal(validateCalculatorInputs('matchMaking', Object.assign({}, validMatchInput, { partner_dob: '' })).field, 'partner_dob');
assert.equal(validateCalculatorInputs('matchMaking', Object.assign({}, validMatchInput, { first_role: '' })).field, 'first_role');
assert.equal(validDob('2024-02-29'), true);
assert.equal(validDob('2023-02-29'), false);
assert.equal(validPhone('+91 98765 43210'), true);
assert.equal(validPhone('1234'), false);
assert.deepEqual(sanitizeInputs({ name: '  Asha   Jain  ', partner: '  Ravi  Kumar ', phone: ' +91  98765 43210 ', nested: {} }), {
  name: 'Asha Jain', partner: 'Ravi Kumar', phone: '+91 98765 43210'
});

const panchang = calculatePanchang('New Delhi', '2026-08-26', new Date('2026-08-26T06:30:00Z'));
assert.equal(panchang.ok, true);
assert.equal(panchang.date, '2026-08-26');
assert.equal(panchang.weekday, 'Wednesday');
assert.match(panchang.sunrise, /^\d{2}:\d{2}$/);
assert.match(panchang.sunset, /^\d{2}:\d{2}$/);
assert.ok(panchang.tithi && panchang.nakshatra && panchang.yoga && panchang.karana);
assert.equal(parsePanchangDate('2026-02-29'), null);
assert.equal(calculatePanchang('Unsupported City', null, new Date()).ok, false);
assert.equal(calculatePanchang('London', '2026-07-01', new Date('2026-07-01T12:00:00Z')).timezoneOffset, 1);

console.log(`Validated ${Object.keys(cases).length} calculator result contracts and the daily Panchang contract.`);
