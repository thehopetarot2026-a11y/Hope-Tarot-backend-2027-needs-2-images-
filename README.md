# TheHopeTarot Calculator API

Serverless calculator backend for the Shopify theme's free calculators.

The project also provides `GET /api/horoscope?period=daily&sign=aries`.
It accepts no personal data and returns licensed, attributed article excerpts
for daily, weekly and monthly pages. Shopify copy remains the fallback.

Every calculator requires `name`, `dob` (`YYYY-MM-DD`), and `phone`. The Baby
Name Generator requires `phone`, but intentionally omits `name` and `dob`.

- `POST /api/calc` body `{ "tool": "<id>", "inputs": {...} }` → `{ ok, tool, result }`.
- Numerology tools compute from `lib/numerology.js`; Vedic tools from `lib/astro.js` (VSOP87/ELP + Lahiri ayanamsa) via `lib/calculators.js`.
- CORS-open (public, no secrets). See `CALCULATORS-SPEC.md` in repo root for formulas/sources.
