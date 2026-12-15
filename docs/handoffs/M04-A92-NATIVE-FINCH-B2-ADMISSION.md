# M04 native Finch B2 quote and start

M04-DTB, bounded child admission. The issuer, members, installation advertisement, payer, ceilings, source releases and runtime lease used for this crossing are disposable fixtures.

## Outcome

The original A91 preflight remains a private read. A92 adds signed `POST /api/v1/projects/{projectId}/explore/sessions/{sessionId}/versions/{versionId}/revision-quote` and `POST …/revisions`. The quote repeats the exact A91 confirmation with `bindingSha256`. Start adds the quoted `grantId` and `termsId` and uses `Idempotency-Key`. Read the canonical job projection at `GET …/native-interactive-runs/{runId}/progress`. The child switch is `AppDeps.nativeInteractiveRevision` and defaults to off. The server composition leaves it off.

Child terms bind the A91 fingerprint, current accepted Brief and releases, the four exact private parent package files, an explicit feedback release, and the qualified resource, role, tool, egress, sandbox, lease, payer and hard ceiling. Provider and payer can be shared explicitly when the owner-backed authority permits it. The terms use the lesser of the child, task, account and project headroom. Active and unresolved child allowances count at their full ceilings for child admission and live authority checks. The canonical ledger commits model reservations and retained uncertainty under those bounds.

The project fence makes competing starts share one lineage decision and permits one in-flight or unresolved child for the parent and direction. Start inserts one existing native run, goal, attempt, task, allowance, command and outbox row. A lost response can recover the same admitted receipt under the original key, after rechecking current read access to the frozen inputs. A body or path change conflicts. A later installation loss or child release revocation can deny dispatch while the original receipt stays readable to its still-authorized actor.

The worker uses the existing checked dispatch entry. It rechecks current lineage, funding, source releases and qualified installation before writing a command. The command carries opaque identifiers and the binding digest. The signed child runtime must acknowledge delivery before context or reservation. Context pages admit the exact released source identities, while the initial context provides the text read from the original A81 row and its stored digest. The admission record retains the feedback ID, metadata and digest. The A89 result operation refuses the child. No result or version is created here.

## Evidence

Commands used Node 24.21.0, pnpm 11.7.0 and disposable loopback PostgreSQL 16.13.

```sh
SOPHIA_DISPOSABLE_DATABASE_URL=<disposable-pg16-url> node --test --test-concurrency=1 \
  apps/api/src/native-interactive.db.test.ts \
  apps/api/src/managed-explore-feedback.db.test.ts \
  apps/api/src/managed-explore-source-package.db.test.ts \
  apps/api/src/founder-build-handoff.db.test.ts
SOPHIA_DISPOSABLE_DATABASE_URL=<separate-disposable-pg16-url> pnpm test:sql
pnpm typecheck
pnpm contracts:check
node --test tests/unit/native-interactive.test.mjs
npm_config_offline=true pnpm artifacts
```

The signed positive crossing retained B1, served its exact preview, saved the original Finch feedback, and verified the A91 and A92 read responses against the written records. Two fresh start keys yielded one 202 and one 409. The winning key recovered its exact receipt in the disabled composition. The worker wrote one child create. The wrong runtime and pre-delivery context were refused. The delivered child could read the exact released inputs and no unrelated project source. An incorrect provider and an over-ceiling reservation were refused. One synthetic USD 0.01 reservation settled to an uncertain hold with zero spend. The fetch trap recorded zero calls. A B1 result submission for the child was refused, with one original B1 version and result remaining.

The adverse fixture reported USD 0.25 of remaining account capacity after a USD 0.35 uncertain B1 hold against the shared USD 0.60 fixture account. A lower project ceiling reduced the child quote to USD 0.125 and invalidated the earlier terms. Revoked feedback authority and a changed installed role each prevented a pending child from dispatching. A later version blocked a new start while the exact historical receipt remained available. Loss of parent release or project membership closed that replay. The quote rejected read-only and B1 tool advertisements and a wrong child fingerprint. The native and legacy readers continued to use their existing receipt identities.

The generated `NativeInteractiveRevisionFile` descriptor uses the canonical lowercase UUID pattern for `sourceId` and preserves the A91 file fields. The standalone runtime validator needs no UUID format plugin. Signed child context matched the A91 file descriptors and the generated validator accepted the exact response. The offline build reproduced the new wire-only bundle archive SHA-256 `5047a9d567e587dbfd5136ce8f18d4ca72350cc8ef559846fd63019674c4474d` and the existing Darwin DSH tree digest.

PostgreSQL applied 147 migrations and passed 16 SQL test files. The focused signed admission, worker and authority crossings passed, as did the three native interactive unit checks, contract regeneration, typechecking, changed-file lint and formatting.

## Remaining integration

- The installed runtime lane must compose the B2 role and tools with the measured B2 route, executor closure, sandbox and egress, and prove command, context and metered tool behavior on the joined candidate. The disposable signed hello in this slice demonstrates server qualification and delivery.
- A93 must implement `/v1/runtime/native-interactive/revision-result` and independently validate the child and its delivered command. The server must append exactly one child to the same session and direction, with B1 as its immutable parent, and project the genuine result out of the canonical run. Exact lost-ack retries must recover the same child result under authorized history. Publish while the attempt is live, then conclude the runtime turn. A92 exposes `native_interactive_revisions` and `lock_admitted_native_interactive_revision` for the result writer's project-fenced validation.
- The joined installed and Studio acceptance must exercise original Finch F03–F08 and reopen the same B1 for F09–F11. Owner-backed live qualification and integration remain pending. This slice used only disposable resources.

[A91 preflight](M04-A91-NATIVE-FINCH-B2-PREFLIGHT.md) · [Installed B2 producer](M04-INSTALLED-FINCH-B2.md) · [Signed fixtures](../../apps/api/src/native-interactive.db.test.ts)
