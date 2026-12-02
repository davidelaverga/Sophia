# Handoff: Unlock leads with a passkey only when there is one, attempt 1

Goal and attempt: UNLOCK-NO-FLICKER (`docs/plans/unlock-no-flicker.md`; Luis 2026-11-29, «Yes, 1–3 first»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/unlock-no-flicker` from
`origin/main` `fada922e1`.
Changed files: `reauth.ts`, `PlaceDialogs.tsx`, `places-view.ts` and its test, this note and its record. Studio only;
no new words.

## Outcome

The Unlock sheet no longer offers «Use passkey» to an account without one: it waits for the account's ways, and
remembers them for the page's life.

## Evidence

- Measured on production before the change: «Use passkey» at 38 ms, «Continue with Google · Email me a code» at
  440 ms.
- `places-view.test.ts` passes (39), and `tsc` is clean.

## Remaining obligations

- See it on production after the next Studio release: an account without a passkey, then a second open.
