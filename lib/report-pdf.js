'use strict';
/* =====================================================================
   report-pdf.js — lays out a written report as a branded A4 PDF.

   Each section (cover, contents, three summary pages, ten chapters,
   reference notes) is rendered separately by headless Chrome, so we know
   exactly which page each one starts on. pdf-lib then merges them, stamps
   page numbers, makes the contents clickable and adds bookmarks.

   Text comes from the AI parts (escaped, never trusted as HTML); every
   chart, number, date and reference table comes from the checked facts.
   Chrome: @sparticuz/chromium on Vercel; locally set CHROME_PATH.
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const { chartSvg } = require('./report-svg');

const ASSETS = path.join(__dirname, '..', 'reports', 'assets');
const C = { paper: '#FBF5E9', plum: '#30234F', wine: '#7A283D', gold: '#B38A45', ink: '#29242D', blush: '#F6E3E3', line: '#E4D6BE' };

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function dataUrl(file, mime) { return 'data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64'); }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function monthName(ym) { const p = String(ym).split('-'); return L.months[Number(p[1]) - 1] + ' ' + p[0]; }
function shortMonth(ym) { const p = String(ym).split('-'); return L.monthsShort[Number(p[1]) - 1] + ' ' + p[0].slice(2); }
function longDate(iso) { if (!iso) return ''; const p = String(iso).slice(0, 10).split('-'); return Number(p[2]) + ' ' + L.months[Number(p[1]) - 1] + ' ' + p[0]; }
function time12(t) { if (!t) return ''; const p = t.split(':').map(Number); return ((p[0] % 12) || 12) + ':' + String(p[1]).padStart(2, '0') + ' ' + (p[0] < 12 ? L.am : L.pm); }

const i18n = require('./report-i18n');
let L = i18n.EN; // labels for the report being built (set in buildPdf)
let cachedCss = null;
function css() {
  if (cachedCss) return cachedCss;
  const f = function (file, family, weight, style) { return '@font-face{font-family:"' + family + '";src:url(' + dataUrl(path.join(ASSETS, 'fonts', file), 'font/woff2') + ') format("woff2");font-weight:' + weight + ';font-style:' + style + ';}'; };
  cachedCss = [
    f('cormorant-garamond-latin-500-normal.woff2', 'Cormorant', 500, 'normal'), f('cormorant-garamond-latin-600-normal.woff2', 'Cormorant', 600, 'normal'), f('cormorant-garamond-latin-700-normal.woff2', 'Cormorant', 700, 'normal'),
    f('lora-latin-400-normal.woff2', 'Lora', 400, 'normal'), f('lora-latin-400-italic.woff2', 'Lora', 400, 'italic'), f('lora-latin-600-normal.woff2', 'Lora', 600, 'normal'), f('lora-latin-600-italic.woff2', 'Lora', 600, 'italic'),
    f('noto-serif-devanagari-devanagari-400-normal.woff2', 'Noto Serif Devanagari', 400, 'normal'), f('noto-serif-devanagari-devanagari-600-normal.woff2', 'Noto Serif Devanagari', 600, 'normal'),
    '*{box-sizing:border-box}',
    'html,body{margin:0;padding:0;background:' + C.paper + '}',
    'body{font-family:Lora,"Noto Serif Devanagari",serif;color:' + C.ink + ';font-size:var(--fs,11.3pt);line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    'h1,h2{font-family:Cormorant,"Noto Serif Devanagari",serif;color:' + C.plum + ';font-weight:600;margin:0}',
    'h1{font-size:26pt;line-height:1.1}h2{font-size:22pt;line-height:1.15}',
    'h3{font-family:Lora,"Noto Serif Devanagari",serif;color:' + C.wine + ';font-size:12.5pt;font-weight:600;margin:14pt 0 4pt;break-after:avoid}',
    'p{margin:0 0 7pt;orphans:3;widows:3}',
    '.kicker{font-size:8.5pt;letter-spacing:.18em;text-transform:uppercase;color:' + C.wine + ';margin:3pt 0 12pt}',
    '.rule{height:1px;background:linear-gradient(90deg,' + C.gold + ',transparent);margin:6pt 0 12pt}',
    '.box{border:1px solid ' + C.gold + ';border-radius:6pt;padding:9pt 11pt;margin:9pt 0;background:#FFFBF2;break-inside:avoid}',
    '.box .lbl,.lbl{font-size:8.5pt;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:' + C.wine + ';margin-bottom:4pt}',
    '.box p:last-child{margin-bottom:0}',
    '.scene{font-style:italic}.note{font-size:8.5pt;color:#6d6470}',
    '.dyk{background:' + C.blush + ';border-color:#d9aab4}',
    '.why{background:#F1ECF7;border-color:#b9acd2}',
    'table{width:100%;border-collapse:collapse;margin:6pt 0 8pt;font-size:9.8pt;break-inside:avoid}',
    'table.big{break-inside:auto}tr{break-inside:avoid;page-break-inside:avoid}thead{display:table-header-group}',
    'th,td{border:1px solid ' + C.line + ';padding:4.5pt 6pt;vertical-align:top;text-align:left}th{background:#F1E7D3;color:' + C.plum + ';font-weight:600}',
    '.cols{display:grid;grid-template-columns:1fr 1fr;gap:9pt}',
    'ul{margin:3pt 0 3pt 14pt;padding:0}li{margin:0 0 3pt}',
    '.check li{list-style:none;margin-left:-14pt;padding-left:17pt;position:relative}.check li:before{content:"";position:absolute;left:0;top:3pt;width:9pt;height:9pt;border:1.3px solid ' + C.wine + ';border-radius:2pt}',
    '.takeaway{border-left:3px solid ' + C.wine + ';padding:4pt 0 4pt 9pt;margin:10pt 0 0;font-weight:600;color:' + C.plum + ';break-inside:avoid}',
    '.pointer{font-size:9pt;color:' + C.wine + ';margin-top:6pt}',
    '.months{display:grid;grid-template-columns:repeat(4,1fr);gap:5pt;margin:6pt 0;break-inside:avoid}',
    '.month{border:1px solid ' + C.line + ';border-radius:5pt;padding:5pt 6pt;font-size:8.6pt;line-height:1.35;background:#fff}.month.key{border-color:' + C.wine + ';background:#FBEFF1}',
    '.month b{display:block;color:' + C.plum + ';font-size:8.8pt;margin-bottom:2pt}.month .k{color:' + C.wine + ';font-size:7.5pt;letter-spacing:.08em;text-transform:uppercase}',
    '.chartwrap{display:grid;grid-template-columns:70mm 1fr;gap:10pt;align-items:start;margin:8pt 0;break-inside:avoid}',
    '.chartwrap.solo{grid-template-columns:70mm}','.chartwrap .key{font-size:8pt;color:#6d6470;margin-top:2pt}',
    '.caption{font-size:9pt;font-style:italic;color:' + C.plum + ';margin-top:3pt}',
    '.steps{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;gap:4pt;align-items:stretch}.steps .s{border:1px solid ' + C.gold + ';border-radius:5pt;padding:6pt;background:#fff;font-size:9.6pt}.steps .arrow{align-self:center;color:' + C.wine + ';font-size:14pt}',
    '.sig{font-family:Cormorant,"Noto Serif Devanagari",serif;font-size:17pt;line-height:1.25;color:' + C.plum + '}.kw{color:' + C.wine + ';letter-spacing:.1em;font-size:9.5pt;margin-top:3pt;text-transform:uppercase}',
    '.ident td:first-child{width:38%;font-weight:600;color:' + C.plum + '}',
    '.numbers{display:grid;grid-template-columns:repeat(3,1fr);gap:7pt}.num{border:1px solid ' + C.gold + ';border-radius:6pt;padding:8pt;text-align:center;background:#fff}.num .v{font-family:Cormorant,"Noto Serif Devanagari",serif;font-size:30pt;color:' + C.wine + ';line-height:1}.num .l{font-size:8pt;letter-spacing:.12em;text-transform:uppercase;color:' + C.plum + '}.num p{font-size:9.3pt;text-align:left;margin:5pt 0 0}',
    '.flags .g{border-color:#7fa889;background:#F1F7F1}.flags .y{border-color:#d4b25d;background:#FBF6E6}',
    '.toc a{color:' + C.ink + ';text-decoration:none}.toc .row{display:flex;align-items:baseline;gap:6pt;margin:0 0 5pt}.toc .t{flex:0 1 auto}.toc .dots{flex:1;border-bottom:1px dotted #b9ab92;transform:translateY(-3pt)}.toc .n{flex:0 0 auto;color:' + C.wine + '}.toc .sub{font-size:8.5pt;color:#6d6470;letter-spacing:.06em}',
    '.ref{font-size:8.8pt;line-height:1.4}.ref table{font-size:8.2pt}.ref h3{font-size:11pt;margin-top:9pt}'
  ].join('\n');
  return cachedCss;
}

function doc(body, extraCss) {
  return '<!doctype html><html lang="' + (L.hi ? 'hi' : 'en') + '"><head><meta charset="utf-8"><style>' + css() + (L.hi ? '.kicker,.k,.lbl,.for,.feat,.tag,.report,.brand,.byline,.love,.tag2{letter-spacing:0!important;text-transform:none!important;margin-left:0!important}.report{font-size:26pt!important}' : '') + (extraCss || '') + '</style></head><body>' + body + '</body></html>';
}

/* ---------------- blocks ---------------- */
function list(items, cls) { return '<ul' + (cls ? ' class="' + cls + '"' : '') + '>' + (items || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
const CHART_HELP = '<div class="box"><div class="lbl">How to read your chart</div><p><b>Planet:</b> the part of life being read, such as feelings or love.</p><p><b>Sign:</b> the style that part of life takes.</p><p><b>House:</b> the setting where it shows up, such as friendships or marriage. Numbers in the chart are signs (1 = Aries … 12 = Pisces); House 1 is the top diamond.</p><p><b>Connection:</b> two parts of the chart read together.</p><p class="note">These meanings belong to the Vedic tradition; they are not measurements of personality. An empty house means no planet is listed there, not missing love.</p></div>';

function block(b, ctx) {
  switch (b && b.type) {
    case 'h3': return '<h3>' + esc(b.text) + '</h3>';
    case 'p': return '<p>' + esc(b.text) + '</p>';
    case 'takeaway': return '<p class="takeaway">' + esc(b.text) + '</p>';
    case 'did_you_know': return '<div class="box dyk"><div class="lbl">' + esc(b.title || (L.hi ? L.didYouKnow : 'Did you know?')) + '</div><p>' + esc(b.text) + '</p></div>';
    case 'scene': return '<div class="box"><div class="lbl">' + (L.hi ? L.scene : 'A possible scene') + '</div><p class="scene">' + esc(String(b.text || '').replace(/\(?\s*illustration only[^)]*\)?\.?/ig, '').trim()) + '</p><p class="note">' + (L.hi ? L.sceneNote : 'Illustration only — not a prediction about any real person.') + '</p></div>';
    case 'why': return '<div class="box why"><div class="lbl">' + (L.hi ? L.why : 'Why the chart says this') + '</div><p>' + esc(b.text) + '</p></div>';
    case 'checklist': return '<div class="box"><div class="lbl">' + esc(b.title || (L.hi ? L.checklist : 'Does this sound like you?')) + '</div>' + list(b.items, 'check') + '</div>';
    case 'strengths': return '<div class="box"><div class="lbl">' + esc(b.title || (L.hi ? L.strengths : 'What partners may love about you')) + '</div><ul>' + (b.items || []).map(function (x) { return '<li><b>' + esc(x.strength) + '.</b> ' + esc(x.picture) + '</li>'; }).join('') + '</ul></div>';
    case 'compare': return '<div class="box"><div class="lbl">' + esc(b.title || '') + '</div><div class="cols"><div><b>' + esc(b.left && b.left.heading) + '</b>' + list(b.left && b.left.items) + '</div><div><b>' + esc(b.right && b.right.heading) + '</b>' + list(b.right && b.right.items) + '</div></div>' + (b.takeaway ? '<p class="caption">' + esc(b.takeaway) + '</p>' : '') + '</div>';
    case 'table': return (b.title ? '<div class="lbl" style="margin-top:8pt">' + esc(b.title) + '</div>' : '') + '<table' + ((b.rows || []).length > 7 ? ' class="big"' : '') + '><tr>' + (b.columns || []).map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>' + (b.rows || []).map(function (r) { return '<tr>' + (r || []).map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>' + (b.takeaway ? '<p class="caption">' + esc(b.takeaway) + '</p>' : '');
    case 'flags': return '<div class="cols flags"><div class="box g"><div class="lbl">' + (L.hi ? L.green : 'Green flags') + '</div>' + list(b.green) + '</div><div class="box y"><div class="lbl">' + (L.hi ? L.yellow : 'Yellow flags') + '</div>' + list(b.yellow) + '</div></div>';
    case 'steps': {
      const st = (b.steps || []).slice(0, 3);
      return '<div class="box"><div class="lbl">' + esc(b.title || (L.hi ? L.pattern : 'A pattern worth noticing')) + '</div><div class="steps">' + st.map(function (x, i) { return (i ? '<div class="arrow">→</div>' : '') + '<div class="s">' + esc(x) + '</div>'; }).join('') + '</div></div>';
    }
    case 'chart': {
      const f = ctx.facts, d9 = /9/.test(String(b.chart || ''));
      if (d9 && !(f.sensitivity && f.sensitivity.navamsa_ascendant_stable)) return b.caption ? '<p class="caption">' + esc(b.caption) + '</p>' : '';
      const planets = {}; Object.keys(f.planets).forEach(function (p) { planets[p] = d9 ? f.planets[p].navamsa_sign : f.planets[p].sign; });
      const svg = chartSvg({ ascSign: d9 ? f.ascendant.navamsa_sign : f.ascendant.sign, planets, highlight: b.highlight_houses || [], size: 262, label: d9 ? 'Navamsa (D9) chart' : 'Birth chart (D1)', abbr: L.hi ? i18n.ABBR_HI : null, house1: L.hi ? L.house1 : null });
      const first = !ctx.chartHelpShown; ctx.chartHelpShown = true;
      return '<div class="chartwrap' + (first ? '' : ' solo') + '"><div><div class="lbl">' + (L.hi ? (d9 ? L.chartD9 : L.chartD1) : (d9 ? 'Navamsa chart (D9)' : 'Your birth chart (D1)')) + '</div>' + svg + '<div class="key">' + (L.hi ? L.chartKey : 'Su Sun · Mo Moon · Ma Mars · Me Mercury · Ju Jupiter · Ve Venus · Sa Saturn · Ra Rahu · Ke Ketu. Small gold numbers are signs.') + '</div><p class="caption">' + esc(b.caption) + '</p></div>' + (first ? (L.hi ? L.chartHelp : CHART_HELP) : '') + '</div>';
    }
    case 'numbers': return '<div class="numbers">' + (b.items || []).filter(function (x) { return x.value != null && x.value !== ''; }).map(function (x) { return '<div class="num"><div class="l">' + esc(numLabel(x.label)) + '</div><div class="v">' + esc(x.value) + '</div><p>' + esc(x.meaning) + '</p></div>'; }).join('') + '</div>' + (b.takeaway ? '<p class="caption">' + esc(b.takeaway) + '</p>' : '');
    case 'timeline': return months(b.months) + (b.takeaway ? '<p class="caption">' + esc(b.takeaway) + '</p>' : '');
    default: return '';
  }
}
function months(ms) {
  return '<div class="months">' + (ms || []).map(function (m) { return '<div class="month' + (m.kind === 'key' ? ' key' : '') + '"><b>' + esc(shortMonth(m.month)) + '</b>' + (m.kind === 'key' ? '<div class="k">' + esc(L.keyWindow) + '</div>' : '') + esc(m.theme) + '</div>'; }).join('') + '</div>';
}

/* ---------------- sections ---------------- */
function coverHtml(order, spec, facts, opts) {
  const titlePage = !!(opts && opts.titlePage);
  const G = spec && spec.generic ? spec.cover : (L.hi ? Object.assign({ features: [] }, L.loveCover) : null); // other reports bring their own cover wording; Love uses the Hindi set in Hindi
  /* reports/assets/logo.png; if it is missing the cover is built without the logo instead of failing the whole report */
  let logo = '';
  try { logo = dataUrl(path.join(ASSETS, 'logo.png'), 'image/png'); } catch (e) { console.error('report cover: logo.png not found in reports/assets'); }
  /* The report's own book cover (reports/assets/covers/<type>.webp) takes the place of the wheel; no file = the wheel as before. */
  let bookCover = '';
  try {
    const t = String((order && order.report_type) || '').replace(/[^a-z0-9-]/g, '');
    const f = t && path.join(ASSETS, 'covers', t + '.webp');
    if (f && fs.existsSync(f) && !titlePage) bookCover = dataUrl(f, 'image/webp');
  } catch (e) { console.error('report cover: book image not loaded', e && e.message); }
  const wheel = (function () {
    let s = '<svg viewBox="0 0 300 300" width="300" height="300" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="' + C.gold + '" stroke-width="1.2" opacity=".85"><circle cx="150" cy="150" r="138"/><circle cx="150" cy="150" r="112"/><circle cx="150" cy="150" r="72" stroke-dasharray="2 4"/></g>';
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 - 90) * Math.PI / 180, x1 = 150 + 112 * Math.cos(a), y1 = 150 + 112 * Math.sin(a), x2 = 150 + 138 * Math.cos(a), y2 = 150 + 138 * Math.sin(a);
      const m = ((i + 0.5) * 30 - 90) * Math.PI / 180;
      s += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + C.gold + '" stroke-width="1"/>';
      s += '<circle cx="' + (150 + 125 * Math.cos(m)).toFixed(1) + '" cy="' + (150 + 125 * Math.sin(m)).toFixed(1) + '" r="' + (i % 3 === 0 ? 3.2 : 2) + '" fill="' + C.wine + '" opacity=".75"/>';
    }
    s += (spec && spec.generic)
      ? '<path d="M150 96 L164 136 L204 150 L164 164 L150 204 L136 164 L96 150 L136 136 Z" fill="' + C.wine + '" opacity=".92"/>'
      : '<path d="M150 196 C 92 160, 98 104, 136 104 C 146 104, 150 112, 150 118 C 150 112, 154 104, 164 104 C 202 104, 208 160, 150 196 Z" fill="' + C.wine + '" opacity=".92"/>';
    s += '<circle cx="150" cy="150" r="58" fill="url(#glow)" opacity=".5"/><defs><radialGradient id="glow"><stop offset="0" stop-color="#fff6e0"/><stop offset="1" stop-color="#fff6e0" stop-opacity="0"/></radialGradient></defs>';
    return s + '</svg>';
  })();
  /* A report with its own book image gets that image as the whole first page, edge to edge, no margin.
     Images are pre-trimmed to the book. Near-A4 shapes fill the page ("cover"); taller ones fill the height and the
     small side strips take the cover's own edge colour, so no white shows anywhere. */
  if (bookCover) {
    const BG = { 'love': ['#f4e3e1', 'cover'], 'career': ['#ece7e3', 'cover'], 'premium-kundli': ['#5d291e', 'contain'], 'yearly-2027': ['#182739', 'contain'] };
    const c = BG[String((order && order.report_type) || '')] || ['#f4e3e1', 'cover'];
    return doc('<div class="fc"><img class="cv" src="' + bookCover + '" alt=""></div>',
      '@page{size:A4;margin:0}html,body{margin:0;padding:0;background:' + c[0] + '}.fc{width:210mm;height:297mm;position:relative;overflow:hidden;background:' + c[0] + '}' +
      '.fc img.cv{position:absolute;left:0;top:0;width:210mm;height:297mm;object-fit:' + c[1] + ';object-position:center}');
  }
  const icon = function (label, glyph) { return '<div class="f"><div class="ic">' + glyph + '</div><div>' + label + '</div></div>'; };
  const heart = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z" fill="none" stroke="' + C.wine + '" stroke-width="1.6"/></svg>';
  const people = '<svg viewBox="0 0 24 24" width="22" height="22"><g fill="none" stroke="' + C.wine + '" stroke-width="1.6"><circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5"/></g></svg>';
  const lotus = '<svg viewBox="0 0 24 24" width="22" height="22"><g fill="none" stroke="' + C.wine + '" stroke-width="1.6"><path d="M12 19c-4 0-8-3-9-7 3 0 6 1 9 4 3-3 6-4 9-4-1 4-5 7-9 7z"/><path d="M12 16c-2-2-2.5-6 0-10 2.5 4 2 8 0 10z"/></g></svg>';
  const star = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z" fill="none" stroke="' + C.wine + '" stroke-width="1.6"/></svg>';
  const extra = '@page{size:A4;margin:0}body{font-size:11pt}' +
    '.cover{width:210mm;height:297mm;position:relative;overflow:hidden;text-align:center;background:radial-gradient(ellipse at 15% 85%,#f2c9cf 0,rgba(242,201,207,0) 45%),radial-gradient(ellipse at 90% 12%,#f5d5d9 0,rgba(245,213,217,0) 40%),radial-gradient(ellipse at 50% 55%,#fff3ea 0,' + C.paper + ' 70%)}' +
    '.frame{position:absolute;inset:9mm;border:1px solid ' + C.gold + ';border-radius:4mm}' +
    '.byline{font-family:Cormorant,"Noto Serif Devanagari",serif;font-size:13pt;color:' + C.wine + ';margin-top:1.5mm;letter-spacing:.06em}.top{padding-top:20mm}.top img{height:30mm;width:auto}.brand{font-family:Cormorant,"Noto Serif Devanagari",serif;letter-spacing:.32em;font-size:12pt;color:' + C.plum + ';margin-top:3mm}' +
    '.love{font-family:Cormorant,"Noto Serif Devanagari",serif;font-weight:700;font-size:96pt;line-height:.9;color:' + C.wine + ';margin-top:9mm;letter-spacing:.04em}' +
    '.report{font-family:Cormorant,"Noto Serif Devanagari",serif;font-weight:600;font-size:30pt;letter-spacing:.42em;color:' + C.plum + ';margin-left:.42em}' +
    '.tag{font-size:10.5pt;letter-spacing:.24em;color:' + C.wine + ';margin-top:6mm;font-weight:600}.tag2{font-style:italic;color:' + C.plum + ';font-size:11pt;margin-top:1.5mm}' +
    '.wheel{margin:7mm auto 0;width:300px;height:300px}' +
    '.book{margin:6mm auto 0;height:84mm}.book img{height:84mm;width:auto;filter:drop-shadow(0 3mm 4mm rgba(80,30,40,.28))}' +
    '.for{margin-top:6mm;font-size:9pt;letter-spacing:.2em;text-transform:uppercase;color:' + C.gold + '}.name{font-family:Cormorant,"Noto Serif Devanagari",serif;font-size:26pt;color:' + C.plum + ';margin-top:1mm}.date{font-size:9.5pt;color:#6d6470;margin-top:1mm}' +
    '.feat{position:absolute;left:20mm;right:20mm;bottom:20mm;display:grid;grid-template-columns:repeat(4,1fr);gap:4mm;font-size:8pt;letter-spacing:.1em;text-transform:uppercase;color:' + C.plum + ';border-top:1px solid ' + C.gold + ';padding-top:5mm}.feat .ic{margin-bottom:1.5mm}';
  return doc('<div class="cover"><div class="frame"></div><div class="top">' + (logo ? '<img src="' + logo + '" alt="">' : '') + '<div class="brand">' + (L.hi ? esc(L.brand) : 'THE HOPE TAROT') + '</div>' + (i18n.person() ? '<div class="byline">' + esc(L.hi ? i18n.personHi() : i18n.person()) + '</div>' : '') + '</div>' +
    '<div class="love">' + esc(G ? ((L.hi && G.hi && G.hi.word) || G.word) : 'LOVE') + '</div><div class="report">' + esc(G ? ((L.hi && G.hi && G.hi.report) || G.report) : 'REPORT') + '</div>' +
    '<div class="tag">' + esc(G ? ((L.hi && G.hi && G.hi.tag) || G.tag) : 'UNDERSTAND · CONNECT · GROW') + '</div><div class="tag2">' + esc(G ? ((L.hi && G.hi && G.hi.tag2) || G.tag2) : 'Your love journey starts here.') + '</div>' +
    (bookCover ? '<div class="book"><img src="' + bookCover + '" alt=""></div>' : '<div class="wheel">' + wheel + '</div>') +
    '<div class="for">' + esc(G ? ((L.hi && G.hi && G.hi.label) || G.label) : 'Personalized Love Report prepared for') + '</div><div class="name">' + esc(order.name) + '</div><div class="date">' + esc(longDate(facts.prepared)) + '</div>' +
    '<div class="feat">' + (G ? ((L.hi && G.hi && G.hi.features) || G.features).slice(0, 4).map(function (f, i) { return icon(esc(f), [lotus, star, people, lotus][i]); }).join('') : icon('Your love nature', heart) + icon('Partner insights', people) + icon('Emotional harmony', lotus) + icon('Your year ahead', star)) + '</div></div>', extra);
}

