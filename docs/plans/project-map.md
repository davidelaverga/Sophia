# The project as a map

> 2026-12-21 · Luis · prototype · "Sigue mejorando y llevando más a ese UI de Truffle, que sea así bien clean y dinámico… sea ambicioso, no te limites por reglas del repo"

## The gap

A project is five lists: goals, tasks, reports, sources, updates. Nothing shows how they belong together, how far each goal is, or where Sophia is working. A person joins them in their head.

## What changes

Under the map flag (`VITE_SOPHIA_MAP=1`, off everywhere but the pilot's fixture page) a project has one more view, **Map**. The other views are as they were.

**An island is a goal.** Its coast is drawn by what stands on it: its work on one side, what came of it on the other. A goal with more in it is bigger land. Reports with no goal stand on an island of their own.

**A piece never moves.** Each takes its place from its order and its goal, so a new one takes the next place and the others stay. The land grows under it.

**Warm is only what waits on you.** One button goes from one to the next, and a decision is answered beside the map, where it stays with its result.

| Where the person is | What they see |
|---|---|
| all of it | goals by name, how far each is, what waits on them; a piece says its name under the pointer |
| in a goal | what the goal is for, each task and who has it, each report and its date |
| on a piece | the piece, what is near it, and its detail in a panel: under way, the decision, or what the report answers and rests on |

**How they move.** A press goes in; Esc, the path and Back come out, with the focus where it was. The arrows go to the nearest piece. The wheel, a drag or two fingers move by hand; "See the whole map" brings it back. Each place has an address. "As a list" says the same in rows.

**One field.** Its words light up what they find and the map goes there. A question can be asked from it, about the goal one is in, or about the project.

**Her research happens on the map** (it needs the live steps of `research-live-sources.md`):

1. A sheet appears where the report will stand.
2. The project's own reports she reads light up where they are, and a thread runs from each to the sheet.
3. Each page she opens takes a place around the sheet; one that didn't open says so.
4. While she writes, the camera steps back to show what she used.
5. The sheet becomes the report, in place. What it cites stays; the rest leaves. The panel turns into the report.

**A question that doesn't go** keeps its words in the field and says why, with "Try again". After no reply the same key goes again, so it is never asked twice.

**No invented progress.** Every piece, thread and page is a record. Pages have no place on the map of their own: they stand around the report they belong to.

## What it touches of what was decided

- The pilot's design direction leaves out "any spatial zoom or pan" (`docs/missions/2026-12-16-violet-pilot/02_DESIGN_DIRECTION.md`). This is that. **It needs Davide's yes** before it is more than a prototype.
- It lives in `src/features/map/`, outside `src/next/`, whose size limit is already passed. Its sheet reads the pilot's tokens and `map-tokens.css`, and `src/next/theme/guards.test.ts` holds it to the same rule.

## What the API has to serve

Requests 12 and 13 in `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`. Without them the map draws goals, tasks, reports and sources, and decisions are answered; nobody asks from it, and her reading isn't seen on it.

## Copy

Open, for Luis: "Find, or ask Sophia", "Ask Sophia about …", "Go to it", "2 wait on you", "Next one for you", "See the whole map", "As a list", "As a map", "Outside any goal", "Waits on you", "Answers", "Rests on 5 sources", "From the project", "Sophia is researching", "Nothing was asked.", "Sophia didn't answer, so it isn't known whether she took it.", "The tasks couldn't be read, so they're not on the map.", "Goals, and what Sophia makes for them, will be drawn here."

## Not checked

A screen reader, a phone in the hand, a real API, reduced motion by eye (the rule is in the sheet and in the camera), Playwright.
