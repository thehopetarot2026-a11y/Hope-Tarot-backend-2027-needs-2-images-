'use strict';
/* =====================================================================
   llm.js — one chat call to the report-writing model, returning parsed JSON.

   Provider and model come from env so the model can change without code:
     REPORT_LLM_PROVIDER    nvidia | openai | anthropic | openai-compatible (default nvidia)
     REPORT_LLM_MODEL       default nvidia/nemotron-3-ultra-550b-a55b
     REPORT_LLM_API_KEY     optional; otherwise NVIDIA_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY
     REPORT_LLM_BASE_URL    optional override for OpenAI-compatible gateways
     REPORT_LLM_TIMEOUT_MS  default 280000 (must stay under the worker's 300 s)
     REPORT_LLM_MAX_TOKENS  default 12000
     REPORT_LLM_TEMPERATURE default 0.6
     REPORT_LLM_THINKING    "1" lets reasoning models think first (slower). Default off.
     REPORT_LLM_FALLBACK_MODEL  optional model (same provider) used after the main
                            one has been busy/overloaded for several tries

   Errors carry .retriable so the pipeline can retry rate limits / outages.
   ===================================================================== */

function cfg() {
  const provider = (process.env.REPORT_LLM_PROVIDER || 'nvidia').toLowerCase();
  const defaults = {
    nvidia: { base: 'https://integrate.api.nvidia.com/v1', key: process.env.NVIDIA_API_KEY, model: 'nvidia/nemotron-3-ultra-550b-a55b' },
    'openai-compatible': { base: '', key: '', model: '' },
    openai: { base: 'https://api.openai.com/v1', key: process.env.OPENAI_API_KEY, model: 'gpt-5' },
    anthropic: { base: 'https://api.anthropic.com/v1', key: process.env.ANTHROPIC_API_KEY, model: 'claude-sonnet-5-5' }
  }[provider] || { base: '', key: '', model: '' };
  return {
    provider,
    base: (process.env.REPORT_LLM_BASE_URL || defaults.base).replace(/\/$/, ''),
    key: process.env.REPORT_LLM_API_KEY || defaults.key || '',
    model: process.env.REPORT_LLM_MODEL || defaults.model,
    timeout: Number(process.env.REPORT_LLM_TIMEOUT_MS || 280000),
    maxTokens: Number(process.env.REPORT_LLM_MAX_TOKENS || 12000),
    temperature: process.env.REPORT_LLM_TEMPERATURE != null ? Number(process.env.REPORT_LLM_TEMPERATURE) : 0.6,
    thinking: process.env.REPORT_LLM_THINKING === '1'
  };
}

function configured() { const c = cfg(); return !!(c.key && c.base && c.model); }

function fail(msg, retriable, busy) { const e = new Error(msg); e.retriable = !!retriable; e.busy = !!busy; return e; }

async function callOpenAI(c, system, user, signal) {
  const body = {
    model: c.model, max_tokens: c.maxTokens, temperature: c.temperature,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
  };
  if (c.provider === 'nvidia') body.chat_template_kwargs = { enable_thinking: c.thinking, thinking: c.thinking };
  if (c.provider === 'openai') { delete body.max_tokens; body.max_completion_tokens = c.maxTokens; body.response_format = { type: 'json_object' }; }
  // Streamed, so a slow reply can be told apart from a queued one.
  body.stream = true; body.stream_options = { include_usage: true };
  const t0 = Date.now();
  const r = await fetch(c.base + '/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.key, Accept: 'text/event-stream' },
    body: JSON.stringify(body), signal
  });
  if (!r.ok) throw fail(c.provider + ' ' + r.status + ' ' + (await r.text()).slice(0, 300), r.status === 429 || r.status >= 500, r.status === 429 || r.status === 503);
  const progress = c.progress;
  let text = '', reasoning = '', finish = null, usage = null, buf = '';
  const decoder = new TextDecoder();
  for await (const chunk of r.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      let ev; try { ev = JSON.parse(payload); } catch (e) { continue; }
      if (ev.usage) usage = ev.usage;
      const ch = (ev.choices || [])[0];
      if (!ch) continue;
      const piece = (ch.delta && ch.delta.content) || '';
      if (piece) { if (!progress.firstAt) progress.firstAt = Date.now() - t0; text += piece; progress.chars = text.length; }
      const think = ch.delta && (ch.delta.reasoning_content || ch.delta.reasoning);
      if (think) { reasoning += think; if (!progress.firstAt) progress.thinking = true; }
      if (ch.finish_reason) finish = ch.finish_reason;
    }
  }
  // Some reasoning models put the whole answer in the reasoning channel.
  if (text.indexOf('{') === -1 && reasoning.indexOf('{') !== -1) text = reasoning;
  progress.reasoningChars = reasoning.length;
  return { text, finish, usage };
}

