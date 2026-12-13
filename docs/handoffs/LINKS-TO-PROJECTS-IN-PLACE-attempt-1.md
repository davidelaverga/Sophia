# Handoff: A link to another project opens it here, attempt 1

Goal and attempt: LINKS-TO-PROJECTS-IN-PLACE (`docs/plans/studio-links-in-place.md`, section 2026-12-08; Luis
2026-12-08, «Sí, empieza»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/links-to-projects-in-place`,
stacked on `studio/call-stays-across-projects` (#632).
Changed files: Studio only.

- `app/in-place.ts`: `inStudio` and `isThisProject` replace `inProject`.
- `app/useProjectRoute.ts`: `openLink`.
- `features/studio/InPlaceLinks.tsx` and `ProjectShell.tsx`: `onOpenProject`.
- `app/SignedIn.tsx`.
- `fixtures/room.tsx`: records the ask.
- Tests: `in-place.test.ts`, `e2e/studio-links-in-place.spec.ts`.

## Outcome

- **A link in a message to another project of the Studio opens that project in this page**, at its view, its report
  and its fragment. It is one history entry, so Back returns. The call goes on in its head (#632).
- **Unchanged:** another site, a place, an invitation or a passage keeps its new tab, and so do the modifier and middle
  presses. Personal still follows nothing in place.

## Evidence

- Studio unit tests: 2757 of 2759 pass. The same 2 fail on Windows only (path separators).
- `pnpm lint`, `tsc` and Prettier are clean.
- **E2E, written, not run here** (Opera open; CI runs it). From inside a call, the link to
  `/p/<other>/goals#goal-g1` has no `target`. Pressed, the fixture records `opened:<other>/goals#goal-g1`, and the page
  count stays 1.

## Not checked here

- **The real router's landing on the fragment in the other project.** It is the same `go` and `ADDRESS_NAMED` as
  `openAt`, but no e2e covers it end to end in the app fixture.
- **Merge order.** Merge after #632: without it, opening the other project would still end the call.
