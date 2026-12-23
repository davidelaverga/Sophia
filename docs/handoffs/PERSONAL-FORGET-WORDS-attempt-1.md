# Implementation-session handoff

Goal and attempt: PERSONAL-FORGET-WORDS (forgetting a private note forgets its words too; step 0 of Sophia's memory
design; Davide, 2026-12-23: «The Forget fix»), attempt 1
Human owner / executor resource: Davide (review, wording) and Luis (merge) / Claude Code cloud session
Native session: https://claude.ai/code/session_01FGXfrJkT3W3GCErxZ2CvwR
Starting worktree/commit: `personal/forget-words` from `main` `fee91e59b`
Writable scope: `db/migrations`, `packages/contracts`, `packages/persistence`, `apps/api`, `apps/studio`, `docs`; no
deploy, no database other than throwaway ones.
Runtime unit: a Linux container, PostgreSQL 16 on loopback, Playwright with Chromium; CI as the run on record.
Existing authority: Davide's choice to open a pull request that Davide reviews before it goes live. No merge.

## Outcome

- `0210_personal_forget_words.sql`: `preview_personal_forget` (what goes, and its digest) and `forget_personal_words`
  (the write). `forget_personal_note` is not edited and stays the Undo of keeping a note.
- A115: `GET` and `POST /api/v1/personal/notes/{noteId}/forget-words`.
- `NotesPanel.tsx`: Forget lists every message that goes, then «Keep it» or «Forget it». It can't be pressed while
  Sophia is writing or while the list couldn't be read.
- `usePersonal.ts`: after it, the page drops what it had read of the space and reads it again.
- Plan, choices and what is left: `docs/plans/personal-forget-words.md`.

## Evidence

- `personal-forget-words.db.test.ts` 9/9. One of its cases scans every row of every table for the words after a forget.
- Every `personal*.db.test.ts` of persistence (9 files) and of the API (6 files), run one at a time per cluster, and
  `readiness`: all pass.
- `pnpm test:sql`, `format:check`, `lint`, `build`, `typecheck`, `contracts:check`, `artifacts`: clean.
- Studio in Chromium: `personal-forget-note` 6/6, with `personal-notes-order`, `personal-notes-write` and
  `personal-carry`.
- `pnpm test`: one failure, `local Finch supervisor rejects unqualified boot before serving`. That code refuses to
  start where a proxy variable is set, and this container sets one. This change does not touch it.
- `0209`'s catalogue test compares the whole list of functions, so its fixture now sets 0210's six aside, after checking
  their owner, their search path and who may run them.

## Not run here

- The rest of the `pnpm test:db` suite, the `@phone` project and the other personal browser specs. CI runs them.

## Remaining obligations

- Davide's approval of the words in the confirmation, and of whole exchanges going together.
- 0210 has to be applied before Forget works. Without it, Forget says it couldn't check what goes with the note, and
  Undo works as before.
- Codex and Luis's review.
