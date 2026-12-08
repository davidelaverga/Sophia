# Handoff: Google in a call, attempt 1

Goal and attempt: GOOGLE-IN-CALL (`docs/plans/google-in-call.md`; Luis 2026-12-08, «Ofrécelo»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/google-in-call` from `origin/main`
`79d4af24d`.
Changed files: Studio only.

- Code: `places-view.ts` (pure: `offeredWays`, `otherWaysNote`), `PlaceDialogs.tsx` (`OtherWays`).
- Tests: `places-view.test.ts`, `google-identity.test.ts`. The note and this record.

## Outcome

- In a call, the Unlock sheet offers Google's own button, which checks on the page.
- Providers that still leave the page (GitHub, Microsoft, or Google without a client id) wait for the call to end. The
  sheet names only those.
- In a call, if Google's script doesn't come, the note takes the place of the pill that would leave the page.
- No new words.

## Evidence

- Studio unit tests: 2764 of 2766 pass. The 2 that fail compare paths with `/` and fail on Windows only
  (`attention.test.ts`, `browser-imports.test.ts`), as on #597 and #598.
- `pnpm lint`, the Studio's `tsc` and Prettier are clean.

## Not checked

- **The sheet in a call, in a browser.** Opera was open on Luis's machine, and Playwright doesn't run then. CI's suite
  has no client id and no Google way on its synthetic account, so it doesn't reach this path either.
  - The button is the same component #598 measured (1280×800 and 390×844, dark and light).
  - The in-call fallback is the sheet's existing muted note.
- **A real unlock in a live call.** After the release, Luis unlocks once with Google during a call and checks that the
  audio and video stay.
