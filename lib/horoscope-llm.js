'use strict';
/* =====================================================================
   horoscope-llm.js — generate one horoscope article as strict JSON.

   Provider + model are configured via environment variables so nothing is
   hard-coded and no key ever reaches the browser:

     HOROSCOPE_LLM_PROVIDER   anthropic | openai        (default: anthropic)
     HOROSCOPE_LLM_MODEL      e.g. claude-sonnet-5       (default per provider)
     ANTHROPIC_API_KEY        secret (provider=anthropic)
     OPENAI_API_KEY           secret (provider=openai)
     HOROSCOPE_LLM_TIMEOUT_MS request timeout           (default: 45000)
     HOROSCOPE_LLM_RETRIES    transient-error retries    (default: 2)
     HOROSCOPE_LLM_MAX_TOKENS response cap               (default: 2000)

   Content is general spiritual / entertainment guidance for a whole sign —
   never a personal birth-chart reading, never medical/legal/financial advice.
   ===================================================================== */

const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
const PERIODS = ['daily', 'weekly', 'monthly', 'half-yearly', 'yearly'];

// concern keys every article must fill; longer periods get deeper copy
const SECTION_KEYS = ['career', 'business', 'money', 'love', 'marriage', 'health', 'education', 'travel', 'opportunities', 'focus', 'avoid'];
const LUCKY_KEYS = ['color', 'number', 'day', 'time', 'direction', 'best_match'];

const BANNED = [/\bcure(s|d)?\b/i, /\bdiagnos/i, /\bguarantee/i, /\bwill definitely\b/i, /\bcertain(ly)? win\b/i, /\blawsuit\b/i, /\binvest in\b/i, /\bbuy (stock|shares|crypto)/i];

function cfg() {
  return {
    provider: (process.env.HOROSCOPE_LLM_PROVIDER || 'anthropic').toLowerCase(),
    model: process.env.HOROSCOPE_LLM_MODEL || '',
    baseUrl: process.env.HOROSCOPE_LLM_BASE_URL || '',
    timeout: Number(process.env.HOROSCOPE_LLM_TIMEOUT_MS || 45000),
    retries: Number(process.env.HOROSCOPE_LLM_RETRIES || 2),
    maxTokens: Number(process.env.HOROSCOPE_LLM_MAX_TOKENS || 2000),
    temperature: process.env.HOROSCOPE_LLM_TEMPERATURE != null ? Number(process.env.HOROSCOPE_LLM_TEMPERATURE) : null,
    topP: process.env.HOROSCOPE_LLM_TOP_P != null ? Number(process.env.HOROSCOPE_LLM_TOP_P) : null,
    seed: process.env.HOROSCOPE_LLM_SEED != null ? Number(process.env.HOROSCOPE_LLM_SEED) : null,
    disableThinking: process.env.HOROSCOPE_LLM_DISABLE_THINKING === '1'
  };
}

function depth(period) {
  if (period === 'daily') return { words: '45–75 words per section', overview: '90–140 words' };
  if (period === 'weekly') return { words: '60–90 words per section', overview: '120–170 words' };
  if (period === 'monthly') return { words: '80–120 words per section', overview: '150–210 words' };
  return { words: '110–170 words per section', overview: '200–280 words' }; // half-yearly
}

