# Handoff: the project title folds, never goes, attempt 1

Goal and attempt: HEADER-TITLE-STAYS (`docs/plans/header-title-stays.md`; Luis 2026-11-29, «Yes, fix both»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/header-room-pill-fits` from `origin/main`
`616f02d81`.
Changed files: `theme.css`, `widths.spec.ts`, the note and this record. Studio only, CSS only.

## Outcome

At 901 px and up the project title keeps a 10ch floor. With the room's dock in the header, it folds to its first
letters and an ellipsis instead of 0 px. The views' row scrolls with its fades instead.

## Evidence

- Fixture, in the call, on Updates, at 901, 1024, 1180, 1241 and 1280 px:
  - the title is 87 to 117 px;
  - the header doesn't overflow;
  - the current view is clear.
  - At 1241 and up the seven views stand whole, as before.
- Light at 1024: the words are 69 px, at 16.09 : 1.
- Before the change: 0 px at 1024.

## Remaining obligations

- CI is the record for the spec (the Playwright guard refuses while Opera is open).
- CI on 6b59cc4f7 failed `type-rem-fit.spec.ts` at 150 % on Work and Goals: the page was 45 px past the window, because
  the 10ch floor grows with the text and the views keep their width at 1241 px and up. The floor is now 72 px. Measured
  in the fixture at 1280 and 1024, at 100 %, 125 % and 150 %: no overflow. The same run's `signed-in-later.spec.ts:128`
  and `runtime-unit` (a media-bridge holder timing) failures also struck #582's first run and passed on its rerun: not
  this change.
