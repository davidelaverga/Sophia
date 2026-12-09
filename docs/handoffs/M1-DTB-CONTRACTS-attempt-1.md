# Design to Build M1 contract handoff

- Goal and attempt — M1-DTB, contract author attempt 1
- Human owner and executor — Davide Laverga, GPT‑6.2 Sol high specialist
- Native runtime session — none. This was a Codex source assignment.
- Starting branch — `design-build/dec08-contracts`
- Starting source — `65a8df1ce6ec67973367429f8e12be6c456b0c02`, tree `15907fb6a15691df9b8c15393ba327c327b0988c`
- Candidate source — the commit containing this handoff. Its generated changes are OpenAPI and TypeScript types.

## Outcome

[A74](../../packages/contracts/amendments/A74-coherent-workspace.json) adds four Studio projection components to Sophia's pack-plus-amendments contract. The components describe presentation and preserve existing authority. The amendment adds no route, persistence, release grant or resource effect. Its consumers and app checks are separate work. The accepted December 8 mission packet's M1 scope and the Dec 7 design context govern the mapping below.

## Frozen boundaries

### Recipient, audience and readiness

| Surface | Destination and authority | M1 behavior |
| --- | --- | --- |
| Personal | The verified owner's space and its erasure epoch. A10 `PersonalSpace.companion` and the selected Personal writer determine whether a private message can go to Sophia. `companion.serves(actorId)` supplies an owner-scoped availability observation. A52 private record-only input and A53–A55 controls remain protocol-specific. | Say **Message Sophia · Private to you** for the companion composer. Block a fresh send when entry is unavailable or unverified. A generic Personal refusal does not establish an expired sign-in, missing grant, or setup eligible for this person. Preserve scoped draft and epoch handling. |
| Saved Work | Current A33 `ConversationList.capability.write`, `ask` and privacy-filtered `askReason` under 0089. Both the team message and A33's message asking Sophia are visible to project members. The team path uses A33 with `askSophia: false`, or existing addressed record-only input A63/A64 when that mode is served. A70 source-bound Work is a distinct, exact-passage action. | Present a deliberate Sophia/team choice for the ordinary composer where both actions exist. Before a fresh Sophia send, show project visibility and that the message requests an answer. Disable unavailable or unverified Sophia dispatch at the button, keyboard, quick ask and thread start. Team send remains explicit. Addressed record-only mode offers its supported team action and preserves exact reply/version/mentions. |
| Room Chat, room recipient | The authenticated project's durable discussion contribution uses A05/A37. Existing scope and role checks determine write availability. | Say it goes to the room discussion, visible to project members. Joining the live exchange is a distinct action. A draft held for Sophia can enter the room path only after the person explicitly changes destination. |
| Room Chat, Sophia recipient | The active signed member's open exchange and floor, with live connection, ready voice bridge, matching input epoch, guest-pause and busy checks. `sophia.chat.input.v1` goes to Sophia's bridge and typed replies target the sending member. Shared result effects and spoken/caption traffic have their own audience. | Describe the live exchange and its actual typed audience. Carry the original target through reconnect and floor changes. An ephemeral turn with unconfirmed delivery retains uncertainty. Its packet ID is neither a durable replay key nor authorization to resend into another exchange. |

`WorkspaceMessageDestinationV1` describes recipient and audience. `WorkspaceActionReadinessV1` is scoped to the intended action. `available` is advisory, `unavailable` carries a safe reason, `unverified` blocks fresh dispatch, and `reconciling` refers only to the original attempt. Derive local causes such as offline from current observations. Treat unrecognized reason codes conservatively and keep 0089's privacy masking for non-cohort users. Show a remedy whose evidence and authority actually exist. For example, an authorized person can check project configuration for `replies_disabled`, and the grant owner can resolve the recorded calls limit when 0089 exposes `calls_exhausted`. The latter code supplies neither a balance nor a timestamp. `runtime_unavailable` and `cleanup_capacity` support retrying the check without a payer change. A51 catalog entries alone supply neither eligibility nor live readiness.

Legacy A33 evaluates admission again in its write transaction. If a once-available request is blocked after Studio's read, render **message saved to the project** and **Sophia could not answer** separately using its message and reply receipt. Refresh readiness. A response timeout keeps the original key and payload for reconciliation. Use an authoritative receipt read when possible. A same-key retry of a POST can be its first effective send, so permit that retry only when the original action still meets the send conditions. A33 continues to support its existing callers. Guaranteeing that an admission race writes no team-visible record would require a separately versioned atomic ask contract and PostgreSQL test. M1 explicitly exposes the record visibility before the send.

