# Handoff: Opening another project keeps the call, attempt 1

Goal and attempt: CALL-STAYS-ACROSS-PROJECTS (`docs/plans/call-stays-across-projects.md`; Luis 2026-12-08, «Sí,
empieza», on the Studio's «just in case» rules), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/call-stays-across-projects` from
`origin/main` `8be0f9cd3`.
Changed files: Studio only.

- **New:** `voice/CallPill.tsx`, the places' bar's pill moved out.
- **Changed:**
  - `SignedIn.tsx`, `ProjectShell.tsx`, `PlacesBar.tsx`;
  - `one-call.ts`, `route.ts`, `notice-view.ts`, with their tests;
  - CSS: the pill's base rules moved from `personal.css` to `theme.css`, and `.call-afloat` is new;
  - `elevation.test.ts`, which registers the new shadow;
  - `fixtures/app.tsx` (a comment), and `e2e/app-auth.spec.ts`.

## Outcome

- **Opening another project ends nothing.** The call's project stays mounted out of sight.
- **The project on screen shows the call in its head**, on every view and behind a shut door: the places' bar's pill,
  with «In A», the switches, Leave and their keys.
  - On a narrow screen it floats where the mini dock floats.
  - Sheets keep its switches in reach.
- **Leave there** says «You left A.»
- **One call at a time stands.** Joining the room on screen ends the call before it, without a word.
- **Gone:** the «ended when you opened» line, Rejoin, `oneCall.leaving`, `projectOnScreen` and `useOneCallInSight`.

## Evidence

- Studio unit tests: 2756 of 2758 pass. The 2 that fail compare paths with `/` and fail on Windows only
  (`attention.test.ts`, `browser-imports.test.ts`).
- `pnpm lint`, the Studio's `tsc` and Prettier are clean.
- **E2E, written, not run here.** Opera was open on Luis's machine, so Playwright doesn't run; CI runs it.
  - **New:** in a call, open Research notes. Its head shows «In Fixture project» with Leave, there is no toast and no
    new room token, and one press goes back with no new token. From there, Leave says «You left Fixture project.» with
    nothing to press.
  - **Removed:** the Rejoin checks, and the phone checks of the long Rejoin line. The fixture's
    `toast-over-sheet.spec.ts` keeps the long line's layout.

## Not checked here

- **Measurements.** Not taken, for the same reason as the e2e. The pill keeps the places' bar's base rules, now global:
  - on a wide head: 32 px, beside the account;
  - on a narrow screen: floating, with the mini dock's glass and shadow.
  - The narrow float (`.call-afloat`) and its notes above it are new CSS, not seen in a browser yet.
- **Conflicts.** This touches `SignedIn.tsx` beside #631 (hide-while-sharing). Whichever lands second needs a small
  merge.

## After CI's first run (2026-12-13)

- The new test failed at «nothing ended, so nothing is said»: one toast was up. It was the join's own notice
  (lock-notice-on-join.md, «Your personal space locked, …»), shown for 8 s when `inCallAtHome` joins with an open
  padlock and still up when Research notes opens. The test now leaves that notice out, as the call-rejoin test in the
  same file already did; both read one `JOIN_NOTICE`.
- Part 2's two time-outs (`melih-pilot-fixtures.spec.ts:84`, `room-chat-replies.spec.ts:458`) are main's multi-reload
  journeys, given time on main by `ae88c7f0a`; main is merged in.
- Still not run here: Opera is open on Luis's machine, so Playwright waits for CI.
