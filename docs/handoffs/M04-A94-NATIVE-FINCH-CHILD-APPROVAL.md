# M04 native Finch child approval

Goal and attempt — M04-DTB, private A94 implementation and signed disposable PostgreSQL verification.

The executor used the repository's synthetic Finch holder, release records and loopback runtime.

## Signed approval

Request a version's `feedback/preview-permits` lease, serve its `document.html` through the product preview handler, and submit an explicit signed `POST /api/v1/projects/{projectId}/explore/sessions/{sessionId}/approvals`. Include the exact child version ID, its manifest digest, the current session revision, explicit acceptance criteria and the lease's `viewId`. Retry with the identical body and idempotency key. A93 advances the retained lineage to 2 while the session revision stays 1.

0175 uses the publication fence for fresh approval and locks the output files and both producing runs' released inputs. The existing A93 verifier checks the package, its canonical digest, the run's retained result and the exact parent and release lineage. Only the exact holder's served, unexpired lease can support a new approval for the retained head. The existing approval table holds the receipt and an immutable private authority record. That record retains the served-view digest and timestamps, lineage, entry, package, producing run and grant, revision binding and release records.

An identical retry recovers the original receipt while the child package is currently visible, including after the view expires or a successor becomes the retained head. Revocation closes replay and hides the approval from the session projection while retaining the underlying record. The original signed note approval and handoff continue to use their existing request and receipt.

## Exact disposable evidence

Two concurrent explicit requests returned that one approval. Its criterion was “Only the chief engineer can submit a nonblank explanation before shore assigns.” HEAD, download and feedback left approvals empty. Fresh requests with a historical, wrong, expired or unserved proof, the B1 manifest, the wrong session revision or another actor could not approve. The test appended a synthetic invisible successor while the fresh approval waited on the publication fence. A93 produces B2 only. The fresh approval failed on lineage, while an identical retry recovered the original receipt after view expiry. Child-only revocation closed fresh approval and replay and preserved signed historical B1 access.

Approval and identical retry added zero dispatches, reservations, usage, spend, Build grants, bindings, transfers or returns. The test checked the other fixture's artifact counters and the approved record's immutability.

## Reproduction

Run against a fresh loopback PostgreSQL 16 cluster with `SOPHIA_DISPOSABLE_DATABASE_URL` set.

```sh
pnpm install --frozen-lockfile
pnpm --filter @sophia/dsh-bundle run build
pnpm contracts:check
node --test apps/api/src/native-interactive.db.test.ts
node --test --test-concurrency=1 apps/api/src/managed-explore-source-package.db.test.ts apps/api/src/founder-build-handoff.db.test.ts
node --test --test-concurrency=1 apps/api/src/managed-explore.db.test.ts apps/api/src/managed-explore-feedback.db.test.ts
pnpm test:sql
```

The native suite passed 26 database cases with one optional Studio browser case skipped. The incumbent source-package and owner-Build suites passed 9 cases. The Managed Explore and feedback suites passed 11 cases. PostgreSQL applied 149 migrations and passed 16 raw SQL test files. The API, persistence and contracts typechecks and contract generation check passed.

The starting evidence was the M04 interactive-prototype brief, the native-version-to-owner-Build report and the signed B2 diagnosis on the A93 base. That diagnosis reached a served native B2 and the incumbent approval writer returned 404 at its note-source lock. The evidence above uses a fresh signed disposable fixture.

## Remaining Build dependency

The separately authorized owner transfer still needs native-origin admission against the exact approval and its retained authority, plus material assembly from the native child package, accepted Brief, releases and direction evidence. The note-based handoff requires a note seed and the existing owner Build lane still requires its separately granted destination, repository and recipient authority. Studio approval controls, release, and independent in-app qualification are later steps.