function buildPrompt(sign, period, rangeLabel) {
  const d = depth(period);
  const Sign = sign.charAt(0).toUpperCase() + sign.slice(1);
  return [
    'You write warm, grounded, non-fatalistic horoscope articles for a whole zodiac sign.',
    'This is general spiritual / entertainment guidance — NOT a personal birth-chart reading, and NOT medical, legal, financial or mental-health advice.',
    'Avoid fear, absolute certainty, guarantees, diagnoses, and specific financial or legal instructions. Encourage the reader to use their own judgement.',
    '',
    'Write the ' + period + ' horoscope for ' + Sign + ' for ' + rangeLabel + '.',
    'Return ONLY a raw JSON object — no markdown fences, no comments, no text before or after.',
    'Use EXACTLY this structure. Every key is required, every value is a non-empty string, and nothing may be left out:',
    '{"title":"...","intro":"...","overview":"...","sections":{"career":"...","business":"...","money":"...","love":"...","marriage":"...","health":"...","education":"...","travel":"...","opportunities":"...","focus":"...","avoid":"..."},"lucky":{"color":"a colour","number":"a number","day":"a weekday","time":"a time of day","direction":"a direction","best_match":"a zodiac sign"},"remedies":"...","closing":"...","seo_title":"...","seo_description":"..."}',
    'The lucky object, remedies and closing come last. Always finish them before ending the JSON.',
    '',
    'Length guide: overview ' + d.overview + '; each sections.* value is ' + d.words + ' as one flowing paragraph (no lists, no headings).',
    'intro is a 1–2 sentence summary. remedies is 1–3 gentle sentences. closing is an encouraging paragraph.',
    'seo_title <= 60 characters. seo_description <= 155 characters.',
    'Every string must be complete sentences ending in proper punctuation. Do not truncate. Do not repeat the same sentence across sections.',
    'Do not include any comments (no // or /* */) inside the JSON.'
  ].join('\n');
}

async function callAnthropic(prompt, c, signal) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY not set');
  const model = c.model || 'claude-sonnet-5';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: c.maxTokens,
      messages: [{ role: 'user', content: prompt }]
    }),
    signal
  });
  if (!r.ok) { const t = await r.text(); const e = new Error('anthropic ' + r.status + ' ' + t.slice(0, 200)); e.retriable = r.status === 429 || r.status >= 500; throw e; }
  const data = await r.json();
  const text = (data.content || []).map(function (b) { return b.text || ''; }).join('');
  return { text, model, usage: data.usage || null };
}

/* OpenAI-compatible chat completions (OpenAI, NVIDIA NIM / integrate.api.nvidia.com,
   Together, Groq, local vLLM, …). Base URL, key, model and sampling are all env-driven.
   For gateways that expose reasoning models (e.g. DeepSeek), response_format is skipped
   and thinking can be turned off via chat_template_kwargs. */
function providerDefaults(provider) {
  if (provider === 'nvidia' || provider === 'openai-compatible') {
    return {
      base: 'https://integrate.api.nvidia.com/v1',
      key: process.env.NVIDIA_API_KEY || process.env.HOROSCOPE_LLM_API_KEY,
      keyName: 'NVIDIA_API_KEY',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      jsonMode: false
    };
  }
  return {
    base: 'https://api.openai.com/v1',
    key: process.env.OPENAI_API_KEY || process.env.HOROSCOPE_LLM_API_KEY,
    keyName: 'OPENAI_API_KEY',
    model: 'gpt-4o',
    jsonMode: true
  };
}

async function callOpenAICompatible(prompt, c, signal) {
  const d = providerDefaults(c.provider);
  const key = d.key;
  if (!key) throw new Error(d.keyName + ' not set');
  const base = (c.baseUrl || d.base).replace(/\/$/, '');
  const model = c.model || d.model;
  const jsonMode = process.env.HOROSCOPE_LLM_JSON_MODE != null
    ? process.env.HOROSCOPE_LLM_JSON_MODE === '1'
    : d.jsonMode;
  const body = {
    model,
    max_tokens: c.maxTokens,
    messages: [
      { role: 'system', content: 'You output only a single valid JSON object. No markdown, no code fences, no comments, no reasoning text. Escape all quotes inside string values.' },
      { role: 'user', content: prompt }
    ]
  };
  if (jsonMode) body.response_format = { type: 'json_object' };
  if (c.temperature != null) body.temperature = c.temperature;
  if (c.topP != null) body.top_p = c.topP;
  if (c.seed != null) body.seed = c.seed;
  if (c.disableThinking) body.chat_template_kwargs = { thinking: false };

  const r = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
    signal
  });
  if (!r.ok) { const t = await r.text(); const e = new Error(c.provider + ' ' + r.status + ' ' + t.slice(0, 200)); e.retriable = r.status === 429 || r.status >= 500; throw e; }
  const data = await r.json();
  const choice = (data.choices || [])[0] || {};
  const text = (choice.message && choice.message.content) || '';
  return { text, model, usage: data.usage || null };
}

