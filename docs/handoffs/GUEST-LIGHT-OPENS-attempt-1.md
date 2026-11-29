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

While a guest waits, her light breathes deeper and slower: 6 % every 9 s, instead of 3.5 % every 7.4 s. Let in, the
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
- Direction 3, her light's tail to the edges, was built and taken out at Luis's word: the halo was too large, and the
  tail left a flat 19–21/255 band (banding) and lifted the haze's blotches. The breath went from 9 % to 6 %. Measured
  after: the profile falls to 6/255 with no rise, the longest flat step is 11 px, and the worst text contrast is
  5.45 : 1.
