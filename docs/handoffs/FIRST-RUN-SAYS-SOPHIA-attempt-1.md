# Handoff: the first run says what Sophia is, attempt 1

Goal and attempt: FIRST-RUN-SAYS-SOPHIA (`docs/plans/first-run-says-sophia.md`; Luis 2026-11-28, «A, with those
words»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/first-run-says-sophia` from
`origin/main` `15b49462a`.
Changed files: `first-run.ts` and its test, `Welcome.tsx`, `home-first-run.spec.ts`, the note and this record. Studio
only.

## Outcome

While Home's first run shows, the sentence under the greeting says «Sophia is an AI teammate. Each project is a room
where your team and Sophia think together.» This holds on every step. When the run ends, Home's own sentence comes
back.

## Evidence

- Fixtures, dark and light, at 1280 × 800 and 390 × 844:
  - two lines, with no horizontal scroll;
  - contrast 7.54 : 1 (dark) and 7.01 : 1 (light);
  - shown on the name, how and project steps;
  - after «Not now», Home's own sentence again.
- Unit tests in `first-run.test.ts` pass. Format, types and lint are clean.

## Remaining obligations

- CI is the record for the spec (the Playwright guard refuses while Opera is open).
