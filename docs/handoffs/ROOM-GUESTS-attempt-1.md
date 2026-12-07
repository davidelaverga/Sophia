# Handoff: guests in a room before joining, attempt 1

Goal and attempt: issue #565 (`docs/plans/room-guests-before-joining.md`), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/room-guests` from `origin/main`
`0580577e3`.
Changed files: amendment A73 and the regenerated contracts; `apps/api/src/presence.ts`, `routes/projects.ts` and two
tests; the Studio's `places-view.ts`, `room-presence.ts`, `RoomDock.tsx`, `PeoplePanel.tsx`, `WorkSpace.tsx`, two
stylesheets, three fixtures, the room presence spec; the plan note and this handoff.

## Outcome

- The project lists carry `room.attendees` (A73): each person by name with `guest`, as Davide specified on #565.
- Home and Work say «Lucía and Lucía (guest) are in the room»; People before joining reads «Lucía · guest»; Join and
  Work's card ring a guest's initial dashed. An older API reads as plain names.

## Evidence

- Unit tests: 3006 of 3021 pass across the Studio, the API and the contracts. The 15 that fail are Windows-only: the
  byte-backup tests assert POSIX file modes, and the two known path tests (`attention.test.ts`,
  `browser-imports.test.ts`). None import this change.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck` and `pnpm --filter @sophia/contracts generate:check` are clean.
- Measured on the fixtures (`localhost:5181`), dark and light, 1280×800 and 390×844, headless at 2–4×: Join's two
  initials read solid and dashed; Work's card and Home read «Lucía, Lucía (guest) and Sophia…»; no horizontal
  overflow. Text colours are the existing ones.

## Not run here

- `room-attendees.db.test.ts` needs Postgres; Docker wasn't running. CI runs it.
- The Playwright spec: Opera was open, so no local Playwright (machine guard). CI runs it.

## Remaining obligations

- Luis approves the new English: «(guest)» after a name in the room's words, and «· guest» in People before joining.
- Davide's acceptance check on #565 (a member and a guest both named Lucía, read from a third member's session) needs
  the real stack with LiveKit.
