# M04 Finch B2 Studio interaction

Goal and attempt — M04-DTB, private Studio revision from the served Finch B1, attempt 1.

## Outcome

On the served B1, Studio offers a terms check for the saved version comment. The check challenges the current preview, reads the current accepted Brief, calls signed A91 preflight, and matches its response to the parent and exact saved receipt before asking A92 for a quote. The review shows the original version, comment, current Brief, named resource and model, payer, and enforced USD ceiling. An unchecked confirmation gates each quote. The preview is challenged again before sending.

The tab holds the original path, key and body before sending a start. Its held state can resend the original request after reload. A typed stale reply releases that request for another terms check. An uncertain reply keeps the original request. A signed receipt binds the progress read to the admitted child. The separate B1 draft remains editable while progress is checked. A retained child is offered from B1, and explicit navigation opens its exact address. Returning to B1 brings back its saved receipt and its separate draft. The project and version access fences govern both.

The new UI is behind `VITE_SOPHIA_NATIVE_INTERACTIVE_REVISION=1`. Its signed quote and admission also require the existing `nativeInteractiveRevision` API composition switch and qualified child authority. This candidate keeps the switches at their private defaults.

## Evidence

Chromium exercised both widths with keyboard confirmation, signed APIs and the normal isolated preview host on PostgreSQL 16.15. The initial no-resource quote created zero work. At 1,440 px, reducing the cap from USD 0.400000 to USD 0.125000 produced a typed 409 and required fresh confirmation. At both widths the runner dropped the first durable 202, then reloaded and resent the exact body and key. Each database had one child attempt, one dispatch and one retained B2. The child ledger recorded no reservations, holds or spend.

The real B2 iframe passed F03–F08, including all four F04 whitespace cases. The room was reachable while the child was queued. B2 became available while the B1 address and the separate edited draft were still active. The browser opened B2 explicitly and fetched the byte-checked result. It then returned through version history, reloaded B1, verified the original rendition digest and acknowledgement behavior, recovered the comment and draft, and submitted the separate draft to B1 without creating another child. This covers the B2 leg of F09 and F10. A signed viewer demotion closed the Explore surface on reload.

The local evidence directory is `.artifacts/finch-b2-studio`. It contains the signed result identities and digests, test logs, and desktop and phone captures for terms, recovery and availability.

The signed native suite passed 27 checks. The B1 entry and managed preview navigation suites passed 12 and 16 browser tests. The 15 focused unit checks, contract regeneration check, workspace typecheck, Studio build, and changed-file Prettier and type-aware Oxlint passed. The signed suite uses the following command after starting a disposable PostgreSQL server and preparing the localhost preview certificate.

```sh
SOPHIA_DISPOSABLE_DATABASE_URL="$DISPOSABLE_PG_URL" \
SOPHIA_TEST_FINCH_FEEDBACK_BROWSER="$CHROMIUM_EXECUTABLE" \
SOPHIA_TEST_FINCH_FEEDBACK_TLS_DIR="$LOCALHOST_TLS_DIR" \
SOPHIA_TEST_FINCH_REVISION_EVIDENCE="$EVIDENCE_DIR" \
node --test --test-concurrency=1 apps/api/src/native-interactive.db.test.ts
```

The two tracked behavior files matched the original control files byte for byte. SHA-256 values were `1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506` for the behavior contract and `2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86` for the vectors. The exact original comment SHA-256 was `8b9f19d5ae7bfa0c6b7c1e4a4154046378b7a8f8e0f4385b14ed954b5b4e65d5`.

## Contract boundary

A92 child status is available through the signed progress read. The original B1 receipt endpoint returns 422 for a child run, so Studio keeps the signed child start reference and reads progress with it. An otherwise eligible current Brief that supersedes the one bound to B1 can fall outside the Mission reader’s latest ten decided items. For example, ten newer decisions can evict that Brief’s decision from the list while the Brief remains current. The frame carries the decision ID for display. A91 additionally needs its revision, so Studio holds terms when it cannot read that revision. The same Brief as B1 can use the exact signed decision revision in the B1 session.

## Remaining obligations

The feature remains gated pending independent source, in-app and visual review. The disposable test exercises the signed API, worker dispatch and real served previews with scripted result transport. Installed B2 execution, owner-backed live qualification, and the B3 leg of F09 remain open.

[Finch B1 Studio](M04-FINCH-PRIVATE-STUDIO-ENTRY.md) · [A91 preflight](M04-A91-NATIVE-FINCH-B2-PREFLIGHT.md) · [A92 admission](M04-A92-NATIVE-FINCH-B2-ADMISSION.md) · [A93 result](M04-A93-NATIVE-FINCH-B2-RESULT.md) · [Signed browser crossing](../../apps/studio/e2e-served/native-finch-revision.ts)
