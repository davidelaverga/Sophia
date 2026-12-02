# Handoff: the padlock says why, attempt 1

Goal and attempt: LOCK-SAYS-WHY (`docs/plans/lock-says-why.md`; Luis 2026-11-29, «Yes, 1–3 first» and the three
words), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/lock-says-why` from `origin/main`
`fada922e1`.
Changed files: Studio only.
- Code: `notice-view.ts`, `places-view.ts`, `PlaceDialogs.tsx`, `Places.tsx`, `needs-you.ts`, `NeedsYou.tsx`,
  `Welcome.tsx` and `useNeeds.ts`.
- Fixture: Home's.
- Specs: two e2e specs and one unit test.
- This note and its record.

## Outcome

- The join's toast and the Unlock sheet say why the space is locked; the sheet links «How privacy works».
- While locked, Home's «Needs you» says so, with Unlock.

## Evidence

- Personal's unit tests pass (246), and `tsc` is clean.
- Live on the local stack, and measured at 1280×800 and 390×844 in dark and light: see the note.

## Remaining obligations

- CI is the record for the browser specs (the Playwright guard refuses while Opera is open).
- A guest at the door while locked still shows only in the project: an API read, or a lobby count (see the note).
