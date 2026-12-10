# M4 Finch native interactive admission handoff

**Goal and attempt.** Sophia Design to Build M4, Finch native interactive admission, implementation attempt 1 and its PR #646 review follow-up.

**Human owner and executor.** Davide Laverga owns the work. The assigned Codex coding specialist used the dedicated repository checkout. Runtime installation, role, grant, source releases and payer used disposable fixture authority.

**Native session.** The signed tests created synthetic attempt and session identities. There is no live native session or qualified installation for this attempt.

**Starting worktree and commit.** The source brief used projection `d01df6ecead567f3c043e1377d8756908be686f0`, tree `707c54914c2bf9e22620d7d408e835fe7e74c838`. The follow-up started on `design-build/native-interactive-admission-main` in the `design-build-dec10-native-admission-main/Sophia` worktree, at commit `0321da4ced5fe90979f2ea6a6aff07d89f273742`, tree `bf04794ee44df066be6b79fb3a1b5769d7f39c66`.

**Ending commit and changed files.** The PR implementation at `0321da4ce` contains the signed API, A88 contract and generated files, migration 0168, the native role and dsh bridge, persistence dispatch and tests. The published review follow-up `0dd60f81ba6244f5b5e0c8544b91d5843b0f5e2f`, tree `e7ca4cf5c8fb25f64c01b030a5eaeaca132ec554`, added this handoff and changed the signed DB test and the contribution SQL catalog test. The next follow-up changes the existing contribution account-lock test. Its exact commit and tree are recorded in the private verification receipt.

## Outcome

The signed project API can preflight and start native interactive work from the current accepted Finch Brief when the actor has eligible sources and an exact qualified installation, grant, model egress and capped allowance. Admission pins the project mission revision, decision ID and revision, exact source IDs and SHA-256 digests, and the quoted resource terms. The runtime can request only the stored source bytes released to that specific grant and egress scope. An authorized same-key replay can recover a visible receipt while fresh admission is paused. Correction, withdrawal, changed terms or lost authority fences fresh work and input access at the applicable boundary.

The installed Responses adapter projects missing usage and explicitly reported zero to the same counters. It also projects partial input-only usage to counters with defaulted output. The signed ledger keeps the full reservation uncertain because the original complete terminal metering cannot be verified through that adapter. The reservation continues to count against the allowance.

## Evidence

- The governing assignment was M04 step 1 in the pinned accepted-Brief provenance brief. The contract, database and route references are [A88](../../packages/contracts/amendments/A88-native-interactive-admission.json), [0168](../../db/migrations/0168_native_interactive_admission.sql), and the [signed API entry](../../apps/api/src/routes/native-interactive.ts). The controlling mission is [Sophia Design to Build M4](../progress/SOPHIA-DESIGN-TO-BUILD-2026-12.md).
- The hosted review requested this implementation record. Hosted CI on `0321da4ce` found the new unclassified dispatcher lookup and two unsafe-type diagnostics from importing generated dsh files in a clean checkout. [Hosted review](https://github.com/davidelaverga/Sophia/pull/646#discussion_r4879031206)
- The [signed API and disposable runtime tests](../../apps/api/src/native-interactive.db.test.ts) exercise exact released input bytes, denial of a byte-identical ineligible source, actor and project fences, stale decisions, changed terms and revocation, same-key and concurrent replay, the installed adapter against a loopback Responses fixture, and the pre-0168 worker path. The follow-up verifies that classifying an otherwise qualified fixture resource as a contribution blocks fresh preflight and start, triggers refusal in the prior worker path, and durably denies dispatch without queuing a command in the current path.
- The [repository SQL guard](../../db/tests/0094_api_contributions.sql) tests the four new scoped runtime lookups, their qualification and dispatch delegation, and the contribution role filter. Unrecognized selectors still fail by default.
- The [contribution account-lock tests](../../packages/persistence/src/inc01-coherent.db.test.ts) identify the transaction holding the account row in PostgreSQL's blocking graph. They still require the dispatch and paid-call paths to wait for the account update and honor the lowered limit after the transaction commits.
- On disposable PostgreSQL 16.16, `pnpm test:sql` applied 133 migrations and passed all 16 SQL files. A separate disposable catalog with an unclassified selector failed the guard with its expected error. The focused run of `native-interactive.db.test.ts` passed all six tests, including the pre-0168 catalog control.

## Decisions and changes

A88 uses the A77 accepted-Brief resolver and existing runtime protocol. A citation establishes a Brief reference. Transfer to the model requires a separate exact source release. The native role receives one input-reading tool and a bounded allowlisted model route. The admission flag defaults closed. The SQL follow-up adds the four named lookup contracts and checks the shared contribution exclusion. The wrapper still delegates generic and contributed Research dispatch to the incumbent dispatcher. The signed test uses checked-in contract and stream types and loads the compiled metering module and transport at runtime through the existing `pnpm test:db` build path.

## Remaining obligations

Real installation, payer, hard-cap and egress qualification remain pending. The original provider usage provenance remains unavailable through the tested adapter. B1/B2 creation and retention, capture and independent review, and owner-authorized Build transfer are separate M4/M6 work. This attempt used loopback model traffic and disposable PostgreSQL. There are no live jobs or end-user data to reconcile from the follow-up.

## Next bounded action

The coordinator can submit the exact private follow-up commit for independent Astra source and Sol verification before any further PR push. A real Finch run requires separate qualification and authorization for the exact resource, payer, released sources and egress scope.
