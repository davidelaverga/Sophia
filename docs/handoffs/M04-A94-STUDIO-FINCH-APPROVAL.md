# M04 native Finch approval in Studio

Goal and attempt — M04-DTB, private Studio follow-through on A94.

The executor used local Chromium, the normal Studio route, a synthetic signed Finch holder, disposable PostgreSQL 16, and the repository's loopback API and isolated preview host. The B2 fixture uses runtime unit `sophia-runtime-finch-b2-fixture`.

## Outcome

The native Explore preview offers version-scoped acceptance criteria for its current retained child. Explicit submission checks that the signed view digest describes the permit loaded in the iframe, revalidates the lease against the content host, and challenges the displayed document through the existing preview shell. Studio sends the exact version, manifest, session revision, acceptance criteria and served-view digest to the signed approval endpoint. Migration 0175 remains authoritative for current access, served status and retained lineage.

Once a request has been sent, an unknown outcome is recoverable through an explicit retry. The tab keeps the exact request and key under the account, actor, project, session and version identity. A successful replay can read the original receipt after view expiry. Studio displays the retained criteria after reload. The note-backed form still submits through its existing review flow and native B1 uses its existing separate feedback and draft. Owner Build requires the separate downstream authorization and Studio binding.

Source references are the [A94 signed child approval handoff](M04-A94-NATIVE-FINCH-CHILD-APPROVAL.md), [A93 retained B2 handoff](M04-A93-NATIVE-FINCH-B2-RESULT.md), [0175](../../db/migrations/0175_native_interactive_child_approval.sql), and the [signed Explore routes](../../apps/api/src/routes/managed-explore.ts).

## Verification

Run the signed browser cases against a fresh loopback PostgreSQL 16 cluster. Set `SOPHIA_DISPOSABLE_DATABASE_URL`, `SOPHIA_TEST_FINCH_APPROVAL_BROWSER` and `SOPHIA_TEST_FINCH_APPROVAL_TLS_DIR`. The TLS directory holds a disposable localhost `preview.crt` and `preview.key`.

```sh
pnpm install --frozen-lockfile
pnpm --filter @sophia/dsh-bundle run build
node --test --test-name-pattern='approves and reopens the exact served|approves one exact served native|preserves newer native Finch recovery' apps/api/src/native-interactive.db.test.ts
node --test --test-concurrency=1 apps/api/src/managed-explore.db.test.ts apps/api/src/managed-explore-feedback.db.test.ts
pnpm --filter @sophia/studio exec playwright test -c playwright.managed-explore.config.ts journey.spec.ts
node --test apps/studio/src/app/held-in-tab.test.ts 'apps/studio/src/features/explore/*.test.ts'
pnpm --filter @sophia/studio typecheck
pnpm --filter @sophia/api typecheck
pnpm contracts:check
```

Browser coverage includes Tab and Enter, historical B1 draft readback, child release withdrawal, and saved criteria on a normal reload at 1440 px and 390 px. Both widths held approval at zero during opening, editing and an unserved document. An expired served view also sent zero approval writes. The phone run discarded the response after the signed endpoint committed. After expiring that view and reloading, the explicit retry used the identical body and key and recovered the one stored approval.

Database checks recorded zero added dispatches, commands, reservations, allowance usage, spend, Build grants, bindings, transfers or returns. Each signed fixture retained one approval.

The Managed Explore API and feedback regressions passed 11 tests. The note-backed Studio journey passed 16 tests, and the Explore unit suite passed 16 tests. The Studio and API typechecks, touched-file Prettier and type-aware lint checks, and contract generation check passed.

## Signed fixture results

Both approvals retained session revision 1 and lineage revision 2. The rendered entry SHA-256 was `5f5cbdac5e9a348945c91ccab0bc1e834ecd6056b86795933c5434256a651018`.

## Recovery storage follow-up

Independent review found a regression. Chromium accepted a fresh POST while same-tab session storage was full. After a response loss, the tab could no longer offer the original intent on reload.

