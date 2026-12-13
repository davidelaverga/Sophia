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

## Codex P1s and the P2 (2026-12-13)

- **P1, the pill missing on the Studio view and behind a shut door** (narrow screens): `useDockPlace` now returns the
  other room's pill as `afloat`, which the shell mounts after the body, so neither the Studio view nor `AccessNotice`
  replaces it. On the Studio view the room's own dock and corner hold the foot, so the pill goes under the corner,
  where a phone's lobby card goes (`top: calc(var(--topbar) + 132px)`), its notes under it; the lobby moves under the
  pill.
- **P1, the pill under the report viewer** (a phone): the report's head carries the other room's switches and Leave
  (`CallPillSwitches`) and that call's note, in place of this room's (none: one call at a time). Where the head's pill
  is in sight (a wide screen), the report's row is hidden, as it is beside the mini dock.
- **P2, focus after Leave on the floating pill**: the bar is the project's header when the pill is out of it.
- **Measured in the pane** (`vite.app.config.ts` on 5198, Davide's synthetic session, `work=lost&projects=two`, in a
  call in Fixture project, Research notes opened). Positions are without the fixture's «Simulated» line, which
  `--topbar` doesn't count:
  - 390×844: the pill 157–374 × 224–270; no overlap with the lenses, the corner (bottom), the dock or the stage body.
  - 390×667 (light stage, the corner under the lenses at 164–215): 9 px clear.
  - 375×667 and 375×812, touch: no overlap.
  - Knowledge's «Fixture report» at 375×812: the report covers the pill, and its row shows Microphone and Leave. Leave
    there was hit by `elementFromPoint`, «You left Fixture project.», then no pill and an empty row.
  - At 1280 the row is hidden and the head shows the pill.
- **New e2e**: the narrow case on the Studio view and in a report, Leave from the report's head. It hasn't run here:
  Opera is open.

## Codex's P1 on the side panel (2026-12-13, second round)

- **On a phone the side panel covered the other project's call.** At 760 px and below Chat, People and Brief cover
  everything under the header (`z-index: 30`), the floating pill (`z-index: 10`) with it, and the panel's call row held
  this room's switches, none when not in its call. `StudioShell` now takes `elsewhere`: its panel's row and note are
  that call's (`CallPillSwitches`, with Leave), as a report's head already was.
- New e2e test «on a phone another project's side panel keeps the call's switches and Leave in its head»: at 390 × 844,
  Chat open on Research notes, Microphone shown and not covered (`elementFromPoint`), Leave ends the call.
- In the desktop app's pane, the same steps against `vite.app.config.ts`:
  - Microphone and Leave in the panel's row at y 161, neither covered;
  - Leave said «You left Fixture project.», and the pill and the row were empty.
- Lint, the Studio's types and Prettier clean; Studio unit tests 2781 of 2783 (the 2 Windows-only failures as before).
