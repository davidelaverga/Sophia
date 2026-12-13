# M4 native Finch B1 feedback

The evidence uses a signed disposable project and the retained Finch simulation.

## Authority and behavior

On the base, the original actor could read the A89 B1 and mint A81's exact feedback permit. The guarded document was served and the database recorded the original actor, session, version and digests. Both a fresh write and same-key replay returned `404 not_found`, with no stored feedback. The A81 writer hit the legacy lock's required note source before inspecting the receipt or exact proof.

Migration 0171 replaces only the writer's session lock with the existing A89 per-origin preview-session authority. The note origin continues through its existing lock. Native authority locks the project and checks the original member, grant, releases and source eligibility. The writer continues to require the exact retained version and digests, the recorded and current served view for a fresh write, and the same request for replay. A revoked release fences reads, new writes and replay. The API shape and grants are unchanged.

`PrototypeReview` offers the existing whole-version editor for native root B1 after the real frame confirms the exact feedback view. The existing `previewOnly` prop keeps the native review's paid change, approval and Build controls suppressed. Note-origin editing keeps its existing behavior. The reader supplies the same `feedbackReadReady`, exact-version `canSaveFeedback` and `mayKeepFeedback` inputs. Feedback drafts remain keyed to account, project, actor, session, version and digests.

## Evidence

- Signed PostgreSQL test covers exact native B1 save, history, same-key replay after expiry, rejected unserved, expired, wrong-digest, wrong-version and wrong-actor requests, and denial after revocation. Exactly one feedback row survives. The before/after checks cover reservations, charges, usage, commands, outbox, legacy turns, approvals, versions and Build counts. No model adapter is called.
- The migration runner first installed through 0169 on an empty PostgreSQL 16.16 cluster, reported only 0171 pending, applied it once, then found zero pending. The 0160, 0161 and 0169 file bytes present on the base matched. Migration 0170 is reserved for the installed-runtime producer.
- A second independent migration rehearsal added the producer's 0170 SQL to the migration directory. The runner applied 0170 then 0171 and reported zero pending on replay.
- The API suite passed 18 tests through the native and older note origins. The normal joined browser case is separately opt-in. The eight original desktop and phone note-origin browser journeys passed. API and Studio typecheck, type-aware lint, formatting and generated-contract checks passed.
- The native browser test uses a joined consumer with Tasks and exact-version routing. Set `SOPHIA_TEST_FINCH_FEEDBACK_BROWSER` to the local Chromium executable and `SOPHIA_TEST_FINCH_FEEDBACK_TLS_DIR` to a disposable directory containing `preview.key` and `preview.crt` for localhost. Run the signed `apps/api/src/native-interactive.db.test.ts` case named “saves exact native B1 feedback through normal Studio Tasks at both widths” with a disposable Postgres instance.

- At 1440 and 390 CSS pixels the browser followed the signed Tasks draft link to B1, opened the real guarded sandbox, and explicitly saved one comment on the displayed view at each width. It restored the draft after reload with the newer fixture version visible and restored saved history plus a second unsent draft after another reload. Both receipts name the same original native B1 and their own served proofs. No feedback post targeted B2. Model usage, reservation and dispatch evidence stayed equal across the feedback episode.

## Reconciliation on finalized B1

The reconciliation retains the mounted `PrototypeHeading` and the A89 source-refusal, delayed-read and historical keyboard checks. The browser fixtures share startup and identity setup. Only the feedback journey enables the normal Explore surface for the real preview listener.

On the finalized B1 base, the signed API sweep passed 18 tests, with the normal joined Tasks feedback browser opt-in skipped. The separately enabled A89 browser case passed at 1440 and 390 CSS pixels, including historical keyboard focus and draft, source-only revocation and rejection of an older authorized response after revocation. API and Studio typechecks, type-aware lint, formatting and contracts passed.

## Handoff

Integrate the independent Tasks and addressed-reader owners' changes for the normal route. Apply 0171 before exposing the new Studio editor. The retained B2 used to test draft ownership is seeded fixture data. Native B2 work and live verification remain separate.
