# Kundli Matching calculation method

Last reviewed: 2026-08-30

## Purpose

The `matchMaking` calculator returns a concise Ashtakoota (Guna Milan) result. It is a traditional astrology calculation for reflection and is not a scientific assessment or a prediction that a relationship will succeed.

## Required inputs

- First person's name, date of birth, traditional scoring role, and supported birth city
- Partner's name, date of birth, and supported birth city
- Phone or WhatsApp number for the site's required contact workflow
- Birth time for each person is optional

The role is required because Varna, Vashya, and Gana use bride/groom-oriented tables. The UI asks whether the first person is the bride or groom and infers the partner's role.

## Time and place assumptions

- Supported cities map to latitude, longitude, and an IANA timezone identifier.
- Exact local birth times are converted to UTC using the IANA timezone rules that applied on the birth date, including historical daylight-saving changes where the runtime has data.
- If a birth time is missing, 12:00 noon local time is used and `meta.approx` is returned as `true`.
- Manglik matching is returned only when both birth times and both supported places are available.
- Unsupported cities return a validation error. The calculator must not silently substitute a generic location.

## Astronomical basis

- Tropical planetary positions: `astronomia` VSOP87/ELP calculations
- Sidereal conversion: the project's Lahiri ayanamsa implementation
- Moon sign: sidereal Moon longitude divided into 12 signs
- Nakshatra: sidereal Moon longitude divided into 27 equal portions
- Vashya split: Moon degree within the sign distinguishes the two halves of Sagittarius and Capricorn

## Eight kootas

The maximum is 36 points: Varna 1, Vashya 2, Tara 3, Yoni 4, Graha Maitri 5, Gana 6, Bhakoot 7, and Nadi 8.

1. **Varna:** Moon-sign Varna rank. The groom scores 1 when his rank is equal to or higher than the bride's; otherwise 0.
2. **Vashya:** Bride row and groom column in the documented five-group table. Sagittarius and Capricorn use half-sign groups.
3. **Tara:** Count Nakshatras in both directions. Remainders 3, 5, and 7 score 0 in that direction; other remainders score 1.5.
4. **Yoni:** Map each Nakshatra to one of 14 animals and use the documented 14 by 14 score table.
5. **Graha Maitri:** Use the documented natural-friendship table for both Moon-sign lords.
6. **Gana:** Bride row and groom column in the documented Deva, Manushya, and Rakshasa table.
7. **Bhakoot:** Moon-sign relationships 2/12, 5/9, and 6/8 score 0; the remaining relationships score 7. No undocumented cancellation is applied.
8. **Nadi:** The same Nadi scores 0; different Nadis score 8.

## Output

- Total score and interpretation band
- Eight individual koota scores and their maximums
- Both Moon signs and Nakshatras
- Nadi and Bhakoot flags
- Manglik comparison when both exact times are available
- `meta.approx` and the selected traditional role

The result must state that Guna Milan is one traditional input and must not be used as a guarantee or as the sole basis for a relationship decision.

## Reference sources

- Future Samachar, *Horoscope Matching*, matching tables on pages 119–121: https://www.futuresamachar.com/download/horoscope-matching-325.pdf
- Prokerala, sample Guna Milan report and result presentation: https://api.prokerala.com/reports/sample/guna-milan-en.pdf
- IANA Time Zone Database: https://www.iana.org/time-zones
- `astronomia` project documentation: https://github.com/commenthol/astronomia

