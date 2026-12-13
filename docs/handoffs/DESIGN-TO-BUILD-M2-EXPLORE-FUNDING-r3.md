# Design to Build M2 Managed Explore spend policy

| Binding | Recorded identity |
| --- | --- |
| Goal and attempt | Design to Build, M02 Resource Choices, Managed Explore, R3 |
| Human owner and executor | Davide Laverga, Codex resource lane |
| Native session | Unrecorded |
| Starting commit | Sophia main `65a8df1ce6ec67973367429f8e12be6c456b0c02`, tree `15907fb6a15691df9b8c15393ba327c327b0988c` |
| Withheld attempts | R1 `2ba0dd5ef0d8085a548ef4e1d999e3a1cbcbe974` and R2 `151fd50d7b2d05aa106239b53f2d26ec262d7b60`. Both remain in their separate review worktrees. |
| Local candidate | The single commit containing this handoff on `design-build/dec08-m2-explore-funding-r3`. Its commit and tree are recorded in the coordinator receipt. |

## Outcome

The Brief identifies the unavailable Sophia allocation, the owner API route that requires a verified hard spending boundary, and manual Build in the owner's signed-in Codex checkout. Authorized historical Explore sessions and their retained artifacts can still be opened. Directions already retained, exact prototype approvals, and the founder-operated Build handoff remain available. Historical approval represents artifact review and carries no paid provider permission. [Brief confirmation](../../apps/studio/src/features/explore/ExploreNote.tsx), [retained session actions](../../apps/studio/src/features/explore/ManagedExploreSession.tsx), [Build handoff](../../apps/studio/src/features/explore/BuildHandoff.tsx).