function pageCss(fs) { return '@page{size:A4;margin:17mm 18mm 19mm}' + (fs ? 'body{--fs:' + fs + 'pt}' : ''); }

function contentsHtml(order, facts, entries, fs, generic, noHow) {
  const b = facts.birth;
  const rows = entries.map(function (e, i) {
    return '<div class="row"><a class="t" id="toc' + i + '" href="#">' + esc(e.title) + (e.sub ? '<div class="sub">' + esc(e.sub) + '</div>' : '') + '</a><span class="dots"></span><span class="n">' + (e.page || '') + '</span></div>';
  }).join('');
  return doc('<h1>' + esc(L.contents) + '</h1><div class="rule"></div><div class="toc">' + rows + '</div>' +
    '<div class="box"><div class="lbl">' + esc(L.birthUsed) + '</div><p>' + L.born(esc(b.name), esc(longDate(b.dob)), b.tob ? esc(time12(b.tob)) : '', esc(b.place)) + '</p>' +
    '<p class="note">' + esc(L.prepared(longDate(facts.prepared), monthName(facts.forecast.from), facts.forecast.months)) + '</p></div>' +
    (noHow ? '' : '<div class="box"><div class="lbl">' + esc(L.howTitle) + '</div><p>' + (generic ? esc(L.howGeneric) : esc(L.loveHow)) + '</p></div>'), pageCss(fs));
}

