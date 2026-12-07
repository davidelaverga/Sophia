# Handoff: one name for each thing, attempt 1

Goal and attempt: P2-15 of the 2026-11-22 independent review (`docs/plans/one-name-each.md`), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/one-name-each` from `origin/main`
`93ae706b9`.
Changed files: `mission-view.ts`, `MissionPanel.tsx`, `ProjectContext.tsx`, `goals-glance.ts` and their unit tests;
three e2e specs (`room`, `app-auth`, `direction-who-accepts`); the plan note and this handoff.

## Outcome

- Four words: Brief, Goal, Task, Plan. The Brief opens with «What this project is for, and what the team has noted.
  Sophia reads it too.»; its statement is «Add/Edit/Save brief», «Proposed brief». «Direction» is left to Explore.
- A note's kind `outcome` reads «Result», so it no longer sits beside a goal's «Outcome».
- A goal at rest is «Held» in the Goals summary, its row and its sheet («1 held · 1 stopped»).

## Evidence

- Unit tests: the four changed suites, 76 of 76; the Studio's whole suite 2750 of 2752 (the two known Windows-only path
  tests, `attention.test.ts` and `browser-imports.test.ts`).
- `pnpm format:check`, `pnpm lint` and `pnpm typecheck` clean.
- Measured on the fixtures (`localhost:5181`), headless at 2×: the Brief's line is 4.97:1 in dark and 5.06:1 in light,
  at 1280×800 and 390×844, no horizontal overflow; Goals reads «1 held», row and sheet «Held», in both themes.

## Not run here

- The Playwright specs: Opera was open (machine guard). CI runs them.

## Remaining obligations

- None. Luis approved the new English with option A on 2026-12-07 («A»), shown as drawn: the line above, «Edit brief»,
  «Proposed brief», «Held», «Result». «Add brief», «Save brief», «No brief accepted yet.», «A new brief: decided in the
  Brief panel.» and «The brief changed since» are the same swap of «direction» for «brief» in the existing sentences.
