# Horoscope content system

## What is automated

The public `GET /api/horoscope` endpoint supplies current daily, weekly and
monthly sign articles. It validates the period and sign, requests a licensed
excerpt from Sigastra, normalizes the response, and returns a small JSON object
for the Shopify article renderer. CDN caching limits repeat calls and the
Shopify page keeps its server-rendered content when the provider is slow or
unavailable.

Sigastra requires a visible do-follow attribution link. The integration requests
excerpt mode and never republishes the provider's full article, so the provider
canonical tag is not required.

## Article fields

- title, sign and period
- update date or date range
- short overview
- concern sections such as Love & Relationships, Career & Work, Health & Energy,
  and What to Focus On when the provider supplies them
- source label and link

All provider text is treated as plain text. HTML is not accepted from the API.

## Half-yearly handling

No reliable free provider reviewed on 30 August 2026 supplies a half-yearly
article feed. The theme therefore continues to render the reviewed Shopify copy
for this period. Do not generate or relabel it automatically without a reviewed
source.

The next safe step is to add a server-side LLM provider with strict JSON schema,
editorial checks, and a stored approval state. A generation key must stay in
Vercel environment variables; it must never be placed in the Shopify theme.

## LLM generation + store (added 2026-08-30)

A server-side generator now covers all four periods, including the half-yearly
gap no free feed supplies.

- `lib/horoscope-llm.js` — builds a strict, schema-locked prompt, calls the
  configured provider (`HOROSCOPE_LLM_PROVIDER` anthropic|openai|nvidia; nvidia =
  any OpenAI-compatible gateway such as `https://integrate.api.nvidia.com/v1`,
  base URL via `HOROSCOPE_LLM_BASE_URL`, key `NVIDIA_API_KEY`, model via
  `HOROSCOPE_LLM_MODEL`; temperature/top_p/seed, `HOROSCOPE_LLM_JSON_MODE`, and a
  `chat_template_kwargs.thinking=false` toggle are env-driven), parses JSON
  (with fence/comment/trailing-comma repair), and validates every field: required.
  Verified working with `nvidia/nemotron-3.5-lightning-30b-a3b` +
  `HOROSCOPE_LLM_JSON_MODE=1` (full 11-section article, ~60–130s/sign, may need a
  retry). The `deepseek-ai/deepseek-v4-*` models on this endpoint hang and are
  unusable. Fields checked include:
  concern sections present, no truncated sentences, no repeated paragraphs, and
  a banned-phrase scan that rejects medical / legal / financial certainty.
  Timeouts and retries are configurable; transient 429/5xx are retried.
- `horoscope-schema.sql` — `horoscope_content` table keyed unique on
  `(sign, period, period_start)`, with status `draft|scheduled|published|
  failed|archived`, version, provider/model, SEO fields, and generation
  metadata. RLS on, service-role only.
- `lib/horoscope-store.js` — Asia/Kolkata period math (daily / weekly Mon–Sun /
  calendar month / Jan–Jun & Jul–Dec) plus read/upsert helpers.
- `api/horoscope-generate.js` — auth via `x-admin-key` (manual) or Vercel Cron
  `Authorization: Bearer $CRON_SECRET`. Idempotent (skips a slot that already
  has a draft/published row unless `force=1`), records failures as a `failed`
  row for monitoring, and honours `HOROSCOPE_AUTOPUBLISH` (draft-review by
  default). Cron entries in `vercel.json` schedule daily/weekly/monthly/half-
  yearly generation just before each window opens (schedules are UTC, tuned for
  IST).
- `api/horoscope.js` now serves a **published** store row first (all periods),
  falling back to the Sigastra excerpt, then to the theme's server-rendered
  copy — so a generation failure never blanks a page.

Why LLM over a paid API: no reviewed free provider supplies half-yearly, and the
required article depth (Career, Business, Money, Love, Marriage, Health,
Education, Travel, Opportunities, remedies, closing) exceeds what the free feeds
return. The LLM path produces the full schema for every sign and period, is
model-swappable via env, and stores editable, republishable content we own.

Deploy checklist: run both SQL files in Supabase, set the env vars from
`.env.example`, deploy, then either wait for cron or call
`GET /api/horoscope-generate?period=daily` with the `x-admin-key` header to
seed content. Cost note: a full period run is 12 LLM calls; the function uses
`maxDuration: 300` (Vercel Pro). On Hobby, call it per sign
(`&sign=aries`) — the endpoint is idempotent, so repeated runs fill gaps.

## Source review

- Sigastra: daily, weekly and monthly; free commercial use with attribution.
- API Ninjas: daily only; free tier does not permit commercial use.
- Prokerala: daily categories are available, but the free monthly credit pool is
  not sufficient for twelve detailed sign articles every day.
- VedAstro: useful calculation API, but it does not supply the required generic
  period articles.
- AstrologyAPI and similar complete feeds: paid.

Horoscopes are general guidance for a whole sign. They are not personal birth
chart readings and must not replace medical, legal, financial or mental-health
advice.
