'use strict';

const assert = require('node:assert/strict');
const { normalize } = require('../lib/horoscope');

const sample = {
  date: '2026-08-30',
  attribution: { text: 'Powered by Sigastra', localizedHref: 'https://sigastra.com/daily-horoscope/aries' },
  items: [{
    title: 'Aries — Daily horoscope',
    text: 'A short overview for Aries today.',
    data: {
      loveLine: 'Listen before you answer.',
      workLine: 'Check the details before you commit.',
      energyLine: 'Take a proper break.'
    }
  }]
};

const article = normalize(sample, 'daily', 'aries');
assert.equal(article.sign, 'aries');
assert.equal(article.period, 'daily');
assert.equal(article.sections.length, 3);
assert.equal(article.sections[0].heading, 'Love & Relationships');
assert.equal(article.source.label, 'Powered by Sigastra');
assert.equal(article.source.canonicalRequired, false);
console.log('horoscope adapter ok');
