# Handoff: at the door her light breathes, and opens when you're let in, attempt 1

Goal and attempt: GUEST-LIGHT-OPENS (`docs/plans/guest-light-opens.md`; Luis 2026-11-28, «Both, 2 first»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/guest-light-opens` from
`ui/guest-wait-says-more` `de84f0596` (#582), stacked on it.
Changed files:
- the light: `shape.ts`, `shader.ts`, `renderer.ts`, `engine.ts`, `SophiaLight.tsx`, and their tests;
- `SignIn.tsx` (`ScreenLight.waiting`);
- `JoinFlow.tsx`;
- `access-view.ts` and its test;
- `join.spec.ts`;
- the note and this record.

Studio only.

## Outcome

While a guest waits, her light breathes deeper and slower: 9 % every 9 s, instead of 3.5 % every 7.4 s. Let in, the
same screen holds 1.6 s while the light forms Umbral, then the room. With less motion asked for, neither moves, and
the room comes at once.

## Evidence

- Fixtures, dark, at 1280 × 800:
  - the halo's reach breathes 216–272 px;
  - the worst text contrast over the breath is 5.57 : 1 (the label).
- The let-in was seen in dark at 1280 × 800 and 390 × 844, and in light at 1280 × 800:
  - the mark forms;
  - then «Join the room».
- Unit tests pass 112/112 in light, access and glow. Each new rule was seen failing under its mutant.
- Format, types and lint are clean.

## Remaining obligations

- Stacked on #582. Retarget to `main` once #582 merges.
- CI is the record for the spec (the Playwright guard refuses while Opera is open).
- Direction 3, her own tail to the edges, was added at Luis's «A, her own tail». While waiting, the edges go from 4–6 to
  22 and the corners from 4 to 16–19 (blue). The worst text contrast is 5.39 : 1. A first shape that lit the corners
  more than the haze was measured and replaced.
