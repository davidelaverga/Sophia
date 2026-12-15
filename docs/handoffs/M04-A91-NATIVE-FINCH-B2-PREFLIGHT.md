# M04 native Finch B2 revision preflight

M04-DTB, first bounded B2 API slice. The issuer, members, resource, payer, usage ceiling and native session in the evidence are disposable fixtures.

## Outcome

The signed actor can post to `/api/v1/projects/{projectId}/explore/sessions/{sessionId}/versions/{versionId}/revision-preflight`. The closed request carries the A81 feedback ID, expected lineage revision, accepted mission and decision revisions, decision ID and expected rendition and manifest hashes. Migration 0172 verifies the owner and live editor access through the existing Explore read authority. It checks the immutable native result link, root and selected direction, verifies the retained package and its files, and matches the exact saved A81 receipt. Any successor in the version sequence makes B1 stale for this operation. The original signed feedback remains readable under its existing authority.

The response binds the project and actor, exact artifact, session, version, direction and producing run, entry and manifest digests, package digest and file identities, feedback receipt and exact UTF-8 body digest, current accepted Brief and current matching Brief release identities. The parent still has to pass its original release checks. A newer accepted Brief can be bound once its own exact sources have matching releases under the parent grant. The prior temporary render proof can expire because A81 already retained the served receipt.

A successful read returns `target_ready` and an admission state of `unavailable` with reason `child_execution_authority_unavailable`. The SHA-256 fingerprint addresses the canonical target. The interface supplies zero child execution authority. The endpoint runs under the API role in a repeatable-read, read-only actor transaction with `private, no-store`. The preflight is available in the existing admissions-off API composition once 0172 is installed. It takes no idempotency key and creates no durable receipt. The existing B1 entry points retain their own schema readiness check.

## Evidence

Commands used Node 24.21.0, pnpm 11.7.0 and disposable loopback PostgreSQL 16.13. The fixture retained B1 through the signed A89 runtime result transport, checked the exact download bytes, served the sandboxed document through its normal content handler and submitted the original chief-engineer/nonblank instruction through signed A81. It compared the source package to the preflight and recomputed the binding digest from the wire response.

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
```

The signed native and legacy suites passed 32 checks. The optional Studio browser feedback case was skipped in this API run. The signed legacy checks reopened the old feedback and authored packages and read the founder Build handoff after fresh Managed Explore spending closed. PostgreSQL applied 146 migrations and passed 16 SQL test files. All three native interactive unit checks, workspace typechecking, contract generation checks, and changed-file lint and formatting passed.

The signed fixture covers unsigned access, wrong member and project, missing or foreign feedback, stale Brief and decision, mismatched rendition or manifest, advanced lineage, ineligible package bytes, revoked current and frozen releases, and removed membership. The original receipt survives preview expiry. Same-key, concurrent and admissions-off reads return identical bytes. A currently usable B1 quote cannot turn the binding fingerprint into execution terms. The B2 start path is absent.

Before and after the signed reads and refused B1 substitution, the fixture retained one B1 run, result, version, attempt, allowance, command, dispatch and saved feedback. It recorded zero new events, sources or permits. Reservations, usage records, approvals, Build exports and Build returns stayed at zero. Held, reserved and spent amounts stayed at USD 0.000000. The HTTP call trap observed zero requests during the preflight crossing.

The original behavior contract and vectors matched the repository fixtures byte for byte. Their SHA-256 values are `1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506` and `2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86`.

## Remaining obligations

- **Child admission.** The owner must qualify the exact B2 provider and route, measured tool set, payer and enforced child ceiling. Release the accepted Brief inputs, the exact private B1 package and the saved feedback to that child capability. Existing releases prove display and provenance here. Bind the release set and new funding in the eventual start operation, recheck under the project and session fence, and allow at most one in-flight child for the parent and direction. Preserve exact historical start replay after authorization is rechecked. Recheck live authority at dispatch and publication.
- **Runtime and publication.** The installed Finch tool submits B1. B2 needs its own qualified operation and revision-scoped context, with submit-before-terminal and exact lost-ack handling. A89's result writes a new session and version 1. Its source-package contract requires a null parent and its reader ties the package's producer to the root session run. Extend retention with child-run provenance, an append-only version and same-session/direction lineage, and recheck all child reads against the actual producing run. Keep B1 and its receipt immutable.
- **Acceptance.** A91 exercises the signed read path on fixtures. B2 behavior F03–F08, the same-session historic and stale-view cases F09–F11 with an actual child, and Studio acceptance at both widths remain open. No owner-funded or production activity took place. Integration and independent source review belong to the coordinator.

[Finch behavior fixture](../../apps/api/src/fixtures/finch-explore-source/behavior-contract.json.fixture) · [Finch vectors](../../apps/api/src/fixtures/finch-explore-source/test-vectors.json.fixture) · [A90 B1 qualification](M04-A90-INSTALLED-FINCH-RESULT.md) · [Signed test](../../apps/api/src/native-interactive.db.test.ts)
