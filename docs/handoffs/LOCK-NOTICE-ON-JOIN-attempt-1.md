# Handoff: the join says it locked the personal space, attempt 1

Goal and attempt: LOCK-NOTICE-ON-JOIN (`docs/plans/lock-notice-on-join.md`; Luis 2026-11-28, «A, with those words»),
attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/lock-notice-on-join` from
`origin/main` `15b49462a`.
Changed files:
- `lock.ts` and its test;
- `notice-view.ts`, `useLock.ts`, `SignedIn.tsx`;
- `theme.css` (the toast over a phone's corner);
- `fixtures/room.tsx` (a toast, under `padlock=call`);
- `lock-notice-on-join.spec.ts`;
- the note and this record.

Studio only.

## Outcome

A join that shuts a personal padlock that was open shows the toast «Your personal space locked when you joined.»
once. A padlock already shut says nothing. On a tall phone, the toast now rises over the room's corner instead of
covering Chat and People.

## Evidence

- Fixtures, dark and light, at 1280 × 800 and 390 × 844, plus 375 × 667:
  - the words fit on one line;
  - contrast is 15.83 : 1 (dark) and 17.04 : 1 (light);
  - no control is under the toast (`elementFromPoint`).
- A padlock the person shut gives no toast and stays `you`.
- Unit tests pass, 10/10, across `lock.test.ts` and `notice-view.test.ts`. `callFindsOpen` was seen failing under the
  mutant `stored !== 'you'`.
- Format, types and lint are clean.

## Remaining obligations

- CI is the record for the spec (the Playwright guard refuses while Opera is open).
- Luis decides P2-4's second half, opening the padlock when the call ends. It would undo `lock.ts`'s rule.
- CI on 3172338b5 failed in two places, both from this change, now fixed:
  - The room fixture's new toast doubled `.toast` on the room's own pages (`toast-over-sheet.spec.ts`). It now shows
    only under `padlock=call`.
  - `app-auth.spec.ts` (a call dropped out of sight) asserted that no toast was shown while the join's own notice was
    still up. It now asserts nothing else is shown.