function summaryHtml(which, s, ctx, fs) {
  if (!s) return null;
  let h = '<h1>' + esc(fixTitle(s.title) || L.sumTitles[which - 1]) + '</h1><div class="kicker">' + esc(L.summary) + ' ' + which + ' ' + esc(L.of3) + '</div>';
  if (which === 1) {
    if (s.signature) h += '<div class="box"><div class="lbl">' + esc(L.loveSig) + '</div><div class="sig">' + esc(s.signature.line) + '</div><div class="kw">' + esc((s.signature.keywords || []).join(' · ')) + '</div></div>';
    if ((s.standout || []).length) h += '<div class="box"><div class="lbl">' + esc(L.standout) + '</div><ul>' + s.standout.map(function (x) { return '<li><b>' + esc(x.fact) + '</b> ' + esc(x.meaning) + '</li>'; }).join('') + '</ul></div>';
    if ((s.identity || []).length) h += '<table class="ident">' + s.identity.map(function (x) { return '<tr><td>' + esc(x.label) + '</td><td>' + esc(x.meaning) + '</td></tr>'; }).join('') + '</table>';
    h += (s.blocks || []).map(function (b) { return block(b, ctx); }).join('');
    if ((s.check || []).length) h += block({ type: 'checklist', items: s.check }, ctx);
  } else if (which === 2) {
    h += (s.blocks || []).map(function (b) { return block(b, ctx); }).join('');
    if ((s.suits || []).length) h += '<table><tr><th>' + esc(L.suitsA) + '</th><th>' + esc(L.suitsB) + '</th></tr>' + s.suits.map(function (r) { return '<tr><td>' + esc(r.suits) + '</td><td>' + esc(r.recognise) + '</td></tr>'; }).join('') + '</table>';
    if (s.pattern) h += '<p>' + esc(s.pattern) + '</p>';
  } else {
    h += (s.predictions || []).map(function (p) { return '<p><b>' + esc(p.when) + '.</b> ' + esc(p.text) + '</p>'; }).join('');
    h += '<div class="lbl" style="margin-top:6pt">' + esc(L.yearView) + '</div>' + months(s.year);
    if (s.uncertain) h += '<p>' + esc(s.uncertain) + '</p>';
    if (s.practices_line) h += '<p class="note">' + esc(s.practices_line) + '</p>';
  }
  if (s.takeaway) h += '<p class="takeaway">' + esc(s.takeaway) + '</p>';
  if (s.pointer) h += '<p class="pointer">' + esc(s.pointer) + '</p>';
  return doc(h, pageCss(fs));
}

