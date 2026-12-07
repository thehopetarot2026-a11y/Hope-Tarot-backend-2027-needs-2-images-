# Fortune Report — calculation conventions

Version 1.0 · 27 August 2026

This document declares every calculation convention the Fortune Report uses. It is the
single source of truth referenced by the QA calculation checklist (blueprint §13.1). No
report may be produced with a convention that is not stated here. Where a numerologist
could reasonably choose a different rule, the choice we made is recorded with the reason.

All calculations reuse `backend/lib/numerology.js` so the paid report and the free
calculators can never disagree on a number. Any change here must change that library and
its fixtures together.

## 1. Name system

- **System: Chaldean.** Letter values follow the `CHALD` map in `numerology.js`
  (A/I/J/Q/Y=1, B/K/R=2, C/G/L/S=3, D/M/T=4, E/H/N/X=5, U/V/W=6, O/Z=7, F/P=8; 9 is
  never assigned, per Chaldean tradition).
- The name system **must be printed on the method page** of every report so the reader can
  reproduce the result. Reports never silently mix Chaldean and Pythagorean values.

## 2. Reduction and master numbers

- `red(n)` repeatedly sums digits until a single digit 1–9.
- **Birth numbers (Mulank, Bhagyank) are always fully reduced to 1–9.** Master numbers are
  *not* preserved for birth numbers.
- **Name numbers (Name/Destiny, Soul Urge, Personality) preserve master numbers 11, 22 and
  33.** When a master number appears it is shown as `11/2`, `22/4`, `33/6` and interpreted
  using the base digit's module plus the master-number note. Reason: master numbers carry
  meaning in name analysis but create false precision when forced onto a birth day.
- This convention resolves the existing inconsistency in `numerology.js`, where the
  `numerology` tool reduced name numbers fully while `nameNumerology` preserved masters.
  **The report follows the master-preserving rule for all name-derived numbers.**

## 3. Core birth numbers

| Number | Also called | Definition | Range |
|---|---|---|---|
| Mulank | Moolank, Psychic, Root | `red(day of birth)` | 1–9 |
| Bhagyank | Destiny (birth), Life Path | `red(sum of all DOB digits)` | 1–9 |

- DOB is stored and computed in ISO `YYYY-MM-DD`. The intake form must capture an
  unambiguous date; `DD/MM` vs `MM/DD` confusion is a calculation-QA failure.

## 4. Name-derived numbers

| Number | Definition | Master preserved |
|---|---|---|
| Name Number (Destiny by name) | `red(Chaldean sum of full current name)` | yes |
| Soul Urge | `red(Chaldean sum of vowels only)` | yes |
| Personality | `red(Chaldean sum of consonants only)` | yes |

- Vowels are A, E, I, O, U. Y is treated as a **consonant** (never as a vowel) for Soul
  Urge / Personality splitting, matching the library. This must stay consistent across all
  reports.
- Both the **current name** and the **birth name (if different)** are calculated. The report
  interprets the current name as the active/projected identity and notes divergence from the
  birth name when the two disagree by more than one reduction step.

## 5. Kua (Gua) number

- Feng-Shui standard, per `kua()` in the library: `yearDigit = red(last two digits of birth
  year)`; era rule differs before/after year 2000; gender rule differs male/female; a raw
  result of 5 maps to **2 for male, 8 for female**.
- Kua **requires a declared gender input** because the male/female formulas differ. If the
  buyer declines to state one, the compass/direction page is omitted rather than guessed.

## 6. Personal Year and Personal Month

- **Personal Year** = `red( red(day) + red(month) + red(digitSum(target year)) )`.
- The 9-year cycle runs on the **Gregorian calendar year** (1 January boundary), not the
  birthday-to-birthday convention. This is stated on the forecast page so the reader knows
  which boundary applies.
- **Personal Month** = `red( personalYear + calendarMonthNumber )`. Used to build the
  12-month heatmap and quarterly pages.
- Personal Year and Personal Month always use this single documented convention (QA §13.1).

## 7. Lo Shu / Fortune Grid

- Built from the digits of the full DOB, **excluding every 0** (0 has no cell in the classic
  3×3 Lo Shu square).
- A digit is **present** if it appears at least once, **repeated** if it appears more than
  once, **missing/development area** if it does not appear.
- The grid page highlights only meaningful cells; the synthesis page selects the **three**
  most relevant observations rather than describing all nine digits (blueprint §10.8).

## 8. Success number

- `red(Mulank + Bhagyank + Name Number)`, per `successNumber()`. Fully reduced to 1–9.
- Labelled as a derived/secondary indicator, never as a guarantee of success.

## 9. Confidence labels (no fake probabilities)

Every interpretation carries one of three strengths. We never print a numeric probability.

| Label | Rule |
|---|---|
| **Strong pattern** | three or more independent signals point the same way |
| **Moderate pattern** | two signals agree, or one major signal is partially modified |
| **Exploratory pattern** | one signal suggests a possibility; presented as a reflection prompt |

A "signal" is a distinct calculated input (Mulank, Bhagyank, a name number, a Kua, a
repeated Lo Shu digit, a Personal-Year value). Two readings of the *same* number are one
signal, not two.

## 10. Planet, colour, day, friendship tables

- Ruling planet, lucky/unlucky colour, lucky day and the friend/neutral/enemy number
  partitions are taken **verbatim** from `numerology.js` (`PLANET`, `COLOR`, `UNLUCKY`,
  `DAY`, `FRIEND`, `NEUTRAL`, `ENEMY`). These derive from the classical
  Naisargika-Maitri planetary friendship table with Rahu(4)≈Saturn-like and Ketu(7)≈
  Mars-like. Each row partitions 1–9 exactly once.

## 11. Things this report will NOT invent

Carried from the website audit. The Fortune Report must not present as fact:

- exact birth-time or birthplace-dependent astrology unless the buyer supplies exact time
  and place (numerology core needs neither; the optional astrology hybrid does);
- any "lucky bank", security, loan or investment product recommendation;
- a medical claim, cure, or instruction to delay/replace professional care;
- a deterministic verdict to marry, separate, or end a business relationship;
- a compatibility percentage clamped into a flattering range (the free Love calculator's
  35–99% clamp is **not** used anywhere in the paid report).

Where a signal is weak or a required input is missing, the affected page is narrowed or
omitted and the omission is stated — never filled with a default guess.