async function callAnthropic(c, system, user, signal) {
  const r = await fetch(c.base + '/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': c.key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: c.model, max_tokens: c.maxTokens, temperature: c.temperature, system, messages: [{ role: 'user', content: user }] }),
    signal
  });
  if (!r.ok) throw fail('anthropic ' + r.status + ' ' + (await r.text()).slice(0, 300), r.status === 429 || r.status >= 500, r.status === 429 || r.status === 529 || r.status === 503);
  const data = await r.json();
  return { text: (data.content || []).map(function (b) { return b.text || ''; }).join(''), finish: data.stop_reason, usage: data.usage || null };
}

/* Pull the JSON object out of a reply (tolerates fences, think blocks, trailing commas). */
function parseJson(text) {
  let t = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s === -1 || e <= s) throw fail('model reply had no JSON object', true);
  const body = t.slice(s, e + 1);
  try { return JSON.parse(body); } catch (err) { /* repair below */ }
  try { return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')); }
  catch (err) { throw fail('model reply was not valid JSON: ' + err.message, true); }
}

/* Returns { json, model, usage, ms }. */
async function generateJson(system, user, opts) {
  const c = cfg();
  if (opts && opts.fallback && process.env.REPORT_LLM_FALLBACK_MODEL) c.model = process.env.REPORT_LLM_FALLBACK_MODEL;
  if (!configured()) throw fail('report AI is not configured (provider ' + c.provider + ': key/model missing)', false);
  const ctl = new AbortController();
  const timer = setTimeout(function () { ctl.abort(); }, c.timeout);
  const t0 = Date.now();
  c.progress = { firstAt: null, chars: 0, thinking: false };
  try {
    const out = c.provider === 'anthropic' ? await callAnthropic(c, system, user, ctl.signal) : await callOpenAI(c, system, user, ctl.signal);
    if (out.finish === 'length' || out.finish === 'max_tokens') throw fail('model reply was cut off (max tokens ' + c.maxTokens + ')', true);
    let json;
    try { json = parseJson(out.text); }
    catch (e) { e.message += ' (reply ' + String(out.text || '').length + ' chars, finish ' + out.finish + (c.progress.reasoningChars ? ', reasoning ' + c.progress.reasoningChars + ' chars' : '') + ', starts: ' + JSON.stringify(String(out.text || '').slice(0, 60)) + ')'; throw e; }
    return { json, model: c.model, usage: out.usage, ms: Date.now() - t0 };
  } catch (e) {
    if (e.name === 'AbortError') {
      const p = c.progress;
      throw fail(p.firstAt == null
        ? 'model did not start answering within ' + Math.round(c.timeout / 1000) + ' s (queued or overloaded at NVIDIA' + (p.thinking ? ', was still thinking' : '') + ')'
        : 'model too slow: started after ' + Math.round(p.firstAt / 1000) + ' s, wrote ' + p.chars + ' characters in ' + Math.round(c.timeout / 1000) + ' s', true, true);
    }
    if (e.retriable === undefined) e.retriable = true; // network errors
    throw e;
  } finally { clearTimeout(timer); }
}

module.exports = { generateJson, parseJson, configured, cfg };
