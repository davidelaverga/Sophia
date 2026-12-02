# Handoff: the guest's wait says more, attempt 1

Goal and attempt: GUEST-WAIT-SAYS-MORE (`docs/plans/guest-wait-says-more.md`; Luis 2026-11-28, «Build all of it»),
attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/guest-wait-says-more` from
`origin/main` `15b49462a`.
Changed files:
- `access-view.ts` and its test;
- `JoinFlow.tsx`;
- `SignIn.tsx` (`Centered` takes a label over the title);
- `theme.css`;
- `join.spec.ts`;
- the note and this record.

Studio only.

## Outcome

The guest's wait now says:
- how long it has lasted, from a minute on;
- who sees the knock, after two minutes without an answer.

It also:
- sets the session's start at the text's size and ink, without «Today»;
- shows the project in the text's ink;
- uses a real press for Stop waiting.

## Evidence

- Fixtures, dark and light, at 1280 × 800 and 390 × 844, with a knock 2 min old:
  - every line measures at least 6.92 : 1, against the light's own pixels in dark;
  - no horizontal scroll at any size.
- `access-view.test.ts` 34/34 pass, and each new rule was seen failing under its mutant.
- Format, types and lint are clean.

## Remaining obligations

- CI is the record for the spec (the Playwright guard refuses while Opera is open).
- Home's «At the door» is served (`GET /api/v1/me/needs`, A15). It shows with `VITE_SOPHIA_ATTENTION=1`. The first
  version of this record said it waited on the API; corrected 2026-11-29 (`guest-wait-one-word.md`).
