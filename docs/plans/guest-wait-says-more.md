# The guest's wait says more

> 2026-11-28 · Luis: «Lobby and door», then, over the light and dark captures and a drawn proposal, «Build all of
> it». The guest's half of P2-13 of the independent evaluation (`evaluacion-2026-11-22/evaluacion-independiente.md`).
> Studio only; no API change. New words, Luis's.

## Seen (fixtures, on main 15b49462a)

- The wait said «Keep this tab open: it changes the moment someone lets you in.» and nothing more, however long it
  lasted. After its 400 ms entrance, nothing on the screen moved.
- The guest reads only its own entry (`InvitationPreview`, `LobbyEntry`). It can't know who is in the room, and
  nothing tells every host of a knock. The chime and the hidden-tab notification reach only members with the project
  open. So «Nobody is in the room right now; we've told the hosts» could not be said truthfully. What is always true:
  the project's members see the knock when they open it.
- The session's start was the smallest text on the screen: 12 px, in the faintest ink.
- «Stop waiting», the one control, was an underlined link, 80 × 24 px.

## Change

- **How long.** From a minute on, a label over the title, as Home's date sits over its greeting: «Waiting · 2 min».
  It moves each minute and is not announced. It is set in the second ink, not Home's third: in the light's halo the
  third measured 4.25 : 1.
- **No answer.** From two minutes without an answer: «No answer yet. Members see your knock when they open the
  project.»
- **The session line** («Pilot review · 19:21 – 20:06 · starts in 4 min») is at the text's size, 14 px. «Today» is
  dropped beside the hours; another day keeps its name. «starts in…» is set in the text's ink. The same line serves
  the door's three screens: the name, the wait and a member's invitation.
- **The project** is in the text's ink, at weight 500, without quotes.
- **Stop waiting** is the kit's press (`Button kind="pill"`): 32 px tall, 40 px on a phone.
- The words come from pure functions in `access-view.ts`, with tests: `waitWords` (how long, and the no-answer
  line) and `sessionNote` (the session's line). `Centered` takes a label over the title (`above`), read before it.

Home's «At the door» (the hosts' half of P2-13) needs no Studio change. Home's «What needs you» has a guest row («Let
in»), and it reads `GET /api/v1/me/needs`, which the API serves (`apps/api/src/routes/needs.ts`, A15; the contract's
`contract_only` mark is stale). It shows where the build sets `VITE_SOPHIA_ATTENTION=1` (or the vision flag).

Correction, 2026-11-29: this note first said the route was the API's still to serve. It was measured on the local stack
with every feature on: a guest's knock reached Home as «Ana Ruiz · Waiting 1 min · Let in». See
`guest-wait-one-word.md` for how that row now says the wait.

## Measured (fixtures, after, with a knock 2 min old)

The text over the light is measured against the light's own pixels (WebGL `readPixels`, the worst of six points
under each line).

| Theme | Size       | Label   | Body    | No-answer | Session | Lines (body · no-answer · session) | Button   |
| ----- | ---------- | ------- | ------- | --------- | ------- | ---------------------------------- | -------- |
| Dark  | 1280 × 800 | 6.92:1  | 7.47:1  | 7.52:1    | 7.53:1  | 2 · 2 · 1                          | 107 × 32 |
| Dark  | 390 × 844  | 7.03:1  | 7.55:1  | 7.56:1    | 7.57:1  | 2 · 2 · 1                          | 107 × 40 |
| Light | 1280 × 800 | 7.01:1  | 7.01:1  | 7.01:1    | 7.01:1  | 2 · 2 · 1                          | 107 × 32 |
| Light | 390 × 844  | 7.01:1  | 7.01:1  | 7.01:1    | 7.01:1  | 2 · 2 · 1                          | 107 × 40 |

- The project and «starts in…» measure at least 16 : 1.
- There is no horizontal scroll at any size.
- At 1280 × 800 the block ends at 722 of 800 px. On a phone it ends at 536 of 844 px.

## Checks

- `access-view.test.ts`:
  - how long, only from a minute on;
  - the no-answer line, only from two minutes;
  - nothing for a time that can't be read;
  - the session line without «Today».
  - Each rule was seen failing under its mutant.
- `join.spec.ts` (a page clock):
  - no label and no line at first;
  - «Waiting · 1 min» after a minute;
  - «Waiting · 2 min» and the line after two;
  - the label read before the title;
  - the project in its ink;
  - Stop waiting as the kit's press;
  - the session line without «Today».
  - CI is the record (the Playwright guard refuses while Opera is open).