/* In Hindi, a heading the AI left in English falls back to the fixed Hindi wording. */
function latinOnly(t) { return !!t && !/[\u0900-\u097F]/.test(String(t)); }
function fixTitle(t) { return L.hi && latinOnly(t) ? '' : t; }
let isLove = false;
function chTitle(c) { return L.hi && isLove && latinOnly(c.title) && L.chapterTitles && L.chapterTitles[c.number - 1] ? L.chapterTitles[c.number - 1] : c.title; }
function chQuestion(c) { return L.hi && isLove && latinOnly(c.question) && L.chapterQuestions && L.chapterQuestions[c.number - 1] ? L.chapterQuestions[c.number - 1] : c.question; }
function numLabel(t) { const k = String(t || '').toLowerCase().replace(/[^a-z ]/g, '').trim(); return L.hi && latinOnly(t) && L.numLabels && L.numLabels[k] ? L.numLabels[k] : t; }
function chapterHtml(c, ctx) {
  return doc('<h2>' + esc(chQuestion(c)) + '</h2><div class="kicker">' + esc(L.chapter) + ' ' + esc(c.number) + ' · ' + esc(chTitle(c)) + '</div><div class="rule"></div>' + (c.blocks || []).map(function (b) { return block(b, ctx); }).join(''), pageCss());
}

