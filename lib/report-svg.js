'use strict';
/* North-Indian diamond chart as SVG, drawn from checked facts (never from AI text).
   House 1 is the top diamond; houses run anticlockwise. Each house shows its
   sign number (1 = Aries … 12 = Pisces) and the planets in it. */
const RASHIS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const ABBR = { Sun: 'Su', Moon: 'Mo', Mars: 'Ma', Mercury: 'Me', Jupiter: 'Ju', Venus: 'Ve', Saturn: 'Sa', Rahu: 'Ra', Ketu: 'Ke' };

const S = 400;
const POLY = {
  1: [[100, 100], [200, 0], [300, 100], [200, 200]], 4: [[100, 100], [0, 200], [100, 300], [200, 200]],
  7: [[100, 300], [200, 400], [300, 300], [200, 200]], 10: [[300, 100], [400, 200], [300, 300], [200, 200]],
  2: [[0, 0], [200, 0], [100, 100]], 3: [[0, 0], [100, 100], [0, 200]], 5: [[0, 200], [100, 300], [0, 400]], 6: [[0, 400], [100, 300], [200, 400]],
  8: [[200, 400], [300, 300], [400, 400]], 9: [[400, 400], [300, 300], [400, 200]], 11: [[400, 200], [300, 100], [400, 0]], 12: [[400, 0], [300, 100], [200, 0]]
};
const CENTER = { 1: [200, 95], 2: [100, 38], 3: [36, 100], 4: [100, 195], 5: [36, 300], 6: [100, 362], 7: [200, 295], 8: [300, 362], 9: [364, 300], 10: [300, 195], 11: [364, 100], 12: [300, 38] };
// where the sign number sits: towards the chart centre of each house
const NUM = { 1: [200, 172], 2: [100, 78], 3: [76, 100], 4: [172, 200], 5: [76, 300], 6: [100, 322], 7: [200, 228], 8: [300, 322], 9: [324, 300], 10: [228, 200], 11: [324, 100], 12: [300, 78] };

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

/* ascSign: sign name of house 1; planets: { Sun: 'Leo', … } (sign names); highlight: [house numbers] */
function chartSvg(opts) {
  const o = opts || {};
  const asc = RASHIS.indexOf(o.ascSign);
  const hi = o.highlight || [];
  const colors = Object.assign({ line: '#30234F', fill: '#FBF5E9', hi: '#F3DDE2', num: '#B38A45', text: '#29242D', h1: '#7A283D' }, o.colors || {});
  const byHouse = {};
  Object.keys(o.planets || {}).forEach(function (p) {
    const h = ((RASHIS.indexOf(o.planets[p]) - asc + 12) % 12) + 1;
    (byHouse[h] = byHouse[h] || []).push(o.full ? p : ABBR[p] || p);
  });
  let out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 ' + (S + 12) + ' ' + (S + 12) + '" width="' + (o.size || 300) + '" height="' + (o.size || 300) + '" role="img" aria-label="' + esc(o.label || 'Birth chart') + '">';
  out += '<rect x="0" y="0" width="' + S + '" height="' + S + '" fill="' + colors.fill + '"/>';
  for (let h = 1; h <= 12; h++) {
    if (hi.indexOf(h) !== -1) out += '<polygon points="' + POLY[h].map(function (p) { return p.join(','); }).join(' ') + '" fill="' + colors.hi + '"/>';
  }
  out += '<g fill="none" stroke="' + colors.line + '" stroke-width="2.2"><rect x="0" y="0" width="' + S + '" height="' + S + '"/>' +
    '<line x1="0" y1="0" x2="400" y2="400"/><line x1="400" y1="0" x2="0" y2="400"/>' +
    '<polygon points="200,0 400,200 200,400 0,200"/></g>';
  for (let h = 1; h <= 12; h++) {
    const sign = ((asc + h - 1) % 12) + 1;
    out += '<text x="' + NUM[h][0] + '" y="' + NUM[h][1] + '" font-size="14" text-anchor="middle" dominant-baseline="middle" fill="' + colors.num + '" font-family="Lora, serif" font-weight="600">' + sign + '</text>';
    const list = byHouse[h] || [];
    const lines = [];
    for (let i = 0; i < list.length; i += 2) lines.push(list.slice(i, i + 2).join(' '));
    const c = CENTER[h], lh = 17, top = c[1] - (lines.length - 1) * lh / 2;
    lines.forEach(function (ln, i) {
      out += '<text x="' + c[0] + '" y="' + (top + i * lh) + '" font-size="17" text-anchor="middle" dominant-baseline="middle" fill="' + colors.text + '" font-family="Lora, serif" font-weight="600">' + esc(ln) + '</text>';
    });
  }
  out += '<text x="200" y="138" font-size="12" text-anchor="middle" fill="' + colors.h1 + '" font-family="Lora, serif" font-style="italic">House 1</text>';
  return out + '</svg>';
}

module.exports = { chartSvg, ABBR, RASHIS };
