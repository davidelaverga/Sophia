# M2 native design funding dispatch · attempt 1, revision 2

| Binding | Recorded identity |
| --- | --- |
| Goal | Design to Build M02, queued native designer grant recheck |
| Human owner / executor | Davide Laverga / resource lane Codex chat `/root/resources` |
| Native session | No live provider session. Local API and runtime command fixtures used synthetic identities. |
| Current main used as base | `65a8df1ce6ec67973367429f8e12be6c456b0c02`, tree `15907fb6a15691df9b8c15393ba327c327b0988c` |
| Review history | Revision 1 `ef8d34bee2e1acefde952f60810463e7cadfef7e` received **Changes required** because it changed `native_delivery_ineligible` and its volatility. The reviewer observed the preservation test pass through `0147` and fail with the original `0148`. The rejected tree and private receipts are retained by the coordinator. |
| Tested revision 2 source | `b6be61be1d12df2ccc3da810e8efa2f407a6ee93`, tree `677834dc23ea7b0782b5f117d3fd69648bd6eeae` |
| Writable scope | [Migration 0148](../../db/migrations/0148_design_create_funding_fence.sql), [worker dispatch adapter](../../packages/persistence/src/dispatch.ts), [Design API DB tests](../../apps/api/src/design.db.test.ts) and this handoff. |
| Authority | Local source and disposable test database only. No account, payer, allowance, merge, or release authority was exercised. |

## Outcome

A grant disabled or revised after native Design registration prevents its pending `native.create` from reaching the runtime. Registration stamps the then-current project grant revision on `design_tasks`. The fence starts at this registration and ends when the runtime command row is inserted, under a share lock on that project grant. The preceding research job's admission belongs to its existing contract. The grant can change after a runtime command is already committed. That committed command and incurred reservations follow their existing contracts.

The insertion trigger applies only to native designer creates. On refusal, the checked worker's SQL wrapper rolls back the attempted enqueue, records the existing durable denial and closes Design's product-facing status. It preserves the canonical dispatcher, its eligibility function, existing denial helper, owner/ACL configuration and volatility. The wrapper requires the same worker role and valid lease as the existing dispatcher. The database refuses a caller without the worker role.

| At dispatch | Outcome |
| --- | --- |
| Enabled project grant and original revision matches | Continue existing delivery checks. |
| Grant disabled or current revision differs | Deny before creating a runtime command. Hold/Resume can requeue the same attempt, which still carries its original grant revision. Re-enabling the grant leaves the previous denial terminal. |
| Pre-0148 pending row with no recorded revision | Allow normal delivery under an enabled, never-revised grant at revision 1. Deny when the grant is disabled or its current revision is higher and the original revision cannot be established. Historical reads remain available. No admission revision is backfilled. |
| Reservation already incurred | Settle on the existing reservation with its original identity. Duplicate settlement does not charge twice. An unresolved amount remains committed. |

## Verification

Node `24.21.0`, pnpm `11.7.0` and loopback PostgreSQL `16.16` on Darwin arm64 with `en_US.UTF-8` collation. No trial used a provider endpoint. Set `SOPHIA_DISPOSABLE_DATABASE_URL` only to a disposable database before running these commands. The private command receipts, machine-only fixture drivers and rejected-revision evidence are held with the coordinator.

```sh
pnpm install --frozen-lockfile
pnpm toolchain:check
pnpm --filter @sophia/dsh-bundle run build
pnpm exec prettier --check apps/api/src/design.db.test.ts packages/persistence/src/dispatch.ts
pnpm exec oxlint --type-aware apps/api/src/design.db.test.ts packages/persistence/src/dispatch.ts
pnpm exec tsc --noEmit -p tsconfig.json
node scripts/db-test.ts
node scripts/with-postgres.ts node --test --test-concurrency=1 \
  --test-name-pattern='CON migration preservation' packages/persistence/src/conversation-runtime.db.test.ts
node scripts/with-postgres.ts node --test --test-concurrency=1 \
  --test-name-pattern='funding of a queued native Design create|a design’s model-call accounting' apps/api/src/design.db.test.ts
node scripts/with-postgres.ts node --test --test-concurrency=1 \
  apps/api/src/design.db.test.ts packages/persistence/src/conversation-runtime.db.test.ts \
  packages/persistence/src/research-allowance.db.test.ts packages/persistence/src/retry-failed-design-install.db.test.ts \
  apps/worker/src/runtime-dispatch.test.ts
```