/* Some models nest the trailing keys inside sections; move them back to the top. */
function hoist(a) {
  if (!a || typeof a !== 'object' || !a.sections || typeof a.sections !== 'object') return a;
  ['lucky', 'remedies', 'closing', 'seo_title', 'seo_description'].forEach(function (k) {
    if (a[k] == null && a.sections[k] != null) { a[k] = a.sections[k]; delete a.sections[k]; }
  });
  return a;
}

function parseJson(text) {
  let t = String(text || '');
  // strip ```json fences if present
  t = t.replace(/```(?:json)?/gi, '');
  const s = t.indexOf('{');
  const e = t.lastIndexOf('}');
  if (s === -1 || e === -1 || e < s) throw new Error('no JSON object in model output');
  let body = t.slice(s, e + 1);
  try { return hoist(JSON.parse(body)); } catch (err) { /* try to repair below */ }
  // repair common LLM slips: // line comments, /* */ blocks, trailing commas
  body = body
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:"'])\/\/[^\n\r]*/g, '$1')
    .replace(/,\s*([}\]])/g, '$1');
  return hoist(JSON.parse(body));
}

function endsClean(v) { return /[.!?…"']\s*$/.test(String(v || '').trim()); }

/* validate the parsed article against the required schema. returns string[] of problems. */
function validate(a, period) {
  const problems = [];
  if (!a || typeof a !== 'object') return ['not an object'];
  // title is a heading — length only, no end-punctuation requirement
  if (!a.title || String(a.title).trim().length < 6) problems.push('missing/short title');
  // prose fields must read as complete sentences
  ['overview', 'closing'].forEach(function (k) {
    if (!a[k] || String(a[k]).trim().length < 8) problems.push('missing/short ' + k);
    else if (!endsClean(a[k])) problems.push('truncated ' + k);
  });
  const sec = a.sections || {};
  SECTION_KEYS.forEach(function (k) {
    const v = sec[k];
    if (!v || String(v).trim().length < 25) problems.push('missing/short section ' + k);
    else if (!endsClean(v)) problems.push('truncated section ' + k);
  });
  const lucky = a.lucky || {};
  LUCKY_KEYS.forEach(function (k) { if (!lucky[k] || !String(lucky[k]).trim()) problems.push('missing lucky ' + k); });
  // safety scan across all text
  const blob = JSON.stringify(a).toLowerCase();
  BANNED.forEach(function (re) { if (re.test(blob)) problems.push('banned phrase ' + re); });
  // duplicate-paragraph guard
  const vals = SECTION_KEYS.map(function (k) { return String(sec[k] || '').trim(); }).filter(Boolean);
  if (new Set(vals).size < vals.length) problems.push('repeated section text');
  return problems;
}

function normalize(a, sign, period, range) {
  const sec = a.sections || {};
  const lucky = a.lucky || {};
  return {
    title: String(a.title || '').trim(),
    intro: String(a.intro || '').trim(),
    overview: String(a.overview || '').trim(),
    sections: SECTION_KEYS.reduce(function (o, k) { o[k] = String(sec[k] || '').trim(); return o; }, {}),
    lucky: LUCKY_KEYS.reduce(function (o, k) { o[k] = String(lucky[k] || '').trim(); return o; }, {}),
    remedies: String(a.remedies || '').trim(),
    closing: String(a.closing || '').trim(),
    seo_title: String(a.seo_title || '').trim().slice(0, 60),
    seo_description: String(a.seo_description || '').trim().slice(0, 155)
  };
}

/* generate + validate one article. returns { ok, article, meta } or { ok:false, error, problems } */
async function generate(sign, period, range) {
  sign = String(sign || '').toLowerCase();
  period = String(period || '').toLowerCase();
  if (SIGNS.indexOf(sign) === -1) return { ok: false, error: 'bad sign' };
  if (PERIODS.indexOf(period) === -1) return { ok: false, error: 'bad period' };

  const c = cfg();
  const prompt = buildPrompt(sign, period, range.label);
  const call = c.provider === 'anthropic' ? callAnthropic : callOpenAICompatible;

  let lastErr = null;
  for (let attempt = 0; attempt <= c.retries; attempt += 1) {
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, c.timeout);
    const started = Date.now();
    try {
      const fix = lastErr && lastErr.problems ? ' Your previous answer was rejected for these problems: ' + lastErr.problems.join('; ') + '. Return the complete JSON object again with all of them fixed.' : '';
      const out = await call(prompt + fix, c, ctrl.signal);
      clearTimeout(timer);
      let parsed;
      try { parsed = parseJson(out.text); } catch (e) { lastErr = e; continue; }
      const problems = validate(parsed, period);
      if (problems.length) { lastErr = new Error('validation: ' + problems.slice(0, 4).join('; ')); lastErr.problems = problems; continue; }
      return {
        ok: true,
        article: normalize(parsed, sign, period, range),
        meta: {
          provider: 'llm:' + c.provider + ':' + out.model,
          model: out.model,
          latency_ms: Date.now() - started,
          usage: out.usage,
          attempt: attempt + 1
        }
      };
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      if (!e.retriable && e.name !== 'AbortError' && attempt >= 1) break;
    }
  }
  return { ok: false, error: String(lastErr && lastErr.message || 'generation failed'), problems: lastErr && lastErr.problems };
}

/* Admin diagnostic: runs the real prompt once and reports what came back. */
async function probeFull(o) {
  const c = cfg(), started = Date.now(), ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs || 60000);
  try {
    const out = await callOpenAICompatible(buildPrompt(o.sign, o.period || 'daily', 'this period'), o.model ? Object.assign({}, c, { model: o.model }) : c, ctl.signal);
    let problems;
    try { problems = validate(parseJson(out.text), o.period || 'daily'); } catch (e) { problems = ['parse: ' + e.message]; }
    return { ok: !problems.length, model: out.model, ms: Date.now() - started, usage: out.usage, chars: out.text.length, problems, tail: out.text.slice(-500) };
  } catch (e) { return { ok: false, error: e.name + ': ' + e.message, ms: Date.now() - started }; } finally { clearTimeout(timer); }
}

/* Admin diagnostic: one tiny request, returns status + latency, never the key.
   opts: { maxTokens, json, thinkingOff, stream, timeoutMs, model } */
async function probe(opts) {
  if (opts && opts.sign) return probeFull(opts);
  const c = cfg(), d = providerDefaults(c.provider), o = opts || {};
  const model = o.model || c.model || d.model;
  const body = { model, max_tokens: o.maxTokens || 20, messages: [{ role: 'user', content: 'Reply with the single word OK.' }] };
  if (o.json) body.response_format = { type: 'json_object' };
  if (o.thinkingOff) body.chat_template_kwargs = { thinking: false };
  if (o.stream) body.stream = true;
  const ctl = new AbortController(), started = Date.now();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs || 45000);
  try {
    const r = await fetch((c.baseUrl || d.base).replace(/\/$/, '') + '/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (d.key || '') }, body: JSON.stringify(body), signal: ctl.signal
    });
    const headers_ms = Date.now() - started;
    const text = await r.text();
    return { ok: r.ok, status: r.status, model, key_length: (d.key || '').length, headers_ms, total_ms: Date.now() - started, sample: text.slice(0, 300) };
  } catch (e) {
    return { ok: false, model, key_length: (d.key || '').length, error: e.name + ': ' + e.message, total_ms: Date.now() - started };
  } finally { clearTimeout(timer); }
}

module.exports = { generate, validate, probe, SIGNS, PERIODS, SECTION_KEYS };
