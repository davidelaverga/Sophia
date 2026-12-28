# SC1-SLIDES-01 independent visual and file review

Reviewed by a separate Codex reviewer. I inspected 1280 × 720 LibreOffice renders, read the fonts in the exported PDFs, compared the original and revised pixels, and checked the native packages against the fictional source records. I did not edit either deck.

| File | SHA-256 |
| --- | --- |
| Marlow live v2 | `29d7915847166817026d845d6a68ca5584b9e3601f65036414aeeb66a13064a1` |
| Marlow revision | `6e5ed8e120b4322eb7292908e5d27cfbba8bd78764f96ac6a25644a1599bda8c` |
| Calder Row v3 | `68d814767ad6b29c903f1d6d417ba08f9d48bc001b78b834b7d5dd29fcf3c806` |
| Calder Row revision | `74d9e501a445465e7ed2ce2dc54df885d398264b9321fdde5dec6a77a3640fbd` |

**Marlow.** The original cover title ran into both the film name and the lead under two fallback profiles. The revised title fits on two lines with Avenir Next, with Hiragino substitutes and with Frank Ruhl Hofshi and Linux Libertine. Only the native title box width and type size changed, from 780 to 810 canvas units and 76 to 55 pt. Slides 2–4 stayed pixel-identical under each profile, including the live edit on slide 4.

**Calder Row.** Without Avenir, the original branches count ended on top of FOX. The revised label clears FOX. The Fox and Swifts dots sit wholly inside their intended regions. On slide 5 the headline now matches the bars, and the larger caveat clears the bottom edge. Only slide 3 and 5 XML changed. All notes, the chart part and embedded workbook stayed byte-identical. All other pages matched their original pixels under each profile.

I traced the slide 5 chart relationship to its embedded workbook. Sheet1 B1 names the series Panes. A2:A5 and B2:B5 match the source, slide 4 table, chart cache and rendered bars for Fox 20, Branches 40, Swifts 24 and Stars 16. The axis starts at zero. Stars have the highest replacement share at 5/16 (31.25%). Branches have the highest replacement count at 6/40 (15%). The 100 panes comprise 40 stamped, 16 replacements and 44 unstamped originals.

**Limits.** No material collision or factual discrepancy remains in these renders. The smaller Marlow title leaves more open space. Calder slide 2 wraps the year onto a separate line with Hiragino, and slide 4 has dense table text. Davide should judge those details at viewing distance. Desktop PowerPoint unverified. This review covers the files and renders only. Davide retains the design decision.
