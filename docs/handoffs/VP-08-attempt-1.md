# VP-08 · Studio loop · attempt 1

Branch `violet-pilot/all`. Goal: docs/missions/2026-12-16-violet-pilot/06_GOALS.md, "VP-08 · Studio loop".

## What is built

In a project with the pilot on, the room's lens bar offers **Converse** and **Build**. Build is the Studio loop
(`apps/studio/src/next/studio/`):

- **Version bar.** B1, B2, B3 as pills; the line "You are viewing B2 · approved: none" always names both. The version
  on screen is held by its id: a version that arrives later changes neither it nor the approved one. The first look is
  the approved version, else the newest there is at that moment.
- **Preview.** Each version in a frame whose address is the permit's own, checked by the Studio's `previewAddress`
  for exactly that version's checksums on the content origin. The frame is `sandbox=""` and `no-referrer`; its page is
  fixed at 1280 × 800 and scaled to its box. The frame's name carries the entry checksum.
- **Comment pins.** `{versionId, outputChecksum, elementId}` (`pins.ts`). A pin is *here* (drawn as a numbered marker
  above the frame), *elsewhere* ("on B1" while B2 is on screen, not drawn) or *stale* (same version, another
  checksum: said in words, not drawn, not moved, not asked from). Pins are kept per account and project on the device.
- **Comment column.** Each pin is the catalog's `PinNote`. A comment is placed by choosing an element in the preview
  or by name, then writing it.
- **Regenerate.** Asks for a new version from the pins on the version on screen. The old version stays and the two
  are shown side by side. Any two versions can be compared.
- **The way into the room** is today's dock ("Join the room"), which stays on the stage under the loop, and the
  room's chat. The pilot's own Room entrance pill and composer are not repeated here (see gaps).
- `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`: the three requests, and two smaller ones found on the way.

## Touches outside `src/next`

- `features/studio/viewer-state.ts`: `lensesShown` offers `build` where the pilot is on (the binding map's proposal).
- `features/studio/ProjectShell.tsx`: one lazy, build-guarded mount beside the room.
- `vite.next.config.ts`, `fixtures/next-app.tsx`, `fixtures/next-studio.ts`, `fixtures/next-studio-data.ts`.

## Evidence, per step

Everything here was run against fixtures: **simulated**.

| Step | Here | With a local stack |
|---|---|---|
| Reading the design session and its versions | simulated (fixture API) | live (local): `getExploreSession` |
| Showing a version by permit and checksum | simulated (fixture content origin) | live (local): `mintExplorePreview`, `previewAddress` |
| Saving a comment's words against version and checksum | simulated (fixture API) | live (local): `saveExploreFeedback` |
| Element map, element picking, markers | simulated | simulated: nothing serves it (request 1) |
| The element a comment is pinned to | simulated, kept on the device | simulated (request 2) |
| Regenerate | simulated: unavailable in words, or a replay | simulated: unavailable in words (request 3) |

The three versions are **not recorded Finch output**: the repository holds none. They are three small pages of a
fictional Finch form written for the fixture (`fixtures/next-studio-data.ts`), with element ids stamped there.

## Checks

Unit: `src/next/studio/*.test.ts` (16), boundary and viewer-state tests. Browser: `e2e-next/studio.spec.ts` (12): the
named version is the framed one by checksum; a pin is saved against version and checksum, survives a reload and reads
"on B2" from B1; a changed checksum makes it stale; a script and an image in B1's page that try to leave the frame do
not run or load; an unavailable regenerate is said in words with the simulated label; a replayed B3 leaves B1
approved; flag off and preference off show today's Studio with no Build lens.

## Deviations from the coordinator's decisions

- **Displayed-view proof not bound.** The existing bridge (`bindPreviewFrame`, `fixedPreviewTarget`) needs scripts in
  the frame and the trusted shell. The pilot frames the permit's address with nothing allowed, so no script runs at
  all. The checksum guarantee is `previewAddress` refusing a permit for other checksums; the "this exact view is on
  screen" challenge is not asked before a comment is saved.
- **Where the loop is drawn.** The lens lives inside today's room, so the mount in `ProjectShell` watches the room
  for the Build lens and draws on the room's stage through a portal; a small sheet hides the stage's own centre
  meanwhile and hides the Explore tab outside the vision flag. Arrow keys in the lens bar can still land on the
  hidden Explore tab, which shows Converse.
- **Two routes that do not exist are called.** The element map and the pinned revision (requests 1 and 3) are asked
  of the API by the paths proposed in the requests. On any deployment they answer 404 and the page says so.
- **Which design.** The session comes from an Explore result's address or from `?loop=<sessionId>`. Without either,
  Build says the project has no design open here yet.

## Known gaps

- No composer and no luminous Room pill on Build: today's dock and chat serve as both.
- Pins are the person's own, on one device; other people's comments are not shown; a pin cannot be resolved or deleted.
- On a phone the frame is small (the fixed page scaled down), so elements are chosen by name more easily than by touch.
- While Build is the lens, the people's tiles and captions of a live call are hidden on that person's stage.
- Contrast not measured. `pnpm check` not run (no Docker). Story tests not added for the loop's own components.
- Approval and the Build handoff are VP-09.
