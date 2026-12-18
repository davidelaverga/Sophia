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
- `features/studio/LensSwitcher.tsx` (added in the review round): the bar draws the lenses offered (`lensesShown`)
  instead of all three. Under the vision flag that is all three as before; without it and without the pilot the bar is
  not drawn at all, so nothing changes with the pilot off.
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
  meanwhile. (The first attempt also hid the Explore tab with that sheet; since the review the bar itself draws
  only the lenses offered.)
- **Two routes that do not exist are called.** The element map and the pinned revision (requests 1 and 3) are asked
  of the API by the paths proposed in the requests. On any deployment they answer 404 and the page says so.
- **Which design.** The session comes from an Explore result's address or from `?loop=<sessionId>`. Without either,
  Build says the project has no design open here yet.

## Known gaps

- No composer and no luminous Room pill on Build: today's dock and chat serve as both.
- Pins are the person's own, on one device, per design; other people's comments are not shown; a pin cannot be resolved or deleted.
- On a phone the frame is small (the fixed page scaled down), so elements are chosen by name more easily than by touch.
- While Build is the lens, the people's tiles and captions of a live call are hidden on that person's stage.
- Contrast not measured. `pnpm check` not run (no Docker). Story tests not added for the loop's own components.
- Approval and the Build handoff are VP-09.

## Independent review, 18 December 2026

Eleven findings on the first commit. What was done with each:

| # | Finding | Now |
|---|---|---|
| 1 | After no reply, the next press resent the first comment but pinned what the form held by then (another version, element, words); Regenerate named the wrong source the same way | Fixed. A press after no reply carries the open intent itself (`intent.ts`): that comment is sent under its key, against its own version and view, and that comment is pinned; what the form holds stays in the form. With the form closed, "Send that comment again" does it. Browser check with a lost reply (`feedback-lost`) |
| 2 | "Nothing was sent" on an unavailable Regenerate, though the request was made | Fixed: the page says the request was made and turned away, and that no version was made |
| 3 | The version on screen could jump to one that arrived later (a held id that was not there yet) | Fixed. What is held is always a version that is there (`heldAfter`); the answer to a Regenerate is shown only once the read that follows it has it. Unit and browser checks for a version arriving on its own |
| 4 | A new permit, and a reloaded frame, each time the window was looked at | Fixed: the permit is not asked again on focus or reconnect. When it runs out the frame gives way to words and "Show B2 again" |
| 5 | The Build tab's tip named key 3; the key was 2 | Fixed with 6 |
| 6 | Explore was only hidden by a sheet set by the lazy chunk, so it showed while the chunk loaded or if it failed | Fixed for the bar: it draws the lenses offered. **Stays:** while the loop's chunk loads, or if it fails to load, the Build lens shows today's "coming" words for Build |
| 7 | Pins of another design listed as "on a version no longer here" | Fixed: pins are kept per account, project and design. Pins kept under the first attempt's key are not read |
| 8 | Wrong causes in words | Fixed: a map that could not be read says so (not "not served"); a comment pressed before the membership is known is not sent and says why |
| 9 | A full store dropped the pin silently | Fixed: asked before sending; nothing is sent, the words stay, the page says why |
| 10 | Comment words stay in `localStorage` after sign-out or lock | **Stays.** Sign-out and the lock forget through `app/` modules the pilot may not edit, and the pilot is given no sign-out moment on Build. Another account never reads them (the key carries the account) |
| 11 | In fixed preview mode no version can be shown | **Confirmed by reading, stays.** `previewAddress` accepts only `/v1/previews/<id>/index.html` on the content origin; a fixed-mode permit names `/preview/entry` (`fixedPreviewAddresses`), which needs the trusted shell and scripts in the frame. On a deployment in fixed mode every version reads "This version cannot be shown here" |

Checks changed with it: the frame test also asserts what the host itself guarantees (no `allow`, `name`,
`allowfullscreen` or `srcdoc`), a second one serves the recorded page without its own policy and shows that the host's
frame alone still lets nothing run; the policy filter no longer depends on letter case; the pilot-off check fails if the
loop's chunk is fetched or its mark set for a person who has not turned the pilot on.

Seen while running: `e2e-next/room-entry.spec.ts:41` failed at its last line in two of four full runs of the suite on
this machine and passed alone and in the other two. Not looked into here.