Native Studio now reserves the exact account, actor, project, session, version, manifest and entry slot before sending. It reads back the complete key and body and preserves any earlier pending request. A failed write or readback keeps the entered criteria in the live form and leaves the approval available for another explicit press when the tab can retain it. The recovery gate precedes the request and its sending state. After a confirmed write, existing recovery still uses the original body and key.

The signed phone case fills Chromium session storage to quota, checks the recovery message and live criteria, and reloads with the quota still exhausted. The browser records zero approval POSTs through that sequence. Once storage is available and the user deliberately submits again, the same test drops the committed response, expires its view, reloads and retries the exact stored request. Scoped storage tests exercise denied writes, failed readback, existing pending requests, actor isolation and version isolation.

The targeted note-backed browser cases passed at both widths. The storage and Explore suites passed 29 tests. Studio typecheck and touched-file type-aware lint passed.

Independent testing of the earlier candidate also passed the intercepted note-backed compatibility checks at both widths and identified quota as the only approval blocker.

## Correlated completion follow-up

Independent review found a regression. A delayed signed 409 for an earlier submission erased a different request that had already been stored by a remounted preview.

Native completion now compares the complete request key and body in the original account, actor, project, session and version slot before clearing the held request or refreshing its session. The same check applies after success and definitive rejection. A mounted preview runs one explicit retry at a time. An ambiguous response leaves its held request available for explicit recovery.

The signed browser cases hold the real earlier response while reopening B2 and retrying the earlier intent. A later request enters the unknown state under a distinct key and criteria before the earlier response is released. The tests compare the later key and body before release, after delivery and after reload, and compare the replay to the original request. The late-success case temporarily expires the earlier view for the interim retry and restores that view's exact timestamps before sending the delayed original request. The later intent stays recoverable after the earlier approval commits, and the duplicate approval rule rejects its explicit replay. Desktop and phone checks retain the existing unserved, expired-view, quota and historical B1 coverage.

All three correlated browser cases passed. The cases covered a late 409 at 1440 px and 390 px and a late 200 at 1440 px. The note-backed browser regressions passed at both widths and the storage and Explore suites passed 30 tests.

## Pending approval presentation follow-up

Independent visual review withheld the layout recommendation. After a late success and reload, Studio showed the first request's approved criteria alongside a Retry action for the second request. The second request's criteria were missing from the view.

The recovery view now groups the exact held criteria and Retry under “Approval awaiting confirmation · vN.” The version comes from the signed version bound to that intent. “Approved criteria” continues to present the separately confirmed request. The pending list is read-only and wraps within the preview at narrow widths. Retry retains its existing signed authority and exact key and body.

The signed late-success scenarios capture the same review area after reload at 1440 px and 390 px before and after the change. The updated browser checks verify the two distinct sets of criteria, the scoped Retry control, keyboard submission, and the original wire body on retry. Set `SOPHIA_TEST_FINCH_APPROVAL_VISUAL_DIR` to an output folder to capture the late-success comparison.

The before captures show the confirmed criteria and a Retry action with the held criteria absent. The after captures show both sets of criteria grouped separately. All four signed browser scenarios, both note-backed browser regressions, and 30 unit tests passed.

## Pending approval heading semantics

Independent Chromium verification found that the nested status exposed the visible title separately and left the level-four heading unnamed.

The visible title now belongs directly to the level-four heading. That one heading is a polite, atomic live region and supplies the recovery section's name and the Retry button's accessible description. The signed test checks the heading name and level, one polite live heading, the criteria list, and Shift+Tab, Tab and Enter on Retry. The capture option also records Chromium's AX tree next to each late-success PNG.

All four signed cases on the corrected heading passed. The late-success PNGs were byte-identical to their baseline PNGs at 1440 px and 390 px. At both widths the heading gained the same full name already exposed by the section and retained as the button's description. Chromium exposed `live: polite` and `atomic: true` on that named heading. The baseline narrow capture completed before its later historical B1 focus timeout. The independent app run on the baseline passed all four cases.

## Next bounded action

Independent source and in-app checks on the private Studio candidate. The integration coordinator owns joining the approved-state presentation to the separately reviewed native owner Build path.