- Toolchain, bundle build, formatting, targeted lint, typecheck and whitespace checks passed. The repository SQL runner passed **124 migrations and 16 SQL files**. Migration `0148` SHA-256 is `6f7764cf41f88218f967f0388873bfcfb2dbb15f6bf8b20e117f912de868c377`.
- CON preservation passed **8/8**, including byte-identical shared definitions after their already-approved insertions are normalized. The focused Design suite passed **5/5**. It covers concurrent disable, denial recovery under the original lease, API-role refusal, Hold/Resume, legacy rows and settlement replay. The combined Design, CON, research and worker regression suite passed **185/185**.
- An additional upgrade run using genuine pre-0148 queued work passed **1/1**. The revised worker dispatched on the old schema. After applying 0148 it delivered the pre-existing design under the unchanged grant at revision 1 and refused the one whose original revision was unknown. The native accounting probe passed **1/1** with uncertain usage preserved during disable and the original amount settled once after replay.
- A dedicated old-worker probe passed **1/1** using both worker dispatch source files from `65a8df1ce` with the new database. The old worker delivered an independent design in the same pass where it recorded a lost dispatch for the stale design. The stale design remained unissued. After lease expiry/reconciliation it returned to pending and a second old-worker pass again left it unissued and unfinalized. The checked wrapper then recorded terminal denial under the same current lease.

## Integration and rollout

Compared complete GitHub file lists and relevant SQL hunks. [#518 `89aebbc1a`](https://github.com/davidelaverga/Sophia/pull/518/files) has migrations `0092`–`0102`, including A48 definitions `0094` and `0100`. [#519 `8f7770bf8`](https://github.com/davidelaverga/Sophia/pull/519/files) has migrations `0104`–`0118`. Its `0105` and `0109` replace `dispatch_runtime_outbox`, its `0109` replaces `runtime_design_reserve`, and its runtime worker continues through the same persistence entry point. The #519 dispatcher still inserts into `runtime_commands` and receives the same project/outbox/lease tuple. Neither PR edits the candidate files at the inspected heads. The candidate adds separate hooks and leaves the shared definitions in place. A later combined candidate needs its own ordering/checksum review and regression tests.

Stage the checked worker **before** migration `0148`. It uses the old dispatcher only while the new function is genuinely absent. If the migration commits between detection and that call, the trigger's rolled-back refusal lets it retry the checked wrapper under the same lease. Drain old worker processes before activating `0148`. Continued mixed workers after activation are unsupported because an old worker can keep requeuing a denied row. The same-pass independent delivery in the probe does not establish a bound on delays under a large stale backlog. If an old worker is found after activation, stop its claims and let the checked worker recover the expired lease and record the refusal. Keep the insertion guard in place. The approved release operator must bind the actual worker epoch, migration checksum and recovery plan in the existing release mechanism before effects. [Release trust](../coordination/SOPHIA-INC-2026-11/RELEASE_TRUST_AMENDMENT.md).

## Remaining obligations

Ready for independent source review of this narrow local candidate. Production deployment, live Finch, operator-funded qualification and M2 acceptance remain pending. A broader fence would need to bind reviewer and active designer reservations to the applicable immutable funding revision, settle or stop in-flight work under the original policy, and coordinate overlapping provider usage and reservation changes in #519. Reconcile this with Luis before implementing that scope. No M1 diff, payer selection, funded allocation or hosted state changed.
