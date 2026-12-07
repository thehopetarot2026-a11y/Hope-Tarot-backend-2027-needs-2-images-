# Fortune Report — product foundation (Phase 1)

Built from `fortune_report_product_blueprint.docx` (25 Aug 2026). This folder holds the
**content foundation** the whole product depends on. Target deliverable: a personalized
**A4-portrait PDF, 28–32 pages**, in two layers — a 5–7 min Quick Read (the answer) and a
20–30 min Full Guidance (the explanation). The decisive product difference is **synthesis**:
we interpret how a customer's numbers *interact*, not each number in isolation.

## What is here (Phase 1 — done)

| File | Role |
|---|---|
| `CALCULATION-CONVENTIONS.md` | Single source of truth for every number rule. Reuses `backend/lib/numerology.js` so paid report and free calculators can never disagree. Resolves the master-number inconsistency in the library. |
| `schema/report-schema.json` | The 30-page architecture: per-page section, content, best visual, word cap. Plus word budgets, content mix (25/45/20/10), action categories and appendix policy. |
| `schema/personalization.json` | Customer inputs (required / recommended / optional astrology), the 7 personalization layers, and the personalization acceptance test. |
| `content/base-numbers.json` | Base interpretation modules for numbers 1–9 in the new short format (6 fields each) + 5 axis tags per number + master-number notes. |
| `content/life-domains.json` | Career / money / relationship / well-being modules per number 1–9 (blueprint §10.4–10.7). |
| `content/remedies.json` | Remedy library ranked by impact/effort, 5 categories, free alternative for every paid item (§10.11). |
| `content/timing.json` | Personal-Year themes + do/don't, month→action-category map, best/caution window logic (§10.10). |
| `content/observations.json` | Observation library with signal triggers; the report selects 8–12 and repeats the top 5 (§11). |
| `rules/combination-rules.json` | The synthesis engine spec: numeric harmony overlay, 5 interpretation axes with reinforcement + tension + resolution copy, central-tension selection, contradiction policy, confidence labels. Includes the blueprint's own 4×7 worked example. |
| `derive.js` | Full report builder: intake → all numbers, Lo Shu, synthesis, filtered life-domains, timing (Personal Year + 12-month heatmap + windows), selected observations, top 3–5 remedies. Emits a **structured** object, not final prose (Phase 2 keeps prose human-reviewed). Reproduces the blueprint 4×7 example from data. |
| `samples/arjun-mehta-fortune-report.md` | A full sample report (Mulank 4 · Bhagyank 7) authored on the engine's output — proves the whole pipeline produces a real, on-brief reading. |

Run it:

```bash
node backend/reports/fortune/derive.js 1988-04-04 "Arjun Mehta" career,money male
```

## Key decisions locked

- **Name system: Chaldean** (from the library). Printed on every report's method page.
- **Master numbers 11/22/33 preserved for name numbers, fully reduced for birth numbers.**
- **Personal Year runs on the Gregorian year boundary.**
- **No numeric probabilities** — only strong / moderate / exploratory confidence.
- **Every contradiction ships with a resolution + a "when each side appears" note.** Unexplained
  contradiction is the defect, not the contradiction.
- Delivery format: **A4 PDF** (renderer chosen in Phase 3).

## Phase 1 status: COMPLETE

Conventions, schema, personalization, base modules 1–9, life-domains, remedies, timing,
observations, the synthesis engine and a full authored sample are all in place and verified
(`node backend/test/smoke.js` still passes; the builder runs cleanly across varied profiles).

## Not done yet (next phases, from blueprint §15)

- **Phase 2:** author 10 manually reviewed reports across varied combos/ages/goals to surface
  repeated logic and weak assumptions. **Do not automate final prose yet.**
- **Design:** the 6 representative page templates (cover, snapshot, synthesis, Lo Shu, forecast,
  remedy) + component library + colour/type system (blueprint §8–9).
- **Phase 3:** HTML→PDF renderer, blind quality test.
- **Phase 4:** controlled beta (50–100 customers) with the tracked metrics.
- **Phase 5:** automate calculation + component selection + first-draft assembly; keep human
  review for synthesis, high-impact claims, contradictions, remedies and final QA.
- **Backend pipeline (from the site audit):** this foundation feeds the still-missing
  intake→paid→calculating→review→PDF→delivered pipeline. That pipeline (queue, PDF storage,
  delivery, status page) is the separate build tracked in `REPORT-UI-BACKEND-AUDIT-2026-08-25.md`.

## Trust facts supplied for report/site copy (verify before printing as fact)

500,000+ readings · 50,000+ paid clients · 70+ countries · 20+ years' experience ·
35,000+ reviews · practitioner credential: PhD in Spiritual Healing · Reiki Grandmaster.
Per the audit's safety rule, these go on the cover/trust and method pages only after the
business can substantiate them; the report body never leans on unverifiable counts.
