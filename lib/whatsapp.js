'use strict';
/* =====================================================================
   whatsapp.js — send a finished report PDF to the customer on WhatsApp
   through an AiSensy API campaign (a Meta-approved template).

   The template must have a DOCUMENT header and two body variables:
     {{1}} customer's first name     {{2}} report title
   e.g.  "Hi {{1}}, your {{2}} from The Hope Tarot is ready. Your PDF is
          attached. Reply here if you have any question."

   Env (Vercel):
     AISENSY_CAMPAIGN_API_KEY   the AiSensy project's API key (secret)
     AISENSY_REPORT_CAMPAIGN    name of the live API campaign for that template
     AISENSY_ENDPOINT           optional override of the AiSensy address

   Never throws. "ok" means AiSensy ACCEPTED the message; it does not prove
   WhatsApp delivered it (AiSensy's campaign API gives no delivery feedback).
   ===================================================================== */
const DEFAULT_ENDPOINT = 'https://backend.aisensy.com/campaign/t1/api/v2';

/* Digits only → AiSensy destination (country code, no "+"). Indian numbers
   without a code get 91; anything that is not a plausible mobile is rejected. */
function destination(phone) {
  const d = String(phone || '').replace(/\D+/g, '');
  if (d.length === 10) return /^[6-9]/.test(d) ? '91' + d : null;
  if (d.length === 11 && d[0] === '0') return /^[6-9]/.test(d.slice(1)) ? '91' + d.slice(1) : null;
  if (d.length === 12 && d.slice(0, 2) === '91') return /^[6-9]/.test(d[2]) ? d : null;
  if (d.length >= 11 && d.length <= 15) return d;
  return null;
}

/* WhatsApp template variables must be one line and non-empty. */
function flat(value, max, fallback) {
  const s = String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max).trim();
  return s || fallback;
}

function mask(dest) { return dest ? '***' + String(dest).slice(-4) : '—'; }

function configured() { return !!(process.env.AISENSY_CAMPAIGN_API_KEY && process.env.AISENSY_REPORT_CAMPAIGN); }

async function sendReport(p) {
  if (!process.env.AISENSY_CAMPAIGN_API_KEY) return { ok: false, error: 'AISENSY_CAMPAIGN_API_KEY is not set' };
  if (!process.env.AISENSY_REPORT_CAMPAIGN) return { ok: false, error: 'AISENSY_REPORT_CAMPAIGN is not set' };
  const dest = destination(p.phone);
  if (!dest) return { ok: false, error: 'invalid WhatsApp number' };
  const url = String(p.url || '');
  if (!/^https:\/\//i.test(url)) return { ok: false, error: 'PDF link must be https' };

  const first = flat(String(p.name || '').trim().split(/\s+/)[0], 40, 'there');
  const title = flat(p.title, 80, 'report');
  const filename = flat(p.filename, 100, 'Report.pdf');
  const body = {
    apiKey: process.env.AISENSY_CAMPAIGN_API_KEY,
    campaignName: process.env.AISENSY_REPORT_CAMPAIGN,
    destination: dest,
    userName: flat(p.name, 60, 'Customer'),
    source: 'thehopetarot-reports',
    templateParams: [first, title],
    tags: [],
    attributes: {},
    // AiSensy accounts differ on the media field name; extra keys are ignored.
    media: { url: url, filename: filename },
    mediaUrl: url,
    media_url: url
  };
  const ctl = new AbortController();
  const timer = setTimeout(function () { ctl.abort(); }, 12000);
  try {
    const r = await fetch(process.env.AISENSY_ENDPOINT || DEFAULT_ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal
    });
    const data = await r.json().catch(function () { return {}; });
    const failed = !r.ok || (data && (data.success === false || data.success === 'false' || data.status === 'error' || data.errorMessage));
    if (failed) {
      const msg = String((data && (data.message || data.errorMessage)) || '').slice(0, 200) || 'http ' + r.status;
      console.error('whatsapp report send failed', mask(dest), r.status, msg);
      return { ok: false, error: msg, dest: mask(dest) };
    }
    return { ok: true, msgId: (data && (data.submitted_message_id || data.messageId)) || null, dest: mask(dest) };
  } catch (e) {
    return { ok: false, error: e && e.name === 'AbortError' ? 'timeout' : String(e && e.message || e), dest: mask(dest) };
  } finally { clearTimeout(timer); }
}

module.exports = { sendReport, configured, destination, flat };