Keep the draft within its existing account and scope fence. Saved Work is scoped by project/thread/start slot and exact reply or artifact target, with `talk-store.ts` generation, withdrawal and auth checks intact. Personal uses its owner and epoch. Room and report drafts retain their specific target wherever recovery is offered. If a recovered text draft lacks its original audience, ask the person to confirm an allowed destination before Send. If its retained exact target is inaccessible, hide protected title/text and keep dispatch blocked. Existing unsent tab drafts and held writes use different recovery state. Discarding an unsent draft or changing its destination cannot turn an uncertain write into a fresh send.

### Tasks

`WorkspaceTaskFilterV1` names four filters on the single authorized project collection. Apply the same text search, scoped coverage and canonical row membership to the visible collection and counts. Use A39 `taskId`, A13 `work_id` and relevant decision IDs, with explicit record kind for unrelated identifiers. Deduplicate a task shown in multiple source projections only when a canonical identity links them. Keep goal, result versions, pulse data and execution sessions as context instead of additional unfiltered task rows. Native task or source-review records may supply an item only where that is the canonical work surfaced to this viewer.

| Filter | Membership |
| --- | --- |
| All | Every authorized row within the current list and search scope. Keep a distinct partial/unavailable read state so a failed source cannot produce a false empty collection. |
| For you | An open A39 task assigned to the viewer, open board work the viewer personally performs, or an actionable latest decision or pending request naming the viewer. Owning a runner account or an expired decision does not create attention. |
| Waiting | An observed pending dependency, request or lifecycle wait. Show the observed reason or actor. Unknown records, held work and closed failures keep their own status. |
| Complete | A39 `done` or source-specific completion evidence. Reuse A13's existing completion-policy and exact-candidate guards. A review job with finished execution may show **Review finished · Changes required** when those two fields have evidence; the reviewed candidate's approval remains a separate decision. |

Preserve existing goal/task/decision deep links and exact result routes. A linked item hidden by the current filter can be opened as detail or by an explicit filter change. Filter emptiness uses the same predicate as the count and offers **Show all tasks**.

### Report revision

`WorkspaceRevisionTargetV1` requires project, report artifact, displayed title and exact version ID. It uses the artifact version's optional display number as recorded, including omission for a version written before numbering. The selection discriminates checked designed HTML section IDs from inspection-only Markdown heading anchors. Use the checked canonical Markdown for the viewed version when inspecting a report without designed HTML, including in the retained PDF reader. Markdown anchors can start with a digit, contain Unicode or use the reader's underscore sentinel. The parsed block index can distinguish repeated anchors. Preserve the active reader format and location in the existing viewer.

Start with an empty selection. A12 `DesignEditRequest` uses that exact version and 1–16 distinct checked designed HTML section IDs, plus the trimmed instruction. A Markdown heading can have the same spelling as an HTML ID and still carries only inspection authority. `design_edit_base` admits the current stable designed HTML version for the actor, checks its lineage and rechecks authority under transaction locks. `request_design_edit` atomically links the instruction and uses the existing lineage allowance, with reservations at runtime route boundaries. The receipt contains task and target identity. It supplies no payer, cap or enforcement preflight.

An eligible editor or admin can inspect a draft against an older authorized report, with dispatch unavailable and the reason shown. A newly published version must never change the addressed draft. An explicit open-current action, if offered, opens a different target and requires a fresh decision about its sections. Current HTML dispatch also remains unavailable until actor-scoped evidence establishes payer, cap, enforcement and admission readiness for that route. A prior task cost, a general resource row, or access to the reader supplies none of that proof.

Before any submission, **Discard draft** clears only the scoped draft. Once submitted or uncertain, **Close** leaves the request running or awaiting reconciliation. Keep version, sections, trimmed instruction and key together for reconciliation, including across reader teardown while authorization is current. A12 checks for an existing same-key receipt before checking whether the version is current. With no prior receipt, the retry is a fresh admission that can start work, so use the same readiness rules described above. A fresh request for an older version fails the server's stale check. Offer **Stop work** only through an existing route with current item-specific authority and its own control outcome. The revision sheet has no such control today.

## Consumer file map and checks

