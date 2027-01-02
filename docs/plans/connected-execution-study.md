# Working with Codex and Claude Code from Sophia

**Sophia Study 11 · Connected execution · Three sequences and ten modules · 2 January 2027**

> A user picks a prototype, asks Sophia to build it and closes the laptop. Later, on a phone, they change a requirement. The first build arrives before the correction takes effect. **Which version may Sophia put on the table, and what can she honestly say about it?**

**Recommendation.** Keep one conversation, one durable goal and one place for results. Let an external coding agent own a bounded attempt. Sophia owns what the user asked for, what each person allowed, which evidence still counts and which version the user can open. Make **receiving work reliably** the first integration milestone. Add live steering on each route that can prove it.

This is a study proposal. All product gates stay in place. The code review below distinguishes what is on `main`, what is available on other refs, what project notes report and what still needs an experiment.

[Start with module 11.1](#111-what-did-i-just-approve) · [Repository findings](#what-sophia-has-today) · [Provider choices](#which-connection-can-do-what) · [T3 review](#what-to-borrow-from-t3-code) · [First experiment](#the-first-experiment) · [Reproduce the probes](#reproduce-the-probes)

## The course at a glance

Use one example throughout. **North Quay** is a fictional workshop. The user chose design B2 for an interactive energy lesson. A builder implements it, a researcher checks the source data and a designer prepares the slides. The user keeps talking to Sophia. Each module ends with one decision and a test that could change it.

| Sequence | Module | Question to settle | What we leave with |
| --- | --- | --- | --- |
| Connect | [11.1](#111-what-did-i-just-approve) | What did I just approve? | A map of the goal, version and permissions |
| Connect | [11.2](#112-can-i-close-my-laptop) | Can I close my laptop? | A resource card that tells the truth |
| Connect | [11.3](#113-did-the-job-start) | Did the job start? | A dispatch and recovery trace |
| Work together | [11.4](#114-who-needs-to-hear-this) | Who needs to hear this? | A routing decision for each utterance |
| Work together | [11.5](#115-did-the-builder-use-my-correction) | Did the builder use my correction? | A receipt for each change and a test of its effect |
| Work together | [11.6](#116-what-exactly-stopped) | What exactly stopped? | A Stop policy with a visible scope |
| Come back | [11.7](#117-what-does-resume-mean) | What does Resume mean? | A continuation decision tree |
| Come back | [11.8](#118-where-is-the-work) | Where is the work? | A durable record of outstanding results |
| Come back | [11.9](#119-which-version-can-i-use) | Which version can I use? | An independently checked candidate in Studio |
| Come back · capstone | [11.10](#1110-does-it-work-on-an-unfamiliar-task) | Does it work on an unfamiliar task? | A release decision for each operation and route |

## The proposed architecture

A **specialist** names the job. A **provider** supplies a way to do it. A **host** is where the work runs. A **payer** is whose allowance it uses. Choosing a builder settles only the first question.

```mermaid
flowchart TD
    A["Home, Personal, Project or voice"] -->|"Request or correction"| B["Sophia goal and current permissions"]
    B -->|"Approved assignment"| C["Durable operation and dispatch"]
    C --> D["Owner runner or T3"]
    C --> E["Provider cloud or managed API"]
    C --> F["Native specialist or DSH"]
    D --> G["Receipts and returned evidence"]
    E --> G
    F --> G
    G -->|"Question or progress"| B
    G -->|"Candidate"| H["Check version, authority and outcome"]
    B -->|"Current requirements"| H
    H -->|"Eligible result"| I["Shared Results service"]
    H -->|"Old or uncertain"| J["Hold for reconciliation"]
    I -->|"Reopen the same version"| A
```

**One writer for each effect.** In this design Sophia’s goal service decides which outcomes remain open. A worker claims one operation. A provider manages its own turns and children. [Paperclip remains the sole continuation owner for enrolled work](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/execution/2026-11-08-incremental/contracts/02_RUNNER_AND_SESSION_PROTOCOL.md#L10-L31). A durable workflow can schedule an observation or recover a computation. A disposable sandbox isolates the checkout. Persist accepted work and receipts outside it before it disappears. Neither a wake nor a child completion authorizes another launch. Keep speaking and listening outside the worker’s wait loop.

| Record | Durable facts | Decision it supports |
| --- | --- | --- |
| Goal and assignment | Workspace, audience, goal and revision, selected artifact, protected constraints, dependent work, acceptance tests, scoped source versions and digests | Which work changed? Which work may continue? |
| Attempt | Responsible specialist, owner, executor and version, account binding, location, permitted effects, base commit, authority generation, payer and remaining allowance | Can this attempt run here, now? |
| Operation | Stable ID, kind, expected revision, immutable payload digest, parent operation, possible send, remote session, turn or run when known, receipt and observation cursor | Did that particular command take effect? |
| Change or question | Stable change or request ID, target attempt and turn, supersession, expiry, decision owner, delivery evidence and outcome check | Is the latest correction still pending? Who can answer? |
| Result | Originating input and run, producing run, manifest and immutable bytes, original dependencies, verifier version, verdict, workspace version and receipt | What may be shown, saved or reused now? |

These are proposed meanings for the existing records. Add missing fields through their owning contracts. Keep remote IDs inside their provider, owner and environment scope. Store separate states for launch, control, result and billing. For example, `launch=unknown`, `result=verified`, `billing=unsettled` is a valid combination. The service derives the principal from the signed session. Send the smallest permitted source excerpts and references. Keep private conversation, credentials and unrelated project history out of the assignment.

## Sequence I · Connect

### 11.1 What did I just approve?

**Scene.** “I like the second one. Build that.” Open the served B2 version and trace its exact source package. Separate choosing the design, allowing transfer to a repository, granting bounded edits, accepting a returned candidate and releasing it.

**Decision.** Preserve the manual handoff as the comparison case. Every automated path must identify the same approved version, repo, base, allowed branch and effects. If B3 appears before dispatch, keep the B2 decision attached to B2 and check whether it remains eligible.

**Exercise.** Change the displayed design after approval and withdraw the repository grant. The prior decision remains in history. The builder receives nothing. [Read the existing transfer conditions](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/handoffs/M06-A95-NATIVE-FINCH-OWNER-TRANSFER.md).

### 11.2 Can I close my laptop?

**Scene.** Two cards both say “Codex.” One uses a process on a laptop. The other starts work on provider infrastructure. Disconnect the laptop and separately disconnect the service that receives results.

**Decision.** Before handoff, show owner, payer, actual execution location, last confirmed availability, quota or reset when known, and supported controls. Give separate answers for **work continuing**, **updates reaching Sophia** and **the finished artifact being retrievable**. A cloud run can survive while the only follower goes offline.

**Exercise.** Make the owner host unreachable. Preserve the last observation with its time. Display “I can’t check the runner right now.” Do not infer completion or switch payer. Compare the [resource catalog](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/apps/studio/src/features/resources/native-catalog.ts#L22-L59) with [Studio requests 9–11](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md#L146-L197).

### 11.3 Did the job start?

**Scene.** The provider accepts the request and its response disappears. A minute later the worker restarts. A signed report eventually arrives.

**Decision.** Commit the assignment, authorization, reservation and pending operation before sending. At dispatch, recheck current authority and record a possible send before crossing the provider boundary. An ambiguous send creates an obligation to check the original operation. Keep its financial exposure open. A verified report can arrive even when the launch acknowledgment remains unknown.

```mermaid
sequenceDiagram
    participant S as Sophia
    participant W as Worker
    participant P as Provider
    participant R as Results
    S->>W: Claim the saved operation
    W->>W: Check scope and persist possible send
    W->>P: Submit once
    P--xW: Reply lost
    W->>S: Record uncertain launch
    S->>W: Recover the same operation
    W->>P: Inspect only if supported
    P-->>R: Return through an authorized channel
    R->>S: Match evidence and recheck current revision
```

**Exercise.** Compare a proven pre-send refusal, a timeout and a lost acknowledgment followed by the same return twice. Require one logical result and zero extra launches. A changed payload under the same key is a conflict. An unbound callback stays unverified. [Trace the gateway](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/runner-gateway.ts#L253-L300).

## Sequence II · Work together

### 11.4 Who needs to hear this?

**Scene.** “Explain the equation to me. Make the simulator work offline. Later, add a printable handout.” Meanwhile the builder asks whether to bundle the dataset.

| Input | Sophia’s response |
| --- | --- |
| Explain the equation | Answer in the conversation. Leave the build alone. |
| Work offline | Advance the relevant requirement and invalidate the affected implementation and tests. Keep independent research running. |
| Printable handout later | Queue a separate dependent task. Preserve the current turn. |
| Builder’s question | Route one visible question to the authorized person. Bind the answer to the exact open request, deadline and revision. |
| Permission to access a new source | Use the actual permission process. A conversational answer to another question conveys no grant. |

**Exercise.** Let research and Build each ask a yes/no question. Answer “yes” from another device after one expires. Require an unambiguous active target, one decision and a stable notification across reconnects. A missing target calls for clarification. [Compare T3’s question tool](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/mcp/toolkits/thread/tools.ts#L144-L175).

### 11.5 Did the builder use my correction?

**Scene.** Correction A says “Use a local dataset.” Correction B follows with “Use the corrected local dataset, edition 3.” Confirmation for A arrives last.

| Evidence | What Sophia can say |
| --- | --- |
| Correction B was durably admitted | “I’ve saved your change.” |
| Queued for a later safe point | “The current step may finish first.” |
| Provider accepted the exact message | “The service accepted it. I’m waiting for the builder.” |
| Read evidence for B on the intended turn | “The builder has seen the correction.” |
| Inspect the actual data loaded by the candidate and match edition 3’s digest | “The new version uses edition 3.” |
| Independent offline run opens that candidate and checks the expected calculation | “I checked edition 3 with the network disconnected.” |

**Decision.** Retain each correction separately. Track delivery and demonstrated effect independently. If provider read evidence is absent, an independent artifact check can still establish the outcome. Late A can update its own history only. Emit the public `steer.incorporated` for the applicable change after evidence. Do not clear B when A finishes.

**Exercise.** Race A, B and Stop. Make search return edition 2 after B was accepted. Read the current source revision directly before delegation. Hold dependent work if edition 3 cannot be obtained. An older search result cannot undo a confirmed correction. If a queued change is promoted, promote the original entry once and bind the active target. Where a route lacks that guarantee, offer a clearly labeled follow-up or hold. [Replay the pilot’s current behavior](#reproduce-the-probes).

### 11.6 What exactly stopped?

**Scene.** “Stop building. Keep the research.” A build has a queued follow-up, a delegated test and a pending repository change.

**Decision.** First prevent new sends and promotion for that attempt. Persist the Stop request, identify its actual reach, use the narrowest supported operation and reconcile the worker, children, queued inputs, writes and cost separately. “Stop requested,” “the process ended” and “all effects accounted for” have different evidence. Voice interruption ends speech. It does not cancel the assignment.

**Exercise.** Change the active run between the click and delivery. A thread-wide Stop is safe only when the entire affected thread and its children are within the approved scope. Otherwise hold new work, show what remains unknown and expose the authorized native control. A late answer may settle an obligation without becoming the selected version. [Inspect T3 Stop scope](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/packages/contracts/src/orchestratorMcp.ts#L787-L811).

## Sequence III · Come back

### 11.7 What does Resume mean?

**Scene.** “Continue where we left off.” Start with an authorized read. The user may only need the result that is already waiting.

```mermaid
flowchart TD
    A["Read current goal and reconcile original work"] --> B{"What is known?"}
    B -->|"Still running"| C["Reconnect and observe"]
    B -->|"Unclear"| D["Keep new sends blocked"]
    B -->|"Held and settled"| E{"Same grant, source, settings and supported resume?"}
    E -->|"Yes"| F["Resume once with remaining allowance"]
    E -->|"No"| G["Explain the gap and offer a new assignment if allowed"]
    B -->|"Ended"| H{"Which outcome?"}
    H -->|"Return missing"| L["Recover evidence without launching"]
    H -->|"Returned"| I["Verify or reopen the result"]
    H -->|"Stopped"| J["Keep this generation closed"]
    H -->|"Completed and more work requested"| K["Admit a distinct follow-up"]
```

**Decision.** Reconnect restores observation. A qualified Resume continues held work. A follow-up starts new work. A different provider gets an explicit handoff with permitted context, completed pieces, unresolved effects and remaining allowance. Preserve the parent goal. A stopped generation stays closed. Provider refusal and source withdrawal still apply.

**Exercise.** Compare browser closure, owner-host sleep, expired session and an explicit Stop. A provider’s command named `resume` may itself submit input. Never use it to poll. A fork creates a separate candidate. Rewind cannot undo a pushed commit or an external action. [Read Sophia’s control contract](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/execution/2026-11-08-incremental/contracts/02_RUNNER_AND_SESSION_PROTOCOL.md#L100-L131).

### 11.8 Where is the work?

**Scene.** A parent reports completion while its child waits for a decision. A follow-up on the same thread produces a different answer. The Studio tab is closed.

**Decision.** Record who is responsible for retrieving the result and when to check again. Extend the existing worker to claim a bounded observation, save the cursor and outstanding children, release the claim and wake on a hint or a scheduled check. If the lease expires, another worker continues observation from that record. No extra inference turn is necessary.

1. For a qualified T3 connection, wait on the exact environment, thread and run with `untilDelegatedWorkSettled: true`. A timed-out wait can coexist with a completed parent. Inspect authorized child requests when necessary. Use `untilOutput` only for a requested schema.
2. Keep the original run, the separately reported `resultRun` and the source of each output. Validate the relationship before using any bytes. A wait ending also permits failure, interruption or a pending decision. Never pick the newest message just because it is last.
3. For cloud returns, use a separately authorized result channel or a scoped repository change. Persist a bounded manifest and authenticated origin before acknowledging receipt. Check the actual repository, base, head, tree and bytes independently. A callback from an authorized sender proves only what that sender can attest.
4. If the original scope is gone, retain only permitted reconciliation metadata. If delivery is unsupported, leave a visible pending state with a native or manual return path. Never invent completion.

**Exercise.** Crash the follower, deliver a duplicate and then deliver different bytes under the same identity. Recover once, quarantine the conflict and preserve the original. [Inspect the external-agent guidance](https://github.com/pingdotgg/t3code/blob/afed833cbc84ee56883b998e7a1826ce3c8f8458/packages/contracts/src/orchestratorMcp.ts#L784-L832) and [the actual wait response](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/mcp/OrchestratorMcpService.ts#L4701-L4716).

### 11.9 Which version can I use?

**Scene.** The builder returns a working version that still uses edition 2. Research has independently verified a formula that applies to both editions.

**Decision.** Save a protected receipt where permitted. Keep the obsolete build out of the current view, speech and follow-on work. Reuse the formula only if its own inputs and permissions remain valid. Recheck the affected subgoal and assemble a new candidate. Apply the same rule to a deck, a report or code.

```mermaid
flowchart TD
    A["Bound and deduplicated return"] --> B{"Still authorized and current?"}
    B -->|"No"| C["Withhold or preserve permitted historical evidence"]
    B -->|"Yes"| D["Verify the actual artifact"]
    D -->|"Fails"| E["Explain the gap or propose bounded repair"]
    D -->|"Passes"| F["Commit only if revision and authority still match"]
    F -->|"State changed"| C
    F -->|"Committed"| G["Project once in Results"]
    G --> H["Recheck access on reopen, download or speech"]
```

**Exercise.** Withdraw the source between validation and commit. Require one transactional decision over the current grant, revision, accepted evidence and publication record. When stores differ, stage bytes privately and commit a conditional reference plus outbox event under the authoritative service. A process crash cannot make staged bytes visible. Treat a lost commit reply as a readback problem. Permission to show a candidate, save a workspace version and remember it for future conversations are three separate decisions. Verify the current selection even if an old receipt was valid. [Inspect Studio’s version reference](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/apps/studio/src/next/self/things/record.ts#L35-L45).

### 11.10 Does it work on an unfamiliar task?

**Scene.** An independent tester chooses another domain and withholds the expected answer. The person asks by voice, edits the canvas, continues by text on a second device and receives a result while another task is open.

**Decision.** Ship only the operations justified by the evidence for that route. Require independent source review, then separate in-app proof on the exact candidate. Keep a cumulative record of regressions and repeat affected checks after changes.

**Exercise.** Score [the first experiment](#the-first-experiment) on the normal entry path. Ask the tester to identify what was sent, what changed, what remains in doubt and which version is safe to use without seeing an internal log.

---

## What Sophia has today

**Source snapshot.** [Main `5a5d26707`](https://github.com/davidelaverga/Sophia/commit/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2) was last committed on 28 December. The newest visible branch tips were dated 31 December. Before this study branch, Git advertised **630 branch heads and 671 pull-request heads** including historical PRs. Of these, 127 branch refs and 168 PR refs were outside main ancestry, representing 188 distinct tips. Branches alone yielded 1,273 unique commits outside main. Including PR heads yielded **1,581**, adding 308.

I screened the commit subjects and changed paths across that whole set, then read the relevant implementations, tests and plans. These counts measure Git ancestry. They include superseded commits and equivalent work integrated under different hashes. Of 53 open PRs, six heads were already ancestors of main (#530, #531 and #605–608). Unpublished worktrees cannot be verified from this snapshot.

| Evidence | What it establishes | Consequence |
| --- | --- | --- |
| **Main** · [runner contract](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/runner-port.ts#L1-L31), [source policy](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/runner-port.ts#L90-L120), [dispatch](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/apps/worker/src/runner-dispatch.ts#L230-L240) | Create, queued input, Stop request, reconcile and status observation. Source scope is read-only. The stock worker accepts only off or unset for owner dispatch. | Preserve v1/v2 identities. A live writing builder, steer, question response, Hold and Resume need explicit new qualifications. |
| **Main** · [T3 mapping](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/t3-port-mapping.ts#L130-L252), [journal](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/runner-gateway.ts#L253-L300) | Four tools are allowed. A `steered` reply to a queue request is an unknown protocol violation. Recorded operations reconcile under their original identity. | Do not change `mode` in place or register a second dispatcher. |
| **Main** · [Build UI](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/apps/studio/src/features/explore/BuildHandoff.tsx#L712-L731), [return and review](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/apps/api/src/routes/founder-build-handoff.ts#L305-L410), [#689 recovery](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/handoffs/CF-R102-DOWNLOAD-RECOVERY-BACKEND.md#L3-L7) | Manual owner Codex exchange, separate return and verification. Recovery retrieves an existing sealed receipt. | Build authorization and transfer are separate. A download retry grants no execution authority. |
| **Main** · [Managed Explore](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/apps/worker/src/managed-explore-dispatch.ts#L322-L399), [DSH bridge](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/dsh-bundle/src/control-bridge.ts#L1161-L1198) | Managed Explore checks idle. DSH distinguishes next-turn from next-step input, with explicit exclusions for isolated Research, Finch and interactive roles. | Provider features alone cannot determine what a Sophia profile can do. |
| **Unmerged** · [#519](https://github.com/davidelaverga/Sophia/pull/519), [collection](https://github.com/davidelaverga/Sophia/blob/8f7770bf81801a2338bc121ea976c61c357495ae/packages/coordination/src/runner-gateway.ts#L469-L542), [result identity](https://github.com/davidelaverga/Sophia/blob/8f7770bf81801a2338bc121ea976c61c357495ae/apps/worker/src/runner-results.ts#L22-L64), [host route](https://github.com/davidelaverga/Sophia/blob/8f7770bf81801a2338bc121ea976c61c357495ae/apps/worker/src/owner-host-route.ts#L1-L32) | [Private results](https://github.com/davidelaverga/Sophia/commit/27d9a2536eaf27cd0f4c2d551c0833bc7f9afcb1) and [default-off routing](https://github.com/davidelaverga/Sophia/commit/8ef0633c90a734be46469a9b2d9333a447daf95e) also appear in #536–538. Two bounded scans must agree. The collector requires an accepted operation and stages private text. | Reconcile these changes selectively. An ambiguous-start callback needs its own evidence path. Text collection cannot verify a build. |
| **Overlapping work** · [#639](https://github.com/davidelaverga/Sophia/pull/639), [#642](https://github.com/davidelaverga/Sophia/pull/642), [integrated source](https://github.com/davidelaverga/Sophia/commit/25ec4aff5e8dc1b4ef11464ce7a2398b7c81b991) | A82 and migration 0161 match main byte for byte despite different commit ancestry. | Keep one source evidence record. Compare file contents before porting other changes. |
| **Together** · [Results service](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/docs/plans/results-from-a-service.md), [port](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/apps/studio/src/next/self/results/port.ts), [Build adapter](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/apps/studio/src/next/build/source.ts#L43-L88) | [The service change](https://github.com/davidelaverga/Sophia/commit/83d6a87ebefcbabe2831d3da0f80f768f9c7ada0) is on Together. The pilot has typed records, goal events and keyed actions. Pending local actions can disappear on close. Run and resource readers are simulated. | Persist accepted commands server-side. Reuse the page and wire the service once. Keep paid repair behind explicit admission. |
| **Pilot intake** · [#691](https://github.com/davidelaverga/Sophia/blob/b0a2b73411552e04f44d1de6b208ce4725e404c4/docs/plans/pilot-into-main.md#L12-L28), [#690](https://github.com/davidelaverga/Sophia/blob/01e5438ce39da6d9bc6d513fe16411157e1455ad/docs/handoffs/SC1-SLIDES-01.md) | #691 is the flagged Home slice. Studio Build is planned for part 5. #690 provides isolated editable slide work with its own checks. | Use slides to test generalization. Neither branch proves a hosted coding session. |

### How the plans fit together

- The [November runner contract](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/execution/2026-11-08-incremental/contracts/02_RUNNER_AND_SESSION_PROTOCOL.md) defines the durable owner boundary. The [December milestones](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/progress/SOPHIA-DESIGN-TO-BUILD-2026-12.md#L3-L14) retain **M6** manual exchange, **M7** automated Codex and **M8** separately qualified Claude Code. Both automated milestones depend on M6. A report return does not close a Build milestone.
- The [Studio backend requests](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md#L597-L614) and [result designs](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/docs/plans/real-results.md) point to one shared service. Show one quiet line near Sophia. A result arriving while the user is editing waits beside the current work. Reopen by exact version, with the same permissions on every device.
- **Project planning evidence, through 2 January.** The connected-execution proposal, subscription handoffs, Iteration 04, convergence gate, evaluation plan and architecture register (v48, AD-03/04/17/20/23/24) describe an earlier automatic Claude cloud return with uncertain launch acknowledgment, isolated delivery and reopen exercises, and a pending steering integration. Those are reported milestones. Their unpublished code and hosted readiness were outside this Git verification.
- **Integration order.** Finish the ordinary voice, text and canvas experience in Stage A. Include the pending steering design once in the existing integration review. Use one goal projection, including the builder’s questions and current change. Stage B adds connected execution and computer use after their separate qualifications and Stage A acceptance. The [release-trust restriction](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/coordination/SOPHIA-INC-2026-11/RELEASE_TRUST_AMENDMENT.md) remains in force.

## Which connection can do what?

**Use two complementary starting points.** Test an eligible Claude Code cloud routine for a laptop-independent, read-only return. Test Codex App Server on an authorized owner host for precise live steering. Evaluate Codex Cloud CLI separately for remote execution. Compare against native OpenAI and DSH on the same task. For the enrolled owner runner, qualify T3 first behind `SophiaRunnerPort`. Use direct App Server as the reference for precise turn control. Document a missing operation before selecting a narrow replacement behind the same port. Never drive one session through two controllers.

**Connection procedure.** Start in Resources. Select a provider-native account or an explicitly funded API route. For an owner runner, use the [owner-bound pairing and journal identity](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/docs/plans/owner-host-transport.md#L11-L50). Bind the exact provider instance, account, environment and project. Check the installed version, permitted operation, data scope, allowance, overage policy, supported return path and last observation. Test reachability and readback before delegating. Expire each capability independently on configuration, grant or account change.

Expose an operation only when the provider supports it, the adapter has demonstrated it and the current owner and project permit it. Use **available**, **unsupported**, **unverified** and **temporarily unavailable**, each with an observation time and reason. A capacity limit may permit an explicit new choice. A permission denial blocks that action across routes.

| Route and evidence | Send and steer | Reconnect and receive | Product decision |
| --- | --- | --- | --- |
| [Codex App Server](https://learn.chatgpt.com/docs/app-server) on the owner’s host | Initialize, then `thread/start` and `turn/start`. `turn/steer` requires `expectedTurnId`. If it changed, re-evaluate. `turn/interrupt` is separate. | Read the thread and page turns/items. `thread/resume` can restore a compatible session with `excludeTurns: true`. Inspect the terminal outcome and actual files. | First targeted steering test. A successful steer reply identifies the turn. It cannot certify the edit. The host must remain available. |
| [Codex Cloud CLI](https://learn.chatgpt.com/docs/changelog) · [0.180.0 source](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/exec/src/remote.rs#L248-L338) | `codex exec --cloud --json` can stream a native cloud task. `exec --cloud resume` rejects an active thread and submits another turn when eligible. | Persist the thread ID separately from turn acceptance. Verify the resulting branch or artifact. Test loss of the observing client before promising detached retrieval. | Qualify idle follow-up independently. Neither a thread ID nor a CLI login establishes a hosted third-party control API. |
| [Claude Code cloud routine](https://platform.claude.com/docs/en/api/claude-code/routines-fire) | An experimental trigger starts an existing routine and returns session ID and URL. The trigger has no read access or idempotency key. A second successful call creates another session. | Require an authorized callback, [connected tool](https://code.claude.com/docs/en/routines#connectors) or correlated repository evidence. The trigger supplies no transcript or Stop channel. | Prove delivery with the laptop off. Limit the routine’s connectors and repository rights. Silence leaves the outcome open. |
| [Claude Code cloud follow-up](https://code.claude.com/docs/en/claude-code-on-the-web#send-follow-ups-from-the-cli) | A separately authenticated eligible CLI can queue text with `claude -p … --cloud <session-id> --output-format json`. It exits after submission. | The returned ID and link concern the send. Retrieve the outcome independently. A local copy made by teleport has its own lifecycle. | Label the change queued. Check which source the artifact actually used. Expose native control if remote control is unavailable. |
| [T3 outside client](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/docs/user/outside-agents.md#L29-L43) | A qualified T3 host mediates the actual installed provider. Authorize a small command set for that environment. | Use correlated reads and bounded waits. Reestablish event subscriptions and reconcile gaps. | First owner-runner candidate. A running tray app cannot keep a sleeping computer executing. |
| [OpenAI Agents API](https://developers.openai.com/api/docs/guides/agents-api/sessions) | Input steers an active session or starts a turn if idle. One writer queues distinct follow-ups. Existing-session message keys have a 24-hour replay window. Session creation lacks that guarantee. | [Buffer the live stream, then page saved items](https://developers.openai.com/api/docs/guides/agents-api/sessions/events#how-to-recover-a-disconnected-stream). Merge by item ID. Resolve outstanding actions. [Hosted files](https://developers.openai.com/api/docs/guides/agents-api/environments/files) are tied to the completed turn. | Native, separately metered comparison. Keep the current dispatcher’s idle rule until a different mode is explicitly admitted. |
| [Claude Managed Agents](https://platform.claude.com/docs/en/managed-agents/events-and-streaming) or [Agent SDK](https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode) | Managed sessions support interrupt and follow-up events. SDK streaming input supports another message and interruption. Unread SDK input may still run after interruption. | Inspect managed history or persist the SDK session and workspace separately. Drain or account for queued inputs. | Distinct API arrangements. Qualify separately from the Claude Code routine. |

**Keep billing visible.** [OpenAI’s plan-sharing guidance](https://developers.openai.com/siwc/token-sharing-open-source) distinguishes locally hosted open-source use from paid or remotely hosted eligibility. [Anthropic’s conditions](https://code.claude.com/docs/en/legal-and-compliance) distinguish direct use of the unmodified client from a product intermediating consumer credentials. [Linked billing](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing) concerns Claude Platform usage. Do not collect consumer tokens, pool personal subscriptions or silently switch to a paid API. Keep quota, estimated spend, observed usage and settlement separate. If the route cannot enforce a required ceiling, withhold launch. On disconnect, revoke the binding for new work immediately. Preserve authorized readback and unresolved effects, and explain what may still be running.

## What to borrow from T3 Code

**The January 1 brief highlighted [v0.1.18](https://github.com/pingdotgg/t3code/releases/tag/v0.1.18) and the [December nightlies](https://github.com/pingdotgg/t3code/releases).** Sophia currently maps to [`ade473018`](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/t3-port-mapping.ts#L1-L28). The stable release is [`54edf6af8`](https://github.com/pingdotgg/t3code/tree/54edf6af83e72fefa86c2977afdd762b9075101c). The newest release observed was [`0.1.19-nightly.20270101.7146`](https://github.com/pingdotgg/t3code/releases/tag/v0.1.19-nightly.20270101.7146), posted 2 January at 00:02 in Rome. Treat the nightly as evidence for tests. Keep the existing runtime pin during this study.

| Finding | What to use in Sophia |
| --- | --- |
| **External results.** [Dec 30 release](https://github.com/pingdotgg/t3code/releases/tag/v0.1.19-nightly.20261230.7005) and [PR #68683](https://github.com/pingdotgg/t3code/pull/68683) explain following launched work and spotting children requiring action. [The older schema](https://github.com/pingdotgg/t3code/blob/ade473018d32003658b7d38693e083ee2e314bd8/packages/contracts/src/orchestratorMcp.ts#L501-L566) already had delegated waits and `resultRun`. | The new guidance makes the outside client’s responsibility explicit. Persist the unfinished check. A completed parent with `timedOut: true` still owes a check. A waiting status alone cannot identify a user decision. |
| **Steering.** [Stable send and wait](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/packages/contracts/src/orchestratorMcp.ts#L717-L785) expose optional read evidence, pending questions and structured output. [Codex receipts](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/orchestration-v2/Adapters/CodexSteerReceipts.ts#L9-L54) correlate a recorded message. | A direct T3 send has no expected-run field. Never promise a specific active run based only on a prior read. The `outputSchema` option prevents steering. Request structured output on an eligible turn. Require evidence before claiming incorporation. |
| **Queue promotion.** [Tool](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/mcp/toolkits/thread/tools.ts#L115-L142) and [handler](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/mcp/toolkits/thread/handlers.ts#L485-L493) identify both queued and target runs. The [dispatcher](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/mcp/toolkits/thread/handlers.ts#L57-L65) assigns a fresh command ID per call. | If both targets still match, test promoting the existing queued message once. If the reply is lost, inspect its fate before acting. Avoid enqueueing solely to steer when a later turn would be harmful. |
| **Interrupted and late work.** [Steer and Stop](https://github.com/pingdotgg/t3code/blob/afed833cbc84ee56883b998e7a1826ce3c8f8458/apps/server/stories/SteeringAndStop.story.ts#L252-L295), [parent settlement race](https://github.com/pingdotgg/t3code/blob/afed833cbc84ee56883b998e7a1826ce3c8f8458/apps/server/src/orchestration-v2/RemoteDelegatedTask.test.ts#L448-L524), [faster response to steering](https://github.com/pingdotgg/t3code/pull/70573). | Preserve an unconfirmed correction visibly. A child completion cannot reopen a settled parent or replace its checkpoint. Break a long wait so the user can speak without cancelling independent work. |
| **Continuity.** [Provider transition policy](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/orchestration-v2/ProviderSessionTransitionPolicy.ts#L29-L79), [remote launch gap](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/peer/RemoteDelegation.ts#L452-L474) and [safer rewind](https://github.com/pingdotgg/t3code/pull/69085). | Compare compatible identity, workspace and settings before reuse. Journal before launch. Branch an experiment from immutable inputs. Recheck current files before any restore. |
| **One conversation.** [Experimental Captains](https://github.com/pingdotgg/t3code/pull/67294) and [restart handling](https://github.com/pingdotgg/t3code/blob/afed833cbc84ee56883b998e7a1826ce3c8f8458/apps/server/src/orchestration-v2/CaptainReplyReactor.ts#L51-L105). | Borrow the concise status and return of unanswered questions. Give that responsibility to Sophia’s persistent agent within the shared goal design. Keep child evidence inspectable. |
| **Operational changes.** Stable adds on-demand MCP startup, tray support on Windows/Linux and a Copilot adapter. [Dec 31 browser changes](https://github.com/pingdotgg/t3code/releases/tag/v0.1.19-nightly.20261231.7085) improve sign-in interaction. | Measure idle resource savings against first-tool delay. Keep sign-in UX separate from provider authorization. Adding Copilot is outside this experiment. |

### Two upgrade checks that matter before live use

1. **100 versus 101 messages.** [Old T3](https://github.com/pingdotgg/t3code/blob/ade473018d32003658b7d38693e083ee2e314bd8/apps/server/src/mcp/OrchestratorMcpService.ts#L3033-L3045) defaults the omitted cursor to `-1`. [Stable T3](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/mcp/OrchestratorMcpService.ts#L4358-L4382) defaults to the newest page and [signals older data separately](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/apps/server/src/mcp/OrchestratorMcpService.ts#L4539-L4550). [Sophia’s first read](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/t3-port-mapping.ts#L200-L211) omits the cursor and [its decoder](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/t3-port-mapping.ts#L419-L425) follows only forward pages. Two identical scans can agree while missing the original input. The [#519 collector](https://github.com/davidelaverga/Sophia/blob/8f7770bf81801a2338bc121ea976c61c357495ae/packages/coordination/src/runner-gateway.ts#L686-L708) withholds an answer when it cannot tie it to the input. Test explicit `afterPosition: -1` for forward scans, bounded progress and complete coverage, including truncation and concurrent edits.
2. **50 versus 51 runs.** [T3 caps recent runs at 50](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/packages/contracts/src/orchestratorMcp.ts#L560-L575). [Sophia’s Stop test](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/t3-port-mapping.ts#L427-L437) needs the entire run set. A held queue also blocks settlement within that limit. More message pages cannot prove all 51 runs ended. Keep Stop pending until another qualified observation covers the outstanding work. Prefer a dedicated thread per independent writer and deliberate handoff after verified settlement.

**Upgrade decision.** Compare old and candidate pins against the same saved requests and fault cases. Recheck identity derivation, client namespace, reply shape, permissions, read side effects, host compatibility and the existing [source register](../SOURCE_MAP.md). On a lost launch reply, test a same-session `t3_thread_list` lookup with the original project, environment and request ID. An empty result can mean in flight. `list`, `wait`, queue promotion and pending questions all require extending today’s allowlist. Roll back by disabling new sends while preserving the original observation and settlement path for every existing attempt.

## The first experiment

**Proposed adaptation of Experiment B in the 1 January research brief.** Test the ability to keep a conversation going while delegated work changes. Following Study 10, write down the prediction first. A worker that stores the outstanding result check before disconnect should recover more complete work than a client-only follower, without increasing the number of launches. Reject the design if either the corrected result is lost or another job starts. The first useful deliverable is **one corrected result that survives a disconnect and reopens from the ordinary Studio surface**. A new settings panel or a second agent chat would not demonstrate that.

| Order | Run | Evidence required to advance |
| --- | --- | --- |
| 1 · Offline | Compare the frozen manual receipt, the existing owner runner and the proposed result path. Replay the three probes below, plus a lost start, duplicate callbacks, revoked access, an unanswered child and Stop. | No provider calls. No duplicate operations, stale promotion, cross-owner disclosure or stranded unknowns hidden as success. |
| 2 · Signed local | In the normal workspace, submit two different fictional read-only tasks. Join the existing goal and Results contracts. Use the actual restricted service role. Change the source twice, crash after commit before acknowledgment, then reopen on another signed device. | One current result per task, a superseded receipt where allowed, a persistent notice for unfinished work, and the same recorded choice after rejoining. A read-only principal must not depend on database-owner privileges. |
| 3 · One eligible external return | After the applicable gates, request one read-only report through an approved cloud path. Close the originating client before delivery. Reconnect independently. | Observe automatic return, authority, actual source, correct content, reopen and any unresolved usage. Keep launch certainty separate. No manual transcription in this test. |
| 4 · Live correction | For each eligible route, correct the same requirement mid-turn, then while idle. Answer a question from the second device. Repeat once with Stop racing the correction. | Compare targeted steer, queue, unsupported and uncertain paths separately. Verify the effect in the actual artifact. Check that the chargeable operation count matches the admitted work. |
| 5 · Build | Begin from the approved B2 package after the manual baseline. Use a disposable authorized branch with one writer. Compare automated Codex and Claude separately. | Bind repo, base, head, tree, allowed changes, asset hashes, tests and unresolved effects. Independently review and run the exact candidate. If released separately, verify the served version and configuration before claiming deployment. |

### How to score it

Use the same tasks and controllable failures across native OpenAI, DSH and each eligible external route. Include simultaneous research, slides and an isolated browser task. The browser check uses text only. Measure voice responsiveness in a separate matched voice run with a no-background baseline. An independent tester chooses at least one unseen task. Record denied and unavailable operations alongside successes.

| Proposed target from the brief | Measurement for this study |
| --- | --- |
| Zero stale results, duplicate effects, unauthorized actions or unsupported completion claims | Count each category separately across backend, Studio, speech and reopening. Any instance blocks that operation. |
| At least 95% successful steering | Verified changes at the promised boundary divided by eligible attempted corrections. Separate active steering from next-turn delivery. Count unconfirmed eligible cases as misses. Publish unsupported counts and route coverage. |
| 100% recovery | Recover the correct prior state without a second launch for every injected restart. An honestly unresolved effect must remain visible and fenced. Report how many actual outcomes were resolved separately. |
| At least 95% conversation availability | Predeclare opportunities to ask an unrelated question during work. Count those answered within the agreed interaction window without losing the active goal. |
| At most 150 ms added median first-audio latency | Compare paired end-of-utterance to first audible response under matched device, route and network conditions. Report the median of paired increases, tail latency, failures and sample size. |

These are proposed gates. Show raw counts and uncertainty. One successful trial can qualify the next experiment only. Track total cost per **verified, reopened** result, including retries, rejected work and review. Keep unknown usage visible.

### Where to make the first change

| Existing owner | Smallest useful change | Test that should fail first |
| --- | --- | --- |
| [Admission and outbox](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/persistence/src/runner-operations.ts#L158-L261) and [worker](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/apps/worker/src/runner-dispatch.ts) | Persist the outstanding observation and correlation with the goal revision. Recheck the grant before effect. Use the original journal after restart. | Lose the launch reply, restart and ensure the next action is observation. |
| [Runner port](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/runner-port.ts) and [mapping](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/packages/coordination/src/t3-port-mapping.ts) | Add only independently qualified, versioned operations. Start with complete reads, then exact change and question targeting. Keep incompatible operations explicit. | Fail to find the launch outside the newest page. Attempt a promotion after the target has changed. |
| [Result intake candidate](https://github.com/davidelaverga/Sophia/blob/8f7770bf81801a2338bc121ea976c61c357495ae/apps/worker/src/runner-results.ts) and [manual Build boundary](https://github.com/davidelaverga/Sophia/blob/5a5d267079c3c2d6914fe0817a85d127ffd1cfa2/apps/api/src/routes/founder-build-handoff.ts#L305-L410) | Normalize an authenticated return into a typed candidate. Keep a report evidence checker and a code verifier separate. Recheck at publication. | Submit valid bytes for a withdrawn source, or return different bytes under the same identity. |
| [Goal status](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/apps/studio/src/next/self/goals.ts#L50-L70) and [Results consumer](https://github.com/davidelaverga/Sophia/blob/3ae75183657686b3fce078a09348a82278630909/apps/studio/src/next/self/results/port.ts) | Bind events to revision and change ID upstream. Publish the current projection and a stable notice ID. Make pending and saved distinct. | Confirm A after B. Close the tab and reopen on another device. B must still be pending. |

## Reproduce the probes

**Local observations, 2 January.** The seven focused runner test files passed **334/334** on the main snapshot. The Together goal tests passed **5/5**. The following three additional probes exercised the actual decoder and pure Studio reducer with synthetic inputs. They demonstrate boundaries of those functions. They do not establish a production incident or a live provider result. The host used Node 24.24.0, while the repository pins 24.21.0. No full release gate was run.

| Probe | Observed result | Desired rule |
| --- | --- | --- |
| 101 synthetic messages, input at position 0 | Newest-page fixture read 100 and missed the input. Starting at `-1` read all 101 in two pages. | Missing coverage stays unknown. |
| 50 versus 51 completed runs, 50 visible | `stopSettled` returned true, then false. | Preserve the conservative result until complete coverage exists. |
| Receive A, receive B, incorporate A, complete A | The pilot displayed “with your change” and then “Workshop is done.” The current event shape has only goal, type and time for this decision. | Reduce by correction and revision before projecting. A cannot acknowledge B. |

<details>
<summary>Run with Bash from the pinned main checkout with the Together commit available</summary>

The fixture models the two pagination directions. It does not start a T3 server. The letters in the correction trace label the test inputs. Today’s reducer ignores those labels.

```bash
node --test packages/coordination/src/{runner-port,t3-port-mapping,runner-gateway,runner-journal,owner-host-agent,owner-host-channel,owner-host-port-proxy}.test.ts
tmpdir="$(mktemp -d)"
pilot=3ae75183657686b3fce078a09348a82278630909
for name in goals.ts goals.test.ts
do
  git show "$pilot:apps/studio/src/next/self/$name" > "$tmpdir/$name"
done
node --test "$tmpdir/goals.test.ts"
PILOT_DIR="$tmpdir" node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readCall, decodeThreadRead, stopSettled } from './packages/coordination/src/t3-port-mapping.ts'
const { goingOf } = await import(pathToFileURL(process.env.PILOT_DIR + '/goals.ts'))
const timeline = Array.from({ length: 101 }, (_, position) =>
  ({ position, messageId: 'm' + position, runId: 'r0' }))
const body = (items, n, extra = {}) => ({
  thread: { threadId: 't', activeRunId: null, runCount: n },
  recentRuns: Array.from({ length: Math.min(n, 50) }, (_, i) =>
    ({ runId: 'r' + i, status: 'completed' })),
  items, nextPosition: items.at(-1)?.position ?? null, hasMore: false, ...extra
})
for (const start of [undefined, -1]) {
  let cursor = start, pages = 0, found = false, total = 0
  do {
    const { afterPosition, limit } = readCall('env', 't', cursor).args
    const newest = afterPosition === undefined
    const items = newest ? timeline.slice(-limit)
      : timeline.filter(i => i.position > afterPosition).slice(0, limit)
    const info = newest ? { earlierPosition: 1 } : { hasMore: items.at(-1)?.position < 100 }
    const page = decodeThreadRead(body(items, 1, info), 't')
    assert(!page.error)
    pages++
    total += page.messages.size
    found ||= page.messages.has('m0')
    cursor = page.nextPosition
  } while (cursor !== null && pages < 4)
  console.log({ start, pages, total, found })
  assert.equal(found, start === -1)
}
for (const count of [50, 51]) {
  const page = decodeThreadRead(body([], count), 't')
  assert(!page.error)
  console.log({ count, settled: stopSettled(page) })
  assert.equal(stopSettled(page), count === 50)
}
const goals = [{ id: 'g', what: 'Workshop', dependsOn: [] }]
const events = [['running', 'initial'], ['steer.received', 'A'], ['steer.received', 'B'],
  ['steer.incorporated', 'A'], ['complete', 'A']]
  .map(([type, correction], i) => ({ type, correction, goal: 'g', at: i + 1 }))
for (const count of [3, 4, 5]) {
  const state = goingOf(goals, events.slice(0, count), 0)
  console.log(count, state.works[0]?.step ?? state.ended.get('g')?.what)
}
JS
```

</details>

<details>
<summary>Recreate the Git inventory in a fresh disposable clone</summary>

Use a fresh clone so the commands touch only the disposable audit refs. Counts will change as branches move, including the branch that adds this document. The frozen main commit keeps the comparison base fixed.

```bash
git fetch origin '+refs/heads/*:refs/remotes/audit-branches/*' '+refs/pull/*/head:refs/remotes/audit-pulls/*'
base=5a5d267079c3c2d6914fe0817a85d127ffd1cfa2
git for-each-ref --format='%(refname) %(objectname)' --no-merged="$base" refs/remotes/audit-branches refs/remotes/audit-pulls
git rev-list --count --remotes=audit-branches --not "$base"
git rev-list --count --remotes=audit-branches --remotes=audit-pulls --not "$base"
git log --format='%H %cs %s' --name-status -m --remotes=audit-branches --remotes=audit-pulls --not "$base"
```

</details>

**Begin with [Module 11.1](#111-what-did-i-just-approve).** Put B2 on screen. Point to the exact moment when the user’s choice becomes a permitted assignment. Everything that follows depends on being able to find that decision again.
