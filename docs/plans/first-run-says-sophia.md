# The first run says what Sophia is

> 2026-11-28 · Luis: «What Sophia is», then «A, with those words». P2-12 of the independent evaluation
> (`evaluacion-2026-11-22/evaluacion-independiente.md`). Studio only; no API change. New words, Luis's.

## Seen (fixtures, on main 15b49462a)

- Home's first run (`home-first-run.md`) greets the person and asks three things. None of them says what Sophia is.
- Two other places already say it, in words Luis approved:
  - the sign-in: «Where your team and Sophia think together.» (`sign-in-lede.md`);
  - the guest door: «…is a room where people and Sophia think together».
- During the first run, her sentence under the greeting is empty: the place held one blank line.

## Change

Of two places drawn over the first run, Luis chose the first, with its words: under the greeting, on every step.

- While the first run shows, her sentence under the greeting (`.hw-says`, the place Home's own sentence takes)
  says «Sophia is an AI teammate. Each project is a room where your team and Sophia think together.»
- That covers every step, including a person who skips steps or ends the run with «Not now». When the run ends,
  Home's own sentence comes back.
- The words live in `FIRST_RUN.lede` (`first-run.ts`), with the other approved words, under test. `Welcome` gives
  them to the greeting while the first run is on screen.
- No new style: it is her sentence's own type, colour and place.

## Measured (fixtures, after)

| Theme | Size       | Line                     | Contrast | Under the greeting | To the step |
| ----- | ---------- | ------------------------ | -------- | ------------------ | ----------- |
| Dark  | 1280 × 800 | 460 × 48, two lines      | 7.54 : 1 | 22 px              | 48 px       |
| Dark  | 390 × 844  | 358 × 48, two lines      | 7.54 : 1 | 22 px              | 48 px       |
| Light | 1280 × 800 | 460 × 48, two lines      | 7.01 : 1 | 22 px              | 48 px       |
| Light | 390 × 844  | 358 × 48, two lines      | 7.01 : 1 | 22 px              | 48 px       |

- No horizontal scroll in any of them.
- The line is there on the name, how and project steps. After «Not now», Home says its own sentence again.
- The first step sits one line lower than before, where the blank held line was.

## Checks

- `first-run.test.ts`: the words, as approved.
- `home-first-run.spec.ts`: the line on the first and the last step, and gone once the run has ended (on reload).
  CI is the record (the Playwright guard refuses while Opera is open).