| Slice | Likely consumer files | Focused checks |
| --- | --- | --- |
| Saved Work | `features/conversations/{ConversationsView,ConversationComposer,NewConversation}.tsx`, `conversation-list.ts`, `talk-store.ts`, `held-write.ts`, `api/conversations.ts` | `e2e/conversations-ask-off.spec.ts` has assertions for the outgoing control and wording. Update the unavailable cases to assert no POST via click, Enter or quick ask, explicit team send, and a once-ready blocked receipt as two outcomes. Extend `e2e/conversations-context-fence.spec.ts` for restored target, sign-out and revoked membership. Retain `conversation-ask-capability.db.test.ts` and addressed replay tests. |
| Personal and room | `features/personal/{PersonalSpace,Conversation}.tsx`, `features/conversation/{Composer,useRoomMessage,discussion-view,chat-view}`, `features/voice/useTypedChat.ts` | Existing Personal, room discussion, room typed chat and guest-pause tests. Verify reload/reconnect cannot retarget waiting words or infer successful delivery. Actual guest and audio evidence requires a separate admitted, consenting run. |
| Tasks | `features/studio/ProjectShell.tsx`, `features/work/GoalList.tsx`, `features/work/planning/{ServedWork,PlanBoard,board-view,plan}` | `e2e-search/{human-tasks-page,tasks-fence-frame}.spec.ts`, `e2e-served/human-tasks-served.spec.ts`, plan and board-view units. Cover zero/count parity, deduplication, read failure vs empty, keyboard and deep links, and review verdict independence. |
| Revision | `features/artifacts/{DocumentPane,ReviseSections,ReportHistory}.tsx`, `viewer-context.ts`, `page-sections.ts`, `page-index.ts`, `api/artifacts.ts` | `e2e/{revise-section,view-boundary,privacy-boundary}.spec.ts`. Hold a synthetic response, close, reopen exact target and reconcile original key across a changed current version. Exercise an unnumbered retained version and an inspection-only Markdown/PDF heading without a POST. Preserve the exact reader after discard and reload. Fixture admission provides no production spend or runtime evidence. |

Studio paths are relative to `apps/studio/src/` unless they name a test. Keep fixture ownership with the consuming slices. The amendment and reproducible generated files belong to contract integration.

## Compatibility, current work and evidence

- The pinned source includes #610 guest markers, #611 Brief/Held/Result wording and the #609 integration. The still-listed #605–608 heads are already ancestors. Preserve these behaviors.
- Open #530/#531/#535 overlap Personal read/control and refresh, including `PersonalSpace.tsx` and A54/A55. Use the existing projection selected by Studio. Driver and route changes need Luis's disposition. #499 overlaps `DocumentPane.tsx` and is a historical draft. Treat the retained reader and exact-version behavior on the current pin as the baseline.
- #518/#519 include allocation and runner paths, including A56–A61 in #519. They are separate candidates. A74 uses a distinct amendment ID and path. Regenerate derivatives from the union of accepted amendments if integration order changes. #603 covers review-trigger qualification and supplies no contract or release admission.
- Review the mission's [contract map](../coordination/SOPHIA-INC-2026-11/CONTRACT_MAP.md) and existing A47/A50/A51 read-only catalogue and runner qualifications before broadening any authority. A67 managed Explore, A68 manual BuildHandoff and A69 Build verification keep their respective records and meanings.
- Local toolchain check used Node 24.21.0 and pnpm 11.7.0. Frozen install, contract generation check, Contracts and Studio typechecks, Prettier, all 84 contract tests and all 75 focused reader tests passed. A separate comparison against `65a8df1ce` found exactly four added schemas with every prior endpoint and component identical. The generated browser validators and runtime wire were identical.
- The independent Astra review rejected requiring the display number and coupling inspection anchors to A12 section syntax. The correction passed 30 local contract assertions using the repository's older report fixture, the Markdown parser and the designed section reader. These exercised a missing version number, leading-digit, Unicode, duplicate and underscore heading anchors, and rejection of missing exact IDs or mixed section kinds. The rejected revision schema fails those legacy and Markdown cases. Browser dispatch and production behavior remain work for the consumer candidate.

## Later interface sketches

These are continuity anchors for milestone-specific experiments. They do not add A74 fields, satisfy later acceptance, or require migrations for M1.

| Boundary | Existing anchor and future evidence |
| --- | --- |
| Resource and admission | A51 recorded catalog, A47/A50 bounded runner identity, A67 managed Explore. A later admission binds authenticated actor, project, route, qualified owner/host, payer and enforcement, with an explicit unknown reason where no evidence is available. Preserve existing read-only qualifications as historical claims. |
| Artifact version and display | Canonical artifact/version/rendition, hash, predecessor or branch, source bundle, and view proof. A64/A70 offer existing exact-version and passage anchors. Keep viewed, latest, and approved identities independent. |
| Feedback and approval | Feedback carries original author/audience, exact display and target, and draft/send state. Approval binds the exact tried version and explicit actor decision, using A68's existing handoff boundary where applicable. |
| Build return | A68 manual package and A69 verification give separate identities for approval, handoff, repository/source candidate, deployed target and independent test. Any automated work needs a new qualified control version and return receipts. |
| Context | Scope records for immediate conversation, durable project sources/decisions and Personal memory remain separate. A08, A10, A64 and A70 give existing ownership and source anchors. Later projection should bind scope and current authorized references and expose safe exclusions without private titles, text or counts. |

## Remaining obligations and next action

Integrate A74 with the assigned Studio consumers, then run source/app checks against the actual candidate. The owner-led automatic review qualification, final-head review, independent source verdict, applicable candidate-specific product approval, integration approval, release envelope and independent production M1 receipts remain separate gates. This author used local source, read-only PR metadata and local verification, with no push, production access, deployment or provider run.