OpenAI Agents session budgets are best effort. Work can continue during a spend-check failure or after the budget is reached. OpenAI also documents tracking or enforcement delay for API project, organization and key spend limits, and possible delayed cutoff for exhausted prepaid credit. These controls can be useful observations or additional controls within an already qualified envelope. This attempt found no independent mechanism that guarantees the required outer spend boundary for the installed adapter. [Agents session budget](https://developers.openai.com/api/docs/guides/agents-api/sessions/manage#set-a-session-budget), [API spend limits](https://help.openai.com/en/articles/6614457-troubleshooting-api-usage-and-spend-limits), [prepaid billing](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing).

## Decisions and changes

Independent review queried the same retained session with the incumbent `65a8df1` Fastify API and the R2 API against the staged PostgreSQL schema. The incumbent response was 200 and serialized only `routeId` and `label` in the funding object. R2 emitted the new disposition. The R2 Studio treated the field's absence as permission and its legacy journey recorded fresh turn requests.

R3 closes all current OpenAI Agents paid controls regardless of the funding wire, including a missing or unfamiliar disposition. The normal Studio never submits a paid start or turn. It can still select a saved direction, approve a retained version and open owner-operated Build. Existing discussion and possible-effect state continue through the ordinary session reads. [Retained Explore controls](../../apps/studio/src/features/explore/ManagedExploreSession.tsx).

A lost turn response can be checked with an authenticated GET and the original idempotency key. The server requires the original founder, project, session and a recorded turn receipt. A missing receipt or older server keeps the held request pending. The lookup cannot queue work. A separate local scope for future direction and approval writes preserves a held paid request, and the original scope remains eligible for exact historical non-paid retry. [Receipt client](../../apps/studio/src/api/managed-explore.ts), [receipt route](../../apps/api/src/routes/managed-explore.ts).

The installed Managed Explore grant table serves the OpenAI Agents adapter. Migration `0151` closes its existing grants to fresh use and rejects new enablement through that table. The usual API and worker routines enforce grant eligibility at turn admission, reservation and preparation for a new provider create or event. The public start signature replays only the exact existing receipt. The worker's original possible-effect branch retains observation under the original identity. The API readiness check requires the validated policy. [Migration 0151](../../db/migrations/0151_managed_explore_openai_spend_policy.sql), [worker preparation](../../db/migrations/0139_managed_explore_session_refusal.sql), [grant checks](../../db/migrations/0143_managed_explore_pilot_budget.sql), [API readiness](../../apps/api/src/routes/managed-explore.ts).

A78 identifies the retained session's unavailable paid-work status. The provider budget's best-effort behavior is shown separately from reported account balance and auto-recharge. R1's bare cash-stop reference and funded-success wire are absent. Ordinary grant revision remains insufficient to admit a different payer scope. Native design and other work use their own admission and funding records. [Contract A78](../../packages/contracts/amendments/A78-managed-explore-spend-policy.json), [owner-native resource catalogue](../../apps/studio/src/features/resources/ProjectResources.tsx).

A supported positive path needs an independently enforceable outer bound with exposure inside the authorized amount. It needs to bind amount and currency, payer, provider organization and project, the precise credential identity/generation, provider mechanism revision, evidence revision, policy expiry and the covered operations including in-flight and shared usage. A grant-only route also needs independently demonstrated exclusion of purchased credits and cash billing for that exact payer scope. Those are distinct requirements. A cap, payer, provider, route, credential or scope change or relink invalidates the prior evidence and authorization. A later adapter must bind the complete qualified snapshot to admission and check the same snapshot at dispatch. Exact historical replay may return a receipt without approving a new effect. There is no positive fixture representing a supported boundary.

## Evidence

- Node `24.21.0` and pnpm `11.7.0`. Frozen install, build, workspace typecheck, lint, formatting, contract generation check and diff whitespace check passed. The full unit suite passed 5,646 checks with 70 skipped using a canonical private temporary directory.
- All 44 disposable PostgreSQL `16.16` tests passed. They exercise the normal restricted-login Fastify start and follow-up paths, legacy request replay, existing founder Build binding, and the unchanged worker claim and prepare procedures. The upgrade fixture separately exercises a live old send lease, prior possible create, previously queued unprepared create, prepared environment with unsent event, payer/org/project/credential relink, and scoped read-only receipt replay. Another key, a start receipt, an editor, or a different session cannot satisfy that lookup. Earlier positive provider tests exercise the historical through-`0147` behavior in isolated databases. Dropping the new enabled-grant constraint in a disposable migration copy made the account relink regression fail at the expected database refusal. [Normal entry and worker regression](../../apps/api/src/managed-explore.db.test.ts), [manual Build regression](../../apps/api/src/founder-build-handoff.db.test.ts).
- `node --test apps/worker/src/managed-explore-{dispatch,runtime,provider,output}.test.ts` passed 100 local worker and provider checks. Any provider traffic in the fixture uses local doubles.
- Desktop and phone browser flows cover the absent and unfamiliar funding wire, zero paid POSTs after attempted fresh actions, an initial missing receipt, a later exact GET receipt, retained preview/approval, and manual Build. They retain the old held request across reload and an intervening non-paid action. [Funding tests](../../apps/studio/e2e-managed-explore/funding.spec.ts), [retained journey](../../apps/studio/e2e-managed-explore/journey.spec.ts), [Build tests](../../apps/studio/e2e-managed-explore/build.spec.ts).

```bash
node scripts/with-postgres.ts node --test --test-concurrency=1 \
  apps/api/src/managed-explore.db.test.ts \
  apps/api/src/managed-explore-account.test.ts \
  apps/api/src/founder-build-handoff.db.test.ts \
  apps/api/src/founder-build-verification-rollout.db.test.ts \
  packages/persistence/src/managed-explore-dispatch.db.test.ts \
  packages/persistence/src/managed-explore-pilot-budget.db.test.ts
cd apps/studio
pnpm exec playwright test -c playwright.managed-explore.config.ts
```

## Remaining obligations

Keep old senders stopped before migrating. Migration `0151` takes the grant lock and refuses activation while any live send lease remains. The SQL lease and replay paths handle new requests and recovery after activation. Work handed to the provider before the drain remains an original possible effect. Retain its identity and observe it through the existing restricted path. Enable the new Studio/API only on the migrated schema and preserve the existing release authorization. No real grant was requested, used, or changed in this attempt.

Managed Explore's OpenAI branch remains unavailable for new paid work. Sophia's allocation, Claude's separate API resource, live usage and settlement, owner scope, and the Personal create, keep and carry journey need separate qualification and acceptance. The historical conditional $100 pilot limit does not establish a current payer-specific hard spend boundary. [Founder pilot record](FOUNDER-EXPLORE-TO-BUILD-001-attempt-1.md).

## Next bounded action

Independently review the exact local source and rerun the closed-policy and retained Build tests. Keep the existing provider route closed unless a supported outer spend boundary is demonstrated for the complete, scoped funding snapshot.
