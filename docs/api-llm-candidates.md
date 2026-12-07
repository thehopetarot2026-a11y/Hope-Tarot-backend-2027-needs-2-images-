# API / LLM enhancement candidates (deferred)

This document lists calculators and reports that could later benefit from a
reliable third-party API or from LLM-generated **interpretation**. It is
planning only — nothing here is implemented as part of the current repair pass.

## Ground rules (must hold for any future work)

- **Calculations stay deterministic.** Planet positions, zodiac signs (sidereal
  via Lahiri in `backend/lib/astro.js`), Nakshatras, Dasha dates, numerology
  reductions, and Guna Milan totals must come from validated calculation code or
  a suitable ephemeris/astronomy API — never from an LLM.
- **An LLM may only explain already-verified results** in plain language. It must
  not decide, invent, or adjust any underlying number, sign, date, or score.
- **No new paid dependency** and **no broad LLM replacement** of existing
  arithmetic is to be introduced without explicit sign-off.

## Candidates

| Tool / report | Today | Candidate enhancement | Calc or interpretation? |
|---|---|---|---|
| Predictive Personality | Returns Moon-sign traits only | Blend verified Moon sign + Ascendant + Moolank/Bhagyank into one profile; LLM writes the narrative from those verified inputs | Interpretation (inputs stay computed) |
| Sade Sati | Current status + phase, no dates | Compute Saturn's transit ingress/egress dates from the ephemeris to show approximate start/end dates | **Calculation** (deterministic, ephemeris) |
| Memorable Period (Dasha) | Mahadasha current + next | Add Antardasha (sub-period) breakdown from the Vimshottari sequence | **Calculation** (deterministic) |
| Lagna Navamsa | D1 + D9 Ascendant signs (text) | Render actual D1 and D9 chart diagrams like the Kundli visual | Calculation/visual |
| Baby Name Generator | Unavailable (no catalogue) | Connect a reviewed name catalogue with filters (letter, Rashi, gender, religion) | Data (catalogue), not LLM |
| Kundli | Chart + Dasha + doshas | LLM plain-language explanation of the already-computed chart | Interpretation |
| Horoscopes (daily/weekly/…) | Live Sigastra API per sign/period | Optional LLM pass to localise tone; keep the source forecast + date | Interpretation |

## Notes

- The horoscope system already sources per-sign content from
  `https://api.thehopetarot.org/api/horoscope` (distinct content per sign,
  verified 2026-09-02), so its main gap is presentation, not data.
- Sade Sati and Memorable Period enhancements are **calculation** work
  (ephemeris / Vimshottari), not LLM work — they must remain reproducible.
