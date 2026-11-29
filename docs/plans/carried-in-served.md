# Carried in from Personal, without the vision flag

> 2026-11-29 · Luis: «Ok eso es lo que quiero que se vea como el fixture y los que falta», then «The 4 Studio pieces».
> Studio only. One of four pieces the demo shows that the API already serves; the fourth (following a presenter's
> resync) is left: «Show everyone» needs `GET`/`PUT /rooms/{id}/focus`, which no route serves.

## Change

- Knowledge (`ProjectShell.tsx`) mounts `CarriedIn` always, not only under `VISION`. It reads the served project list
  (`GET /api/v1/projects`, each project's `releases`), as Personal's Work does.
- Nothing else changes: its words and states are the ones built under the flag (`project-carried-in.md`).

## Words now shown without the vision flag

Already in the code and the fixtures, never in a build without the flag: «Carried in from Personal», «Reading what was carried in…», «You, from your Personal · …», «…, from their Personal · …», «Nothing carried in yet. A member can carry notes from their Personal.», «What was carried in can’t be read now.», «This may be out of date.», «What was carried in can’t be listed here: this project isn’t in your list’s read.». No new words.

## Checks

- `features/artifacts/carried-in-served.test.ts`: Knowledge mounts it without the flag; it reads the served project list.
- The browser checks written with the piece under the flag still hold (the fixture pages set it).

## Live (local stack, real API)

- After two notes were carried from Personal, the project's Knowledge showed «Carried in from Personal», both notes, each
  «You, from your Personal · Nov 29».

## Measured

Measured on the local stack (`sophia-all-on`, main plus the three pieces, rehearsal runtime, real API), text against its
own background, CSS transitions finished first (a background tab leaves them halfway: a first light reading at 390 px
said 1.09 : 1 from a colour still on its way).

| Size     | Theme | Lowest (who and when) | Heading  | Overflow |
| -------- | ----- | --------------------- | -------- | -------- |
| 1280×800 | dark  | 7.54 : 1              | 9.84 : 1 | 0        |
| 1280×800 | light | 7.01 : 1              | 6.71 : 1 | 0        |
| 390×844  | dark  | 7.54 : 1              | 9.84 : 1 | 0        |
| 390×844  | light | 7.01 : 1              | 6.71 : 1 | 0        |

## Left

- Production shows it once the Studio is released (issue #588); nothing on the API changes.
