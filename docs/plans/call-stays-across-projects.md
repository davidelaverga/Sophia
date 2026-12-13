# Opening another project keeps the call

> 2026-12-08 · Luis, on the Studio's «just in case» rules: «Sí, empieza». Studio only; no API change.

## Before

Opening another project left the call (`useOneCallInSight`, `call-ends-on-open.md`). The toast said «Your call in “A”
ended when you opened “B”.» with Rejoin. The reason given was that a project's bar had no room for another room's call,
and nothing may keep sending out of sight.

Yet the call already went on at Home, in Personal and in Work. The project stayed mounted out of sight, and the places'
bar showed it with its switches and Leave. Only other projects ended it, which bit anyone in a call who glanced at
another project.

## Now

- **Opening another project ends nothing.** The call's project stays mounted out of sight, as it does for Home.
- **The project on screen shows the call in its head**, in place of its own room's mini dock.
  - The pill is the places' bar's own (`CallPill`): «In A» back to its room, the call's switches, and Leave.
  - Its keys come with it.
  - It shows on every view, the room's included, and behind a shut door.
  - A sheet over it keeps the call's switches in reach, as in the places.
  - Nothing sends out of sight.
- **One call at a time, as before.** Joining the room of the project on screen ends the call before it, without a word:
  the person asked for the new one (`one-call.ts`).
- **Leave from that pill** says «You left A.» in the toast, as Leave from the places' bar does.
- **Gone:**
  - the «ended when you opened» line and its Rejoin (`callEnded`'s `opened`);
  - `oneCall.leaving`, `projectOnScreen` and `useOneCallInSight`.

## Where

- `voice/CallPill.tsx`: new. It is the places' bar's pill moved out. Its focus, as the pill goes, goes to its own bar's
  mark.
- `PlacesBar.tsx`: uses it.
- `ProjectShell.tsx`: `elsewhere`. `useDockPlace` puts the pill where the dock goes, and `CallKeptInReach` gives sheets
  its switches.
- `SignedIn.tsx`: the project on screen is the one asked for, and it is handed the call when the call is another's.
- `one-call.ts`, `notice-view.ts` (`callEnded`) and `route.ts` are simpler, with their tests.
- E2E (`app-auth.spec.ts`):
  - **New:** opening Research notes in a call shows «In Fixture project» in its head, with no toast and no second join.
    Back in one press, and Leave there says «You left Fixture project.»
  - **Removed:** the Rejoin checks. The phone checks of the long line with a press moved to the fixture's own
    (`toast-over-sheet.spec.ts`).

## Not covered

- **Narrow screens.** The pill floats where the mini dock floats. It isn't measured here; see the handoff.
