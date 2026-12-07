'use strict';
/* Unit tests for the eight Guna Milan (Ashtakoota) koota calculations.
   Nakshatra index 0..26 = Ashwini..Revati. Moon sign 0..11 = Aries..Pisces.
   Reference rules: classical Ashtakoota (max 36 = 1+2+3+4+5+6+7+8).
   Run: node test/ashtakoota.test.js
*/
const assert = require('assert');
const { _koota } = require('../lib/calculators');
const { varna, vashya, tara, yoniScore, grahaMaitri, ganaScore, ashtakoota, KOOTA_MAX } = _koota;

let passed = 0, failed = 0;
function t(name, fn) { try { fn(); passed++; } catch (e) { failed++; console.error('FAIL:', name, '\n  ', e.message); } }
function eq(a, b, msg) { assert.strictEqual(a, b, (msg || '') + ' expected ' + b + ', got ' + a); }

/* ---- Varna (max 1): groom's varna >= bride's = 1, else 0. water>fire>air>earth ---- */
t('Varna: equal varna scores 1', function () {
  // sign%4: Aries(0)=Kshatriya(2). Both Aries -> equal -> 1
  eq(varna(0) >= varna(0) ? 1 : 0, 1);
});
t('Varna: Brahmin groom, Vaishya bride -> 1', function () {
  // Cancer(3)=Brahmin(4) groom vs Gemini(2)=Vaishya(2) bride.
  eq(varna(3) >= varna(2) ? 1 : 0, 1);
});
t('Varna: Shudra groom, Brahmin bride -> 0', function () {
  eq(varna(1) >= varna(3) ? 1 : 0, 0);
});

/* ---- Vashya (max 2): full bride-row/groom-column table ---- */
t('Vashya: same moon sign -> 2', function () { eq(vashya(0, 0), 2); });
t('Vashya: quadruped bride with wild groom -> 0', function () { eq(vashya(0, 4), 0); });
t('Vashya: Sagittarius changes group across 15 degrees', function () {
  eq(_koota.vashyaGroup(8, 14.99), 1);
  eq(_koota.vashyaGroup(8, 15), 0);
});

/* ---- Tara (max 3): 3/5/7 remainders inauspicious both ways ---- */
t('Tara: same nakshatra -> 3 (both counts = 1, auspicious)', function () {
  eq(tara(0, 0), 3);
});
t('Tara: never exceeds 3', function () {
  for (let a = 0; a < 27; a++) for (let b = 0; b < 27; b++) assert.ok(tara(a, b) <= 3, 'tara<=3');
});

/* ---- Yoni (max 4): documented 14-by-14 table ---- */
t('Yoni: same nakshatra -> 4', function () { eq(yoniScore(0, 0), 4); });
t('Yoni: Ashwini(Horse) vs Shatabhisha(Horse) -> 4 (same yoni)', function () {
  // NAK_YONI[0]=0 (Horse), NAK_YONI[23]=0 (Horse)
  eq(yoniScore(0, 23), 4);
});
t('Yoni: enemy pair -> 0 (Horse 0 vs Buffalo 8 are sworn enemies)', function () {
  // NAK_YONI: index with yoni 0 = Ashwini(0); yoni 8 (Buffalo) = Swati(14) or Hasta(12)
  const buffaloNak = _koota.NAK_YONI.indexOf(8);
  eq(yoniScore(0, buffaloNak), 0);
});
t('Yoni: Horse with Deer -> 3', function () {
  eq(yoniScore(0, _koota.NAK_YONI.indexOf(10)), 3);
});
t('Yoni: Horse with Cow -> 1', function () {
  eq(yoniScore(0, _koota.NAK_YONI.indexOf(7)), 1);
});

/* ---- Graha Maitri (max 5) ---- */
t('Graha Maitri: same lord -> 5', function () { eq(grahaMaitri('Mars', 'Mars'), 5); });
t('Graha Maitri: mutual friends -> 5 (Sun & Jupiter)', function () { eq(grahaMaitri('Sun', 'Jupiter'), 5); });
t('Graha Maitri: mutual enemies -> 0 (Sun & Saturn)', function () { eq(grahaMaitri('Sun', 'Saturn'), 0); });
t('Graha Maitri: never exceeds 5', function () {
  ['Sun','Moon','Mars','Mercury','Jupiter','Venus','Saturn'].forEach(function (a) {
    ['Sun','Moon','Mars','Mercury','Jupiter','Venus','Saturn'].forEach(function (b) { assert.ok(grahaMaitri(a, b) <= 5); });
  });
});

/* ---- Gana (max 6): directional table, rows bride and columns groom ---- */
t('Gana: same gana -> 6', function () { eq(ganaScore(0, 0), 6); });
t('Gana: Deva bride and Manushya groom -> 5', function () { eq(ganaScore(0, 1), 5); });
t('Gana: Manushya bride and Deva groom -> 6', function () { eq(ganaScore(1, 0), 6); });
t('Gana: Dev-Rakshasa -> 1', function () { eq(ganaScore(0, 2), 1); });
t('Gana: Manushya-Rakshasa -> 0', function () { eq(ganaScore(1, 2), 0); });

/* ---- Full ashtakoota: identical charts should be a very high score ---- */
t('Ashtakoota: identical nak+sign gives max-ish and no Nadi/Bhakoot dosha only if not same Nadi', function () {
  const same = ashtakoota({ nak: 0, moonSign: 0 }, { nak: 0, moonSign: 0 });
  // same nakshatra => same Nadi => Nadi dosha (0), same sign => Bhakoot distance 1 => ok(7)
  eq(same.kootas.Nadi, 0, 'same Nadi => 0');
  eq(same.nadiDosha, true);
  eq(same.kootas.Bhakoot, 7, 'same sign, dist 1 => Bhakoot 7');
  assert.ok(same.total <= 36 && same.total >= 0);
});
t('Ashtakoota: totals never exceed 36 and each koota within its max (random sweep)', function () {
  for (let i = 0; i < 200; i++) {
    const b = { nak: (i * 7) % 27, moonSign: (i * 5) % 12 };
    const g = { nak: (i * 13 + 3) % 27, moonSign: (i * 11 + 1) % 12 };
    const r = ashtakoota(b, g);
    assert.ok(r.total <= 36 + 1e-9, 'total<=36');
    for (const k in r.kootas) assert.ok(r.kootas[k] <= KOOTA_MAX[k] + 1e-9, k + ' <= ' + KOOTA_MAX[k]);
  }
});
t('Ashtakoota: Nadi dosha flag matches same-Nadi nakshatras', function () {
  // Ashwini(0) Nadi=Adi(0), Bharani(1) Nadi=Madhya(1) -> different -> Nadi 8, no dosha
  const r = ashtakoota({ nak: 0, moonSign: 0 }, { nak: 1, moonSign: 1 });
  eq(r.kootas.Nadi, 8);
  eq(r.nadiDosha, false);
});

console.log('\nAshtakoota koota tests: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
