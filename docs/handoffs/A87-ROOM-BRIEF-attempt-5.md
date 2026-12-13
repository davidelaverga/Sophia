# A87 Room-to-Brief implementation handoff

- **Goal and attempt** · A87, attempt 5, 10 December 2026. Repair the first Room-to-Brief evidence boundary.
- **Scope** · Migration and operator checks, mission contract and API, and Studio action, projection and tests. [Amendment A87](../../packages/contracts/amendments/A87-room-brief-support.json) · [Migration 0167](../../db/migrations/0167_room_brief_support.sql) · [Mission routes](../../apps/api/src/routes/mission.ts)

## Outcome

A project editor can explicitly save a current Room message as a supporting Brief note. The note records the selected project, contribution, revision, source and digest, with the original writer distinct from the saver. A Brief cites the saved entry through the existing proposal contract. Acceptance revalidates the exact source. Correcting or withdrawing the Room message invalidates its old evidence, and withdrawing the Brief note only retires the saved reference. [Mission ledger 0018](../../db/migrations/0018_mission_ledger.sql) · [Room contribution revisions 0068](../../db/migrations/0068_contribution_revisions.sql) · [Native source reference 0094](../../db/migrations/0094_api_contributions.sql)

## Evidence

- The signed Studio run against the local API and disposable PostgreSQL used distinct synthetic actors and two Room messages with identical text. A lost save response and same-key retry returned one entry. Proposal and acceptance bound only the selected source. Withdrawal made its accepted citation unavailable while the other identical message remained readable. The signed DB suite also exercised concurrent retries, stale revisions, membership loss, wrong-project and guest refusals, legacy notes, and the separate seed boundary. [Signed DB cases](../../apps/api/src/mission.db.test.ts)
- The prior API against migration 0167 could read legacy notes and did not expose the new note through the ordinary GET. The newer Studio fell back when the API lacked the optional Room projection. The new API on a supported pre-0144 schema returned 200 for readiness and the ordinary read, and 503 for the unavailable optional projection and save. Disposable checks exercised the signed project update feed and the fixed-assembly activation checks on both release states. [Rollout tests](../../apps/api/src/mission-room-rollout.db.test.ts) · [Fixed activation check](../../db/candidates/con01-fixed-assembly-activation-check.sql)
- The focused `pnpm --filter @sophia/studio test:browser` run passed 9 Chromium cases. The new desktop and mobile cases reproduced the missing denial notice on the predecessor and passed three repeats per width on the corrected source. They hold a recovery response across a newer 403, confirm the Brief stays hidden after the older 200 and a transient failure, and release a fresh authorized read. The surrounding cases cover retained draft selections, keyboard action during refresh, and confirmed withdrawal. Focused Node tests passed 76 cases. Studio typecheck and targeted lint and format checks passed. [Browser cases](../../apps/studio/e2e/brief-room-refresh.spec.ts)

## Decisions and changes

The assigned scope is one explicit save for Brief support. Room receipt leaves the ledger alone. Older and generic mission readers, project updates, search and managed seed selection do not gain access to the Room text through the saved reference. This action issues no grant or dispatch and admits no model work.

The Studio readers share the access state for the account and project. The first refusal retires cached Brief content and discards the old draft. Repeated refusals invalidate older recovery reads without changing the query key. During an ordinary authorized refresh, Studio retains the exact selected note IDs and draft while it rechecks the sources. A fresh authorized response can restore access after a refusal.

## Remaining obligations

Disposable services were stopped. The local signed runs recorded zero jobs, outbox records and model usage for this action. The correction's overlapping-read test uses the Studio Chromium fixture. Signed rollout and source-use receipts apply to the unchanged API and migration. Those receipts stay outside Git. Candidate-specific application review and the owner’s decision are pending. No push, merge or deployment occurred.

## Next bounded action

Review the candidate locally against the signed receipts and rerun the permission-ordering and ordinary Room-to-Brief journeys on desktop and phone. Owner and integration decisions stay with their assigned reviewers.