function welcomeHtml(order) {
  const W = L.welcome, first = String((order && order.name) || '').trim().split(/\s+/)[0] || '';
  const who = i18n.person() ? (L.hi ? i18n.personHi() : i18n.person()) : 'The Hope Tarot';
  return doc('<div class="kicker">' + esc(W.kicker) + '</div><h1>' + esc(W.title(who)) + '</h1><div class="rule"></div>' +
    '<p class="wl" style="margin-top:14pt">' + esc(W.dear(first)) + '</p>' + W.body.map(function (t) { return '<p class="wl">' + esc(t) + '</p>'; }).join('') +
    '<p class="wl" style="margin-top:16pt">' + esc(W.sign) + '</p><div class="sig">' + esc(who) + '</div><div class="kw">The Hope Tarot</div>' +
    '<div class="box" style="margin-top:22pt"><div class="lbl">' + esc(L.howTitle) + '</div><p>' + esc(L.howGeneric) + '</p></div>' +
    '<p class="note" style="margin-top:14pt">' + esc(W.note) + '</p>',
    pageCss(12.2) + '.wl{font-size:12.2pt;line-height:1.75;margin:0 0 11pt}');
}

function referenceHtml(facts) {
  if (L.hi) return referenceHtmlHi(facts);
  const P = facts.planets;
  const rows = Object.keys(P).map(function (p) { const x = P[p]; return '<tr><td>' + p + '</td><td>' + x.sign + ' ' + x.degree + '°' + (x.retrograde ? ' (R)' : '') + '</td><td>' + x.house + '</td><td>' + x.nakshatra.name + ', pada ' + x.nakshatra.pada + '</td><td>' + (x.dignity || '—') + '</td><td>' + (x.rules_houses.join(', ') || '—') + '</td><td>' + x.navamsa_sign + '</td></tr>'; }).join('');
  const a = facts.ascendant;
  const trans = facts.monthly_transits.map(function (m) { return '<tr><td>' + shortMonth(m.month) + '</td><td>' + m.venus.sign + ' (' + m.venus.house_from_ascendant + ' / ' + m.venus.house_from_moon + ')</td><td>' + m.jupiter.sign + ' (' + m.jupiter.house_from_ascendant + ' / ' + m.jupiter.house_from_moon + ')</td><td>' + m.saturn.sign + '</td><td>' + (m.sign_changes.map(function (c) { return c.planet + ' → ' + c.into + ' ' + longDate(c.date).replace(/ \d{4}$/, ''); }).join('; ') || '—') + '</td></tr>'; }).join('');
  const n = facts.numerology, s = facts.sensitivity;
  const h = '<h2>Reference notes</h2><div class="kicker">The calculations behind this report</div><div class="rule"></div><div class="ref">' +
    '<h3>Birth chart placements</h3><p>Ascendant (rising sign): ' + a.sign + ' ' + a.degree + '°, ' + a.nakshatra.name + ' pada ' + a.nakshatra.pada + ', ruled by ' + a.lord + '; Navamsa Ascendant ' + a.navamsa_sign + '.</p>' +
    '<table><tr><th>Planet</th><th>Sign and degree</th><th>House</th><th>Nakshatra</th><th>Dignity</th><th>Rules houses</th><th>D9 sign</th></tr>' + rows + '</table>' +
    '<h3>Notable features found</h3>' + list(facts.notable_features.map(function (x) { return x.detail; })) +
    '<h3>Planetary periods (Vimshottari)</h3><p>' + facts.dasha.mahadashas_in_forecast.map(function (m) { return m.lord + ' major period ' + longDate(m.start) + ' – ' + longDate(m.end); }).join('; ') + '. Sub-periods in the forecast: ' + facts.dasha.sub_periods_in_forecast.map(function (x) { return x.maha + '–' + x.sub + ' ' + longDate(x.start) + ' – ' + longDate(x.end); }).join('; ') + '.</p>' +
    '<h3>Forecast support, month by month</h3><p class="note">Sign of each planet at mid-month, with the house counted from the Ascendant / from the Moon. Every key window and monthly theme in this report traces to this table and the periods above.</p>' +
    '<table><tr><th>Month</th><th>Venus</th><th>Jupiter</th><th>Saturn</th><th>Sign changes</th></tr>' + trans + '</table>' +
    '<h3>Numerology arithmetic</h3><p>' + esc(n.convention) + '. Birth Number ' + n.birth_number.value + ' (' + esc(n.birth_number.arithmetic) + '); Life Path ' + n.life_path.value + ' (' + esc(n.life_path.arithmetic) + '); ' + (n.expression.value != null ? 'Expression ' + n.expression.value + ' (' + esc(n.expression.arithmetic) + ')' : esc(n.expression.note)) + '. Numerology is a separate symbolic tradition, not a confirmation of the astrology.</p>' +
    '<h3>Method and sources</h3><p>Zodiac: ' + esc(facts.method.zodiac) + '. Houses: ' + esc(facts.method.houses) + '; chart style ' + esc(facts.method.chart_style) + '. Nodes: ' + esc(facts.method.nodes) + '. Aspects: ' + esc(facts.method.aspects) + '. Periods: ' + esc(facts.method.dasha) + '. Navamsa: ' + esc(facts.method.navamsa) + '. Combustion and named yogas: ' + esc(facts.method.combustion_and_named_yogas) + '. Calculation engine: ' + esc(facts.method.engine) + '. Birth time converted with the historical time zone ' + esc(facts.birth.time_zone) + ' (UTC ' + esc(facts.birth.utc.slice(0, 16).replace('T', ' ')) + '). Lore: ' + esc(facts.method.lore_source) + '.</p>' +
    '<p>Birth-time check: ' + (facts.birth.time_known ? 'the supplied time was tested at ±30 minutes (a test, not a measured error range). The rising sign ' + (s.ascendant_stable ? 'stays the same' : 'changes within that range, so house-based readings are held lightly') + '; the Navamsa Ascendant ' + (s.navamsa_ascendant_stable ? 'stays the same' : 'changes, so D9 house conclusions were left out') + '.' : 'no birth time was supplied, so a 12:00 noon chart was used and the rising sign, houses and Navamsa were not relied on.') + '</p></div>';
  return doc(h, pageCss(10.5));
}

