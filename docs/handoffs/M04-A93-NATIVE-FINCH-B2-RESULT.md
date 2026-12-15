# M04 native Finch B2 result retention

Goal and attempt — M04-DTB, private A93 implementation and disposable acceptance.

This implementation uses only invented release and runtime identities. The disposable service assigns a native session to each admitted child.

## Runtime contract

Call `POST /v1/runtime/native-interactive/revision-result` through `ServiceTransport.interactiveRevisionResult(request, signal?)`. The request uses the signed B1 result envelope and requires the A92 `bindingSha256`. Use the original run ID, delivered command ID, attempt ID, authority epoch and runtime-assigned native session, and submit before the terminal observation. Keep one stable submission ID and the same exact body for retry. The child operation derives the artifact, parent and direction from the admitted binding. The declared direction ID must match that binding.

The typed response `NativeInteractiveRevisionResultReceipt` uses the A89 receipt properties. Its result has the original Explore session and direction, the new version ID and entry, manifest and package digests, the B1 `parentVersionId`, and `lineageRevision: 2`. The same pointer appears on the existing signed progress read for the producing child. The A89 endpoint continues to use its original request and receipt.

The existing signed source-package endpoint serves `sophia.prototype-source.native.v2` for the child. The manifest includes the producing child run and grant, exact original A91 parent package and file descriptors, saved feedback ID, feedback body digest, explicit feedback release ID and the four separately released parent files. The feedback body's text remains on its original authorized feedback and runtime input paths. The B1 package and feedback receipts keep their original identities.

## Authority and readback

0174 reuses A92's child binding, release locks and fresh admission authority. The additional historical check requires the frozen source and feedback releases and the parent package to remain readable. Expiring an installation leaves the retained file readable for an authorized member. Signed runtime replay also requires the original active lease and qualified installation. A89's allowance guard admits publication only when no model call remains open and every unverified amount is still fully held. The same transaction appends the version, links the exact run, and closes new work under the attempt.

The version entry check protects the existing signed session, preview and feedback paths. An ordinary retained B1 read remains available when a child-only release is revoked. Both versions use the same session and direction. The retained root session, direction, result, version and package rows remain immutable.

## Disposable runner

```sh
pnpm install --frozen-lockfile
pnpm --filter @sophia/dsh-bundle run build
pnpm contracts:check
SOPHIA_DISPOSABLE_DATABASE_URL="postgres://postgres@127.0.0.1:51953/postgres" \
node --test --test-concurrency=1 apps/api/src/native-interactive.db.test.ts
SOPHIA_DISPOSABLE_DATABASE_URL="postgres://postgres@127.0.0.1:51953/postgres" node scripts/db-test.ts
```

Testing uses the tracked Finch behavior, vectors and B2 rendition, with a marker on the version's component. The optional signed Studio check uses `SOPHIA_TEST_FINCH_FEEDBACK_BROWSER` and `SOPHIA_TEST_FINCH_FEEDBACK_TLS_DIR` with an isolated localhost certificate named `preview.crt` and key named `preview.key`. All scenarios use disposable fixture authority.

## Evidence

Four focused signed database cases passed. The enrolled child delivered its own command, published B2 through the typed loopback transport and reopened that exact version through signed package and preview reads. A lost acknowledgement and two concurrent retries returned one durable child result. The subsequent terminal event left the exact replay readable and the USD 0.05 synthetic hold intact, with actual charge unset and zero new dispatches. A generic terminal before publication, a mismatched runtime, binding or direction, and revoked input could not publish. Revoking the child-only feedback release closed B2 package, preview, progress and replay while B1 stayed readable byte-for-byte with its original feedback. Chromium opened historical B1 after actual B2 retention and preserved the B1 draft and saved feedback at 1,440 and 390 pixels.

The repository SQL runner passed 148 migrations and all 16 raw test files, including the contribution runtime selector inventory. The 14 focused contract and snapshot tests passed. The recorded transport bundle archive digest `b809800d48e4972e1eece852a25284d56dee28c2649e8bf717d0ec828d71f08f` reproduced offline.

The installed B2 tool, Studio start and navigation integration, and M04 live qualification remain with their assigned owners. This run used zero upstream calls and zero spend.
