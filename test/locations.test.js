'use strict';

const assert = require('node:assert/strict');
const { geocode, offsetMinutesAt, localDateTimeToUTC } = require('../lib/locations');

assert.equal(geocode('London').zone, 'Europe/London');
assert.equal(geocode('New York, USA').zone, 'America/New_York');
assert.equal(geocode('Unsupported City'), null);

assert.equal(offsetMinutesAt(new Date('2026-01-15T12:00:00Z'), 'Europe/London'), 0);
assert.equal(offsetMinutesAt(new Date('2026-07-15T12:00:00Z'), 'Europe/London'), 60);
assert.equal(offsetMinutesAt(new Date('2026-01-15T12:00:00Z'), 'America/New_York'), -300);
assert.equal(offsetMinutesAt(new Date('2026-07-15T12:00:00Z'), 'America/New_York'), -240);

const summerLondon = localDateTimeToUTC({ year: 2026, month: 7, day: 15, hour: 12, minute: 0 }, 'Europe/London');
assert.equal(summerLondon.error, undefined);
assert.equal(summerLondon.date.toISOString(), '2026-07-15T11:00:00.000Z');

const skippedLondon = localDateTimeToUTC({ year: 2026, month: 3, day: 29, hour: 1, minute: 30 }, 'Europe/London');
assert.match(skippedLondon.error, /does not exist/);

const repeatedLondon = localDateTimeToUTC({ year: 2026, month: 10, day: 25, hour: 1, minute: 30 }, 'Europe/London');
assert.equal(repeatedLondon.error, undefined);
assert.equal(repeatedLondon.ambiguous, true);
assert.equal(repeatedLondon.date.toISOString(), '2026-10-25T00:30:00.000Z');

console.log('Validated supported-city lookup and IANA timezone conversion.');