/* Hindi version of the reference page: same calculations, every name and label in Hindi. */
function referenceHtmlHi(facts) {
  const I = i18n, P = facts.planets, a = facts.ascendant, s = facts.sensitivity;
  const pn = function (x) { return I.PLANET_HI[x] || x; }, sn = function (x) { return I.SIGN_HI[x] || x; }, nk = function (x) { return I.NAK_HI[x] || x; };
  const rows = Object.keys(P).map(function (p) { const x = P[p]; return '<tr><td>' + pn(p) + '</td><td>' + sn(x.sign) + ' ' + x.degree + '°' + (x.retrograde ? ' (वक्री)' : '') + '</td><td>' + x.house + '</td><td>' + nk(x.nakshatra.name) + ', ' + L.refPada + ' ' + x.nakshatra.pada + '</td><td>' + (I.DIGNITY_HI[x.dignity] || '—') + '</td><td>' + ((x.rules_houses || []).join(', ') || '—') + '</td><td>' + sn(x.navamsa_sign) + '</td></tr>'; }).join('');
  const trans = facts.monthly_transits.map(function (m) {
    const ch = (m.sign_changes || []).map(function (c) { return pn(c.planet) + ' → ' + sn(c.into) + ' ' + longDate(c.date).replace(/ \d{4}$/, ''); }).join('; ') || '—';
    return '<tr><td>' + shortMonth(m.month) + '</td><td>' + sn(m.venus.sign) + ' (' + m.venus.house_from_ascendant + ' / ' + m.venus.house_from_moon + ')</td><td>' + sn(m.jupiter.sign) + ' (' + m.jupiter.house_from_ascendant + ' / ' + m.jupiter.house_from_moon + ')</td><td>' + sn(m.saturn.sign) + '</td><td>' + ch + '</td></tr>';
  }).join('');
  const h = '<h2>' + esc(L.refTitle) + '</h2><div class="kicker">' + esc(L.refKicker) + '</div><div class="rule"></div><div class="ref">' +
    '<h3>' + esc(L.refPlace) + '</h3><p>' + esc(L.refAsc(sn(a.sign), a.degree, nk(a.nakshatra.name), a.nakshatra.pada, pn(a.lord), sn(a.navamsa_sign))) + '</p>' +
    '<table><tr>' + L.refCols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>' + rows + '</table>' +
    '<h3>' + esc(L.refDasha) + '</h3><p>' + esc(facts.dasha.mahadashas_in_forecast.map(function (m) { return pn(m.lord) + ' ' + L.refMaha + ' ' + longDate(m.start) + ' – ' + longDate(m.end); }).join('; ') + '। ' + L.refSub + ': ' + facts.dasha.sub_periods_in_forecast.map(function (x) { return pn(x.maha) + '–' + pn(x.sub) + ' ' + longDate(x.start) + ' – ' + longDate(x.end); }).join('; ') + '।') + '</p>' +
    '<h3>' + esc(L.refForecast) + '</h3><p class="note">' + esc(L.refForecastNote) + '</p>' +
    '<table><tr>' + L.refTransCols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>' + trans + '</table>' +
    '<h3>' + esc(L.refMethodTitle) + '</h3><p>' + esc(L.refMethod) + ' ' + esc(facts.birth.time_zone) + ' (UTC ' + esc(facts.birth.utc.slice(0, 16).replace('T', ' ')) + ')।</p>' +
    '<p>' + esc(L.refBirthTime(facts.birth.time_known, s.ascendant_stable, s.navamsa_ascendant_stable)) + '</p></div>';
  return doc(h, pageCss(10.5));
}

