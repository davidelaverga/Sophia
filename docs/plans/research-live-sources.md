# Research: her sources, as she reads them

> 2026-12-21 · Luis · prototype · "¿Empiezo un prototipo local de las fuentes en vivo, con datos de ejemplo?" · "Sí, empieza"

## The gap

While Sophia researches, the card says how much of its allowance she has used: "3 of 8 reads · 2 of 5 searches", read every 15 s. What she is reading, what brought nothing and what she kept are recorded as they happen, and shown only once the report is out, on another screen.

## What changes

Under the live sources flag (`VITE_SOPHIA_LIVE_SOURCES=1`, off everywhere but the pilot's fixture page), the research card lists each search and each page, one row each, in the order they began.

| The step | Its row |
|---|---|
| a search under way | Searching "…" |
| a search done | Searched "…" · 5 results / Nothing found / No answer |
| a page being opened | Reading example.org |
| a page read | its title, a link · example.org, and "Read in part" when it was |
| a page that brought nothing | its site · The site refused it (403) / It didn't open |
| between steps, with a model call under way | Working through what she read / Thinking about the question |
| a step left open when the research ended | Not finished |

**A row never moves.** It fills in where it stands. A new one comes under the last.

**When it ends,** each page says "Cited" or "Not cited", once the report's own sources are read. The rows stand for 2.6 s, then fold into one line: "4 sources read · 3 cited · 1 didn't open". They don't fold while the pointer or the focus is on them. The line opens them again.

**A research that ended before the card was opened** shows "What she read"; its steps are read only when it is pressed.

**When the steps can't be read,** the card says she is still at work and what is missing, with "Try again". The words stay until a read brings them.

**No invented progress.** Every row is a record. The bar stays what it was: the allowance used.

**One change is not behind the flag:** the card keeps its question while its detail is read again. Before, it turned to "Research" for as long as that read took.

## Copy

Approved by Luis, 2026-12-21: the words above, "What she read", "No source read", "Loading what she read…", and those of a failed read.

Not in the list he approved, so still open: "Searching the web" and "Searched the web" (a search recorded without its words), "Reading a page" and "A page" (a page recorded without its address), and "Read: …" (heard by a screen reader only, before the last page's title).

## What it needs

The read is proposed: `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`, request 12.

## Out of scope

- The room's line and Home: they speak of the same task and are not touched.
- A page's text opened from its row; the report's Sources tab has it.
- The project's map, where these rows would light up beside their goal: Davide's decision.

## Checks

- **Units** (`read-trail-view.test.ts`): the words above, the order, what is cited and when it is said, the fold's line, and the reply's shape read strictly.
- **By hand** on the pilot's fixture page, scenes 12 and 13: the whole run, the failure and its return, a research that had ended, a 390 px width, reduced motion, the focus held on a row as it ends.
- **Not run:** a browser spec, a screen reader, the real API (there is none).
