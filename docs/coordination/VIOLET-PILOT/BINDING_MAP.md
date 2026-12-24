# Violet pilot · binding map

Read at `03708a63a1dca3f40f7e2cc939e17f074c90debe` (main, the #650 merge) on 16 December 2026, by listing each module's exports. Paths are under `apps/studio/`. This map is the list `apps/studio/src/next/**` may import from `src/features/**` (pack 03 §4); everything in `src/api/**`, `src/app/**` and `src/projectors/**` is importable without being listed.

"Served" says where the route behind a binding answers: **fixtures** (the fixture pages only), **dev** (the local dev stack), **hosted** (the deployed API). Hosted values are **unknown** here: this session cannot see the deployed Studio's `VITE_` values or the API's per-project gates. Davide or an operator fills that column before VP-06 claims live evidence.

## Corrections to the pack

The pack is installed unchanged; where the repository differs, this map governs.

| Pack says | Repository at the pin | Effect |
|---|---|---|
| 03 §5 "`api/client.ts` (`callApi`, `inTime`)" | `callApi` is exported. `inTime` is a private function of `client.ts`; the limits are `READ_TIMEOUT_MS` (30 s) and `WRITE_TIMEOUT_MS` (90 s) in `api/timeouts.ts` | The pilot calls `callApi` and inherits the limits. It never wraps its own timeout |
| 03 §5 "Approval: `native-approval-intent.ts`, `ApprovalForm.tsx` for its logic only" | The approval write is `sendExploreApproval` in `api/managed-explore.ts`, used through `useAdmission` by `features/explore/NativePrototypeApproval.tsx` | `approveVersion` binds to `sendExploreApproval`. `ApprovalForm.tsx` is presentation and is not imported |
| 04 §3 "`joinRoom` calls `SignedIn`'s join request" | `useJoinRequest` is a private hook inside `app/SignedIn.tsx`; its `ask` reaches children as a prop | `NextHome` receives `onJoin(projectId)` as a prop from the one `SignedIn` branch. No export is added |
| 03 §2 adds rows to `docs/DESTINATION_MAP.md` | `tests/unit/destination-map.test.mjs` requires every row's goal to match `S<n>-<nn>` | The pilot's paths are tracked in the pilot ledger, not in the destination map |
| 03 §3 touch budget: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` for the §6 dependencies | Any lock or workspace change moves `workspace_lock_sha256` and the runtime tree digests in `config/runtime-unit.json`; `pnpm artifacts` (inside `pnpm check`) fails until `pnpm artifacts:record` is run (AGENTS.md) | `config/runtime-unit.json` joins the touch budget for the identity diff only, committed with the lock change. Its `darwin-arm64` digest is recorded on a Mac and is owed until then |
| 03 §3 `ProjectShell.tsx`: "when the lens is the Studio loop, mount `NextStudio`" | The Studio's lenses are `converse`, `explore` and `build` (`features/studio/viewer-state.ts`). Outside `VITE_SOPHIA_VISION` only `converse` is offered, and `shownLens` turns any other into `converse`, so a branch keyed on `build` could never be reached with the pilot flag alone | Proposed, for Davide or the coordinator to confirm at VP-08: the Studio loop is the `build` lens. `lensesShown` offers `build` when the pilot is on (`vision \|\| next`), a one-line change that makes `viewer-state.ts` the seventh file of the touch budget. `ProjectShell` mounts `NextStudio` when the pilot is on and the shown lens is `build` |
| 06 VP-01 tester scope `e2e/next-*.spec.ts` | `playwright.config.ts` runs every spec in `e2e/` in the room's required browser check, against the fixture server without the pilot flag | Pilot specs there open only `fixtures/next-*` pages and must pass in that check (as `e2e/next-look.spec.ts` does). Specs that need the flag or the app wait for VP-06's `playwright.next.config.ts` under `e2e-next/` |
| 03 §10 "`pnpm check`" from any session | The gate needs Node 24.21.0, Docker and the pinned dsh. The cloud session that ran VP-00 has Node 22 and no Docker | That session relies on CI for the full gate and says so in each handoff. A local session runs it directly |

## Home

| Need | Module | Exports to use | Flag | Served |
|---|---|---|---|---|
| What needs the person | `src/api/needs.ts` | `listNeeds`, `markNeedSeen`, `needsOf`, `whereOf`, `atOf`, `withoutResources`, `clockSkew`, types `NeedAt`, `Where` | `VITE_SOPHIA_ATTENTION=1` (or vision); mentions need `VITE_SOPHIA_MENTIONS=1` | fixtures, dev; hosted unknown |
| Need words and order | `src/features/personal/needs-you.ts` | `needsOrder`, `untilWords`, `guestWaited`, `needNote`, `NEED_WORDS`, types `Need`, `NeedKind`, `NeedTone` | none | n/a (pure) |
| Projects | `src/api/personal.ts` | `listProjects`; `@sophia/contracts` `ProjectSummary` | none | dev, hosted |
| Private send | `src/api/personal.ts` | `sendPersonalTurn`, `retryPersonalTurn`, `readPersonalReplyAvailability` | personal route enabled for the space | dev; hosted unknown |
| Draft kept on the device | `src/features/personal/draft.ts` | `draftKey`, `draftOf`, `readKept`, `writeKept`, `forgetDraft`, `restoredDraft`, type `Draft` | none | n/a |
| Dictation | `src/features/personal/dictation.ts` | `useDictation` | none | browser |
| Slow reads | `src/app/useSlow.ts` | `useSlow`, `SLOW_NOTE`, `SLOW_AFTER_MS` | none | n/a |

## Room entry

| Need | Module | Exports to use | Flag | Served |
|---|---|---|---|---|
| Addresses | `src/app/route.ts` | `routePath`, `parseRoute`, `joinStands`, types `Route`, `View`, `Place` | none | n/a |
| Join once | `src/app/SignedIn.tsx` | none exported; `onJoin` prop (see corrections) | none | n/a |
| Room draft | `src/features/conversation/room-draft.ts` | `RoomDraft`, `RoomDraftTarget`, `EMPTY_ROOM_DRAFT`, `sameRoomTarget` | none | n/a |
| Send in the room | `src/features/conversation/useRoomChatSend.ts`, `useTypedDelivery.ts` | `useRoomChatSend`, `useTypedDelivery` | none | dev, hosted |
| Pending and landed rows | `src/features/conversation/pending-message.ts` | `pendingOf`, `landedNow`, `PENDING_WORDS`, types `Pending`, `Held` | none | n/a |

## Presence and chrome

| Need | Module | Exports to use |
|---|---|---|
| Sophia's light | `src/features/light/SophiaLight.tsx`, `engine.ts` | `SophiaLight`, `SophiaLightHandle`, `LightMode`, `LightInput`, `defaultTarget` |
| The mark | `src/app/Mark.tsx` | `Mark` |
| Toast, sheet | `src/app/Toast.tsx`, `src/app/Sheet.tsx` | `Toast`, `useToast`, `Sheet` |
| Appearance | `src/app/theme.ts` | `readTheme`, `resolveTheme`, `usePaper` |

## Studio loop

| Need | Module | Exports to use | Flag | Served |
|---|---|---|---|---|
| Start and read an interactive version | `src/api/native-interactive.ts` | `readInteractiveTerms`, `startInteractive`, `readInteractiveReceipt`, `readSourcedEligibility` | `VITE_SOPHIA_NATIVE_INTERACTIVE=1` | fixtures, dev; hosted unknown |
| Revision of a version | `src/api/native-interactive-revision.ts` | `preflightRevision`, `quoteRevision`, `startRevision`, `readRevisionProgress`, type `RevisionScope` | `VITE_SOPHIA_NATIVE_INTERACTIVE_REVISION=1` | fixtures, dev; hosted unknown |
| Hooks over both | `src/features/explore/useNativeInteractive.ts` | `useNativeInteractive`, `useInteractiveReceipt` | as above | as above |
| The isolated frame | `src/features/explore/fixed-preview-frame.ts`, `preview-address.ts`, `preview-frame-proof.ts` | `fixedPreviewTarget`, `previewAddress`, `fixedPreviewAddresses`, `parsePreviewUrl`, `bindPreviewFrame`, type `CheckDisplayedPreview` | `VITE_SOPHIA_PREVIEW_ORIGIN` | dev; hosted unknown |
| Feedback on a version | `src/features/explore/useManagedPreviewFeedback.ts`, `preview-feedback-tab.ts`, `src/app/preview-feedback-draft.ts` | `useManagedPreviewFeedback`, `decodePreviewFeedback`, `feedbackWordsAllowed`, `previewFeedbackAt`, types `PreviewFeedbackRecord`, `PreviewDraft` | `VITE_SOPHIA_MANAGED_EXPLORE=1` | fixtures, dev; hosted unknown |
| Element id on feedback | none | none | | **not served anywhere**: simulated in VP-08, backend request 1 and 2 |
| New version from pinned comments | none beyond `startRevision` | to be judged in VP-08 whether `startRevision` can carry pinned comments as its instruction | | **unknown**: VP-08 reads `startRevision`'s request shape first; if it fits, regeneration can be live without a backend change |

## Approval and Build

| Need | Module | Exports to use | Flag | Served |
|---|---|---|---|---|
| Approve an exact version | `src/api/managed-explore.ts` | `sendExploreApproval`, types `ExploreApproval`, `NativeExploreApprovalRequest`, `ExploreScope`, `ExploreVersion` | managed explore | fixtures, dev; hosted unknown |
| Approval kept across a reload | `src/features/explore/native-approval-intent.ts` | `nativeApprovalAt`, `restoreNativeApproval` | none | n/a |
| Build handoff, review, return | `src/api/explore-build-handoff.ts` | `getAvailableBuildDestination`, `sendBuildAction`, `getAvailableBuildReview`, `getBuildTransfer`, `findBuildTransfer`, `getFullBuildVerification`, `getFullBuildReview`, types `BuildTransfer`, `BuildTransferStatus`, `VerificationReceipt` | managed explore, owner repository admission | dev; hosted unknown |
| Build review address | `src/app/route.ts` | `buildReviewPath`, `isBuildReviewPath`, type `BuildReviewAddress` | none | n/a |

## Live state and writes

| Need | Module | Exports to use |
|---|---|---|
| Event stream projection | `src/projectors/projection.ts` | `initialFeed`, `applyFrame`, `rebase`, type `Feed` |
| Project feed | `src/features/studio/useProjectFeed.ts`, `feed-loop.ts`, `project-door.ts` | `useProjectFeed`, `snapshotKey`, `closedDoor`, `blockedBy`, `isStale`, `shownConnection`, type `Connection` |
| Calls and limits | `src/api/client.ts`, `timeouts.ts` | `callApi`, `ApiError`, `getSnapshot`, `READ_TIMEOUT_MS`, `WRITE_TIMEOUT_MS` |
| Same-key retry | `src/api/useAdmission.ts` | `useAdmission`, `pressFor`, types `Admission`, `AdmissionState` |
| Lost replies, renewal | `src/api/reply-lost.ts`, `renew.ts` | `replyLost`, `apiFetch` |

## Testing patterns to copy

| Pattern | Where |
|---|---|
| A flag read under Vite and under plain Node | `src/app/vision.ts`, `src/app/attention.ts` |
| A fixture build with one flag on and off | `vite.attention.config.ts`, `playwright.attention.config.ts`, `e2e-attention/` |
| Fixture API in the page | `fixtures/fixture-api.ts`, `fixtures/attention-data.ts`, `fixtures/home.tsx` |
| Contrast as numbers | `e2e/contrast.ts` |
| Import fences as a unit test | `src/features/conversations/browser-imports.test.ts` |
| Generated assets from a master by script | `scripts/brand-assets.mjs` |

## Not present at the pin

- No `apps/studio/.storybook/` (goal S2-03 never landed).
- No `zod` anywhere in the workspace.
- No stable element id (`data-od-id` or similar) in `apps/studio/src` or `packages/design/src`.
- No `.claude/` directory before this goal.
