# M04 native Finch B1 publication

Goal and attempt — M04-DTB, private A89 implementation and disposable acceptance.

The test runtime, grant, resource, payer reference and source releases are synthetic. The runtime generates a fresh execution binding and session for each admitted test.

## Publication

A89 installs the runtime result POST and the signed run progress GET. The runtime request names the delivered create command, its authority epoch, run, attempt, native session, accepted Brief hash and source digest. The project and runtime lease serialize the operation with terminal observation, current-source withdrawal and control. The transaction verifies those identities from the existing records, turns one exact result into a native Explore direction and root version, and updates the existing goal, attempt and job. The runtime obtains the submission identity from its command and signed context. The transaction takes the original terms from A88 and keeps the actor-scoped admission receipt separate from the result. The progress GET and signed project snapshot use the same projection. An ended job without retained bytes supplies no version link. An uncertain runtime outcome stays distinguishable.

The accepted and released Brief binds the B direction UUID and the two evidence hashes on separate lines. The exact Finch documents are validated independently against these digests. The authoring surface limits mission notes to 2,000 characters, so the proof travels in the Brief as digest references and in the result as original bytes.

```text
Finch B1 direction B <selected direction UUID>
Finch B1 behavior SHA-256 1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506
Finch B1 vectors SHA-256 2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86
```

The same Explore session, direction, version, private file and preview tables serve both origins. The tagged native package retains the accepted input, exact source release set, runtime and command provenance, parent, component IDs and descriptors. Source and export have different file IDs even when the profile declares identity. The separate signed package route returns inert JSON and independently checks the actor and exact file. The preview permit grants only the rendition. A native session creates zero legacy turns, funding debits, retention dispatch receipts and approval rows.

A88 acknowledges terminal usage uncertainty and retains the full amount. Under the approved A89 rule, an authorized, exact B1 can be retained once the attempt has zero open reservations and every unverified amount is still fully held within the original cap. The same transaction closes new calls for the attempt. The result and progress expose accounting at retention separately from artifact availability. The transaction writes no billing settlement, allowance release or new dispatch. It rejects unbacked holds, cap drift, unreconciled overruns, loss of execution authority and a generic terminal event received before publication. A real paid producer and model-facing publication tool still require their own qualification.

## Runner

In the candidate worktree, use an isolated PostgreSQL 16 database URL and an installed Chromium executable. The API listens on loopback. The browser test uses two loopback origins with the existing content handler and real navigation headers. The API mints its permit using the configured synthetic HTTPS origin. The local browser exercises the permit path, head integrity check, shell handshake and opaque document through loopback without contacting a hosted preview listener.

```sh
pnpm install --frozen-lockfile
pnpm --filter @sophia/dsh-bundle run build
SOPHIA_TEST_FINCH_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
SOPHIA_DISPOSABLE_DATABASE_URL="postgres://postgres@127.0.0.1:58439/postgres" \
node --test --test-concurrency=1 \
  apps/api/src/native-interactive.db.test.ts \
  apps/api/src/managed-explore-source-package.db.test.ts \
  apps/api/src/managed-explore-feedback.db.test.ts \
  packages/persistence/src/managed-explore-dispatch.db.test.ts \
  packages/persistence/src/managed-explore-pilot-budget.db.test.ts
```

The suite consumes the tracked exact Finch behavior, vectors and B1 fixture already used by A83, checking the publication path on A89. The original fixture hashes are listed above. It exercises signed Brief/release admission, delivered runtime authority, split and identity byte retention, concurrent exact replay, rejection of changed output and stale authority, private package and preview permissions, withdrawal, and the known terminal and uncertain paths. The executable fixture makes the shore assignment available only after vessel acknowledgement. No upstream calls, spending, production changes, pushes or deployment were part of the run.

## Disposable evidence

The focused PostgreSQL 16.13 sweep passed 42 cases, including all six A89 cases. Chromium 158.0.8127.108 proved the shell handshake, opaque document, blocked outbound fetch, vessel acknowledgement before shore assignment and the initial B1 state after browser reload. The same signed project opened the normal Tasks page and reloaded the `#todo` address at 1,440 and 390 pixels. The inner Explore host minted only the exact addressed version, withheld a missing or unauthorized version, and reported an explicit picker selection. The browser also pressed Enter to switch a retained note session from v2 to v1, back to v2 and back to v1. Focus reached the newly mounted heading after each addressed switch. The v1 feedback editor restored its existing draft, and the v2 editor was empty. These addressed checks exercised the inner callback and remount independently of the outer route.

A local forwarding socket dropped a valid result acknowledgement after commit. Concurrent retries returned the same receipt. Reopening kept the same synthetic reservation, null actual charge, USD 0.05 hold, USD 0.40 cap, payer, one command and one dispatch. Both competing reservation fence orders passed. A completed turn without verified result bytes still ended without a version. The A83 upgrade test kept the original note session response, v1 package response, artifact bytes and pre-existing preview permit through A89.

The inner Explore reader replaces a definitively refused session with an unavailable state scoped to this actor, project and session. A later inconclusive read leaves the refused session closed. Only a fresh authorized read restores its workspace. A transient failure while the session is still authorized keeps the preview available and offers a status recheck. The browser runner verifies these transitions at 1,440 and 390 pixels, including a real frozen-source release revocation with a still-readable signed project snapshot and a canceled older successful read. It checks recovery separately with a temporary refusal followed by an authorized read because the original frozen release cannot be unrevoked.

The Studio snapshot validates the additive progress object in one pass. Stages require their own reason or result without dropping known fields while trying alternate object shapes. Every stage passed the current Studio parser. The generated client from the exact A88 parent read all seven new responses by dropping the additive property.

The test catalog includes the exact #646 inventory delta from `0dd60f81ba6244f5b5e0c8544b91d5843b0f5e2f` and an additional guard for A89's grant-bound progress selector. The guard checks actor visibility, the exact grant and runtime IDs, and the current qualification. A89's runtime write uses the existing token- and lease-scoped resolver. The SQL guard continues to refuse unclassified selectors. The designated worktree passed all 16 raw SQL files across 142 migrations. A disposable overlay with Room migration 0167 passed the same 16 files across 143 migrations. Clean pre-build lint on the original A88 parent reports two inherited direct calls into the absent bundle `dist`. A89's transport test loads the bundle after build without depending on an emitted module at lint time.

## Studio handoff

The Work snapshot exposes `nativeInteractiveRuns` for the originating member and omits the private execution goal. The Tasks owner can show the run stage and separate accounting status, refreshing through the existing snapshot invalidation. The outer navigation owner can open the returned `sessionId` and `versionId` for `draft_ready` and pass `addressedVersionId` and `onAddressedVersion` to `ManagedExploreSession`. The addressed host uses a neutral Explore heading until the session confirms a legacy origin. The native host uses the accepted Brief revision and the existing signed preview. Note-based entry and historical feedback continue to use their existing controls. The signed package client can use the separate source-package and exact-file APIs. Outer navigation, projected task rows, native review writes, B2, Build and presence are other owner work. M04 remains open.
