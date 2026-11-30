# The carry package, without the vision flag

> 2026-11-29 · Luis: «Ok eso es lo que quiero que se vea como el fixture y los que falta», then «The 4 Studio pieces».
> Studio only. One of four pieces the demo shows that the API already serves; the fourth (following a presenter's
> resync) is left: «Show everyone» needs `GET`/`PUT /rooms/{id}/focus`, which no route serves.

## Change

- `PersonalSpace.tsx` hands the notes panel the package's writes always, not only under `VISION`. Its writes are the
  served ones: `POST /api/v1/personal/notes/{id}/carry` and `POST /api/v1/personal/releases/{id}/take-back`, one per
  note, as the single Carry already does.
- Nothing else changes: the package, its words and its checks are the ones built under the flag
  (`personal-carry-package.md`).

## Words now shown without the vision flag

Already in the code and the fixtures, never in a build without the flag: «Review what to carry», «Carry only what you choose», «The team will receive», «Stays here: this conversation, and every note you leave out.», «A selected copy, as yours. Not access to your space.», «Carry N notes to …», «Carried N notes to …», «Take back». No new words.

## Checks

- `features/personal/carry-package-served.test.ts`: the space no longer reads the flag and hands the package its writes; the writes are the served paths.
- The browser checks written with the piece under the flag still hold (the fixture pages set it).

## Live (local stack, real API)

- Two notes written in Personal; «Review what to carry» showed; both chosen and carried to the project: «Carried 2 notes
  to Sophia founder project (dev). Your team sees them as yours, exactly as written.» The project's Knowledge then
  listed both (with the next piece).

## Measured

Measured on the local stack (`sophia-all-on`, main plus the three pieces, rehearsal runtime, real API), text against its
own background, CSS transitions finished first (a background tab leaves them halfway: a first light reading at 390 px
said 1.09 : 1 from a colour still on its way).

| Size     | Theme | «Review what to carry» | Package, lowest | Overflow |
| -------- | ----- | ---------------------- | --------------- | -------- |
| 1280×800 | dark  | 7.54 : 1               | 4.97 : 1        | 0        |
| 1280×800 | light | 7.01 : 1               | 4.60 : 1        | 0        |
| 390×844  | dark  | 7.46 : 1               | 4.96 : 1        | 0        |
| 390×844  | light | 7.11 : 1               | 4.64 : 1        | 0        |

## Left

- Production shows it once the Studio is released (issue #588); nothing on the API changes.
