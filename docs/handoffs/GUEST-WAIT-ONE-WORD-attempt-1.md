# Handoff: one guest, one wait, attempt 1

Goal and attempt: GUEST-WAIT-ONE-WORD (`docs/plans/guest-wait-one-word.md`; Luis 2026-11-29, «Note and wait time»),
attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/guest-wait-one-word` from `origin/main`
`b3442e776`.
Changed files:
- `needs-you.ts` and its test;
- `api/needs.ts` and its test;
- `fixtures/fixture-api.ts`;
- `guest-wait-says-more.md` and its handoff (the correction on `/me/needs`);
- the note and this record.

Studio only.

## Outcome

Home says a guest's wait from the knock, as the room's door does: «Just now» under a minute, then «Waiting 2 min».
Before, Home showed the service's «Waiting 1 min» from the first second. The guest-wait note no longer says
`/me/needs` is unserved.

## Evidence

- Home fixture (`needs=api`), dark and light at 1280 × 800 and dark at 390 × 844: the guest reads «Waiting 2 min», the
  other kinds are unchanged, and there is no overflow.
- Unit tests pass 12/12 across `needs-you` and `needs`. The minute's bound and the guest-only rule were seen failing
  under their mutants.
- Format, types and lint are clean.

- Live on the local stack (its dev database container reset at Luis's yes): a guest's knock read «Just now» on Home at 4
  and 52 s, matching the door card's «just now», and «Waiting 1 min» at 75 s.

## Remaining obligations

- CI is the record for `home-needs.spec.ts` (the Playwright guard refuses while Opera is open).