/* ---------------- rendering ---------------- */
/* puppeteer-core and @sparticuz/chromium are ES modules: load them with
   import() so this CommonJS file works on every Node version Vercel runs. */
async function launch() {
  const pm = await import('puppeteer-core'); const puppeteer = pm.default || pm;
  if (process.env.CHROME_PATH) return puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] });
  const mod = await import('@sparticuz/chromium'); const chromium = mod.default || mod;
  return puppeteer.launch({ args: chromium.args, defaultViewport: chromium.defaultViewport, executablePath: await chromium.executablePath(), headless: true });
}

async function renderOneSized(page, html) {
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(function () { return document.fonts.ready; });
  return Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: false }));
}

async function renderOne(page, html) {
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(function () { return document.fonts.ready; });
  return Buffer.from(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
}

/* Returns { pdf: Buffer, pages, sections:[{title,page}] } */
async function buildPdf(input) {
  const { PDFDocument, PDFName, PDFArray, PDFNumber, PDFString, PDFHexString, StandardFonts, rgb } = require('pdf-lib');
  const { order, facts, parts, spec } = input;
  L = i18n.labels(order && order.language);
  isLove = !(spec && spec.generic);
  const ctx = { facts, chartHelpShown: false };
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const sections = [];
    const count = async function (buf) { return (await PDFDocument.load(buf)).getPageCount(); };
    {
      /* page 1 = the plain book cover (no logo); page 2 = the designed title page with the transparent logo */
      let cb = await renderOne(page, coverHtml(order, spec, facts));
      const hasBook = coverHtml(order, spec, facts).indexOf('class="fc"') >= 0;
      if (hasBook) {
        const merged = await PDFDocument.create();
        for (const bb of [cb, await renderOne(page, coverHtml(order, spec, facts, { titlePage: true }))]) { const d = await PDFDocument.load(bb); (await merged.copyPages(d, d.getPageIndices())).forEach(function (p) { merged.addPage(p); }); }
        cb = await merged.save();
      }
      sections.push({ key: 'cover', title: L.cover, bytes: cb });
    }
    if (spec && spec.welcome) sections.push({ key: 'welcome', title: L.welcome.title(i18n.person() ? (L.hi ? i18n.personHi() : i18n.person()) : 'The Hope Tarot'), sub: L.welcome.kicker, bytes: await renderOne(page, welcomeHtml(order)) });
    const s = parts.summaries || {};
    const sumTitles = ['You in Love', 'Your Partner and Relationships', 'What the Year May Bring'];
    for (let i = 1; i <= 3; i++) {
      const data = s['summary' + i]; if (!data) continue;
      let bytes = null;
      for (const fsz of [11.3, 10.6, 10, 9.5, 9]) { bytes = await renderOne(page, summaryHtml(i, data, ctx, fsz)); if (await count(bytes) === 1) break; }
      sections.push({ key: 'summary' + i, title: fixTitle(data.title) || L.sumTitles[i - 1], sub: L.summary + ' ' + i, bytes });
    }
    const chapters = Object.keys(parts).filter(function (k) { return /^chapters_/.test(k); }).reduce(function (acc, k) { return acc.concat((parts[k] || {}).chapters || []); }, []).sort(function (a, b) { return a.number - b.number; });
    for (const c of chapters) sections.push({ key: 'chapter' + c.number, title: chQuestion(c), sub: L.chapter + ' ' + c.number + ' · ' + chTitle(c), bytes: await renderOne(page, chapterHtml(c, ctx)) });
    sections.push({ key: 'reference', title: L.reference, sub: L.referenceSub, bytes: await renderOne(page, referenceHtml(facts)) });

    // page numbers: cover = 1, contents from page 2, then each section in order.
    // The contents must fit one page (the clickable areas are measured on it).
    const CP = await count(sections[0].bytes);
    for (const sec of sections.slice(1)) sec.pages = await count(sec.bytes);
    const entries = []; let at = CP + 2;
    for (const sec of sections.slice(1)) { entries.push({ title: sec.title, sub: sec.sub, page: at }); at += sec.pages; }
    let tocHtml = null, tocBytes = null;
    for (const fsz of [11.3, 10.3, 9.5, 8.8, 8.2, 7.6]) {
      tocHtml = contentsHtml(order, facts, entries, fsz, !!(spec && spec.generic), !!(spec && spec.welcome));
      tocBytes = await renderOne(page, tocHtml);
      if (await count(tocBytes) === 1) break;
    }
    await page.setViewport({ width: Math.round((210 - 36) / 25.4 * 96), height: 1000 });
    await page.setContent(tocHtml, { waitUntil: 'load' });
    await page.emulateMediaType('print');
    const rects = await page.evaluate(function (n) { const out = []; for (let i = 0; i < n; i++) { const el = document.getElementById('toc' + i); const r = el.closest('.row').getBoundingClientRect(); out.push([r.left, r.top, r.right, r.bottom]); } return out; }, entries.length);
    await page.emulateMediaType(null);
    sections.splice(1, 0, { key: 'contents', title: L.contents, bytes: tocBytes, page: CP + 1, pages: 1 });

    // merge
    const out = await PDFDocument.create();
    const starts = {};
    for (const sec of sections) {
      const src = await PDFDocument.load(sec.bytes);
      const copied = await out.copyPages(src, src.getPageIndices());
      starts[sec.key] = out.getPageCount();
      copied.forEach(function (p) { out.addPage(p); });
    }
    const pages = out.getPages();
    const font = await out.embedFont(StandardFonts.Helvetica);
    const footerOf = function (i) { return (L.hi ? L.brand : 'The Hope Tarot') + (i18n.person() ? ' · ' + (L.hi ? i18n.personHi() : i18n.person()) : '') + ' · ' + (L.hi ? i18n.titleHi(spec.title) : spec.title) + ' · ' + (i + 1); };
    if (L.hi) {
      // Hindi letters cannot be drawn with the built-in PDF font, so each footer is typeset by the browser (bundled Hindi font) and placed on the page.
      const fh = doc('', '@page{size:210mm 7mm;margin:0}body{margin:0}.f{height:7mm;line-height:7mm;text-align:center;font-size:7.5pt;color:' + C.plum + ';page-break-after:always;white-space:nowrap}') .replace('<body></body>', '<body>' + pages.slice(CP).map(function (p, k) { return '<div class="f">' + esc(footerOf(k + 1)) + '</div>'; }).join('') + '</body>');
      const fbytes = await renderOneSized(page, fh);
      const fsrc = await PDFDocument.load(fbytes);
      const emb = await out.embedPdf(fsrc, fsrc.getPageIndices());
      pages.slice(CP).forEach(function (p, k) { const e = emb[k]; if (e) p.drawPage(e, { x: (p.getWidth() - e.width) / 2, y: 20, width: e.width, height: e.height }); });
    } else {
      pages.forEach(function (p, i) {
        if (i < CP) return;
        const label = footerOf(i);
        const w = font.widthOfTextAtSize(label, 7.5);
        p.drawText(label, { x: (p.getWidth() - w) / 2, y: 22, size: 7.5, font, color: rgb(0.19, 0.14, 0.31) });
      });
    }
    // clickable contents
    const MM = 72 / 25.4, PX = 0.75;
    const toc = pages[starts.contents];
    const tocKeys = sections.slice(2).map(function (x) { return x.key; });
    const annots = out.context.obj([]);
    rects.forEach(function (r, i) {
      const target = pages[starts[tocKeys[i]]];
      const x1 = 18 * MM + r[0] * PX, x2 = 18 * MM + r[2] * PX, yTop = toc.getHeight() - (17 * MM + r[1] * PX), yBot = toc.getHeight() - (17 * MM + r[3] * PX);
      annots.push(out.context.register(out.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x1, yBot, x2, yTop], Border: [0, 0, 0], Dest: [target.ref, 'XYZ', null, null, null] })));
    });
    toc.node.set(PDFName.of('Annots'), annots);
    // bookmarks
    const outlineRef = out.context.nextRef();
    const marks = [{ t: L.cover, k: 'cover' }, { t: L.contents, k: 'contents' }].concat(sections.slice(2).map(function (x) { return { t: (x.sub ? x.sub + ': ' : '') + x.title, k: x.key }; }));
    const refs = marks.map(function () { return out.context.nextRef(); });
    marks.forEach(function (m, i) {
      const d = { Title: PDFHexString.fromText(m.t), Parent: outlineRef, Dest: [pages[starts[m.k]].ref, 'XYZ', null, null, null] };
      if (i > 0) d.Prev = refs[i - 1]; if (i < refs.length - 1) d.Next = refs[i + 1];
      out.context.assign(refs[i], out.context.obj(d));
    });
    out.context.assign(outlineRef, out.context.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: refs.length }));
    out.catalog.set(PDFName.of('Outlines'), outlineRef);
    out.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
    out.setTitle(spec.title + ' — ' + order.name); out.setAuthor(i18n.person() ? i18n.person() + ' · The Hope Tarot' : 'The Hope Tarot'); out.setSubject(spec.title); out.setCreator('The Hope Tarot'); out.setProducer('The Hope Tarot');
    const bytes = Buffer.from(await out.save());
    return { pdf: bytes, pages: pages.length, sections: sections.map(function (x) { return { key: x.key, title: x.title, page: starts[x.key] + 1, pages: x.pages || 1 }; }) };
  } finally { await browser.close(); }
}

module.exports = { welcomeHtml, buildPdf, coverHtml, summaryHtml, chapterHtml, referenceHtml, contentsHtml };
