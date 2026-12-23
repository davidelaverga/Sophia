# 07 · Acceptance and evidence

## 1. Invariants

Behaviours that must hold on both interfaces. Each is an automated test in `apps/studio/e2e-next/invariants.spec.ts`, written once and run against today's Studio and the pilot through a small page-object for each. None may be weakened to make the pilot pass. A failure on today's Studio is recorded as a finding for its owners, not fixed inside the pilot.

| # | Invariant | How it is checked |
|---|---|---|
| I-1 | **Send is never silent.** Every Send shows an acknowledgment within one second and a result or a stated failure after | Type and send by button and by Enter, desktop and phone; assert the pending row, then the delivered row or the failure text |
| I-2 | **Send is never misrouted.** A message goes to the audience named beside the composer and nowhere else | Send from Home, from the room, from a project conversation; assert one delivery in the named thread and none in the others |
| I-3 | **Drafts survive.** A draft is kept per project and recipient across a refresh | Type, reload, assert the text and its audience line |
| I-4 | **Entering the room never loses text** and never sends it | Type on Home, enter, assert the text is in the room composer and no message exists |
| I-5 | **No Work in Personal, no Personal in Work.** Nothing private appears on a shared surface, and no project context is attached to a private message | Seed a private note and a project record with marker strings; assert each marker is absent from the other scope's DOM and request bodies |
| I-6 | **Readable.** Text at least 4.5:1, control boundaries at least 3:1, in every state | `e2e/contrast.ts` over every visible text node and control on each surface, including hover, focus, disabled and busy |
| I-7 | **Reachable.** Every action can be done with the keyboard alone and is named for assistive technology; focus is visible and returns where it came from | Tab through each surface; assert accessible names, focus order, and focus restore after closing a focus view |
| I-8 | **Touchable.** Pills and round buttons at least 40 px on a coarse pointer | Measure bounding boxes at 390 px width |
| I-9 | **Every screen can be left, and no wait is endless.** A slow read says so after six seconds; a wait offers the way out | Delay the fixture API; assert the slow note and a working way out |
| I-10 | **The version is exact.** The version named on screen is the one in the frame, and the approved one is named separately | Compare the frame's checksum with the named version's; add B3 and assert the approved label does not move |
| I-11 | **Adaptive parts never hide** verified state, a required action, or permission | With the decide adapter returning adversarial orders, timeouts and garbage, assert every candidate is still present with its actions and scope line |
| I-12 | **What is sent stays in sight.** While a call is live, the microphone, camera and share switches and Leave are reachable on every pilot surface | Join on the fixture room; visit Home and the pilot's Studio; assert the switches |
| I-13 | **Nothing simulated reads as real.** Any card or stage fed by a simulated or replayed source carries its label | Run the fixture pages; assert the label on every such element, and its absence on a fully live run |
| I-14 | **Reduced motion is respected.** | With `prefers-reduced-motion`, assert no transform or position animation runs |

I-1 exists because V8.1's Send appeared to do nothing. I-2's regression case is the sentence "can you send me the brief?", which V8.1's keyword router answered with a permission lecture.

## 2. The six tasks

The same tasks on today's Studio and on the pilot, at desktop (1280 by 800) and on a phone, in alternating order between people so neither interface always goes first. Each person gets the task as a sentence and nothing else. Record time to completion, wrong presses, whether help was needed, and what they said.

| # | Task as given | Done when |
|---|---|---|
| T1 | "You have just opened Sophia. Without pressing anything, tell me what needs you first." | They name the leading item, within 10 seconds |
| T2 | "Deal with that." | The decision, permission or approval is resolved, or they are on the screen where it is resolved |
| T3 | "Start writing a thought to Sophia, then go into the Finch room and say it to the team instead." | One message in the room's chat with their text, none anywhere else |
| T4 | "Look at the latest Finch prototype and tell the team the note field should be required, pointing at the field." | A comment exists on that version, pinned to that element (pilot) or attached to that version (today) |
| T5 | "Approve the version you think is right and send it to be built." | The intended version is approved and handed over, and they can say which version it was |
| T6 | "Is the build finished? What changed?" | They state the correct stage and at least one real change |

The checkpoint at the end of week two uses T1 to T3 with Davide. The final sessions use all six; the plan was five people, three of whom did not build Sophia, and Davide has said he will sit them himself (00, answer 5).

The bars are in 01: at least as fast on every task and clearly faster on two, no more errors on any, and four of five correct on T1.

## 3. The decision benchmark

**Cases.** About 200, in `tools/decide-bench/cases/*.json`. Each is a set of candidates as structured signals (kind, minutes to expiry, waiting time, whether it blocks others, whether it is the person's own, project activity in the last day), plus the label: the order or choice a careful person would want. No names, no message text, no personal content. Fixture scenarios supply most; the rest are shapes observed on the dev stack with values replaced.

**Labelling.** `vp-scout` drafts labels with a one-line reason each. Davide corrects the labels. With one labeller there is no agreement figure, so a 60-case subset is labelled twice by him a week apart and his self-agreement is reported instead.

**Adapters compared.** Rules (04 §4). A cheap language model with structured output. One hosted decision model. Optionally one local open-weight decider. The same questions in the same format go to each.

**Measured, per adapter and per use.**

- **Accuracy:** share of cases where the answer matches the label.
- **Wrong-action rate:** share of cases where following the answer would have put the labelled-first item out of the visible set, or offered a follow-up the label says not to offer. This is the number that matters.
- **Latency:** median and 95th percentile, measured from the harness.
- **Cost:** per thousand decisions at list price on the day.
- **Fallback rate:** how often the 400 ms deadline or a malformed answer would have triggered the rules.

**The bar for a model to stay.** On a held-out third of the cases it was never tuned on: wrong-action rate no higher than the rules', accuracy at least five points above the rules', and 95th-percentile latency under 400 ms. If nothing clears the bar, the pilot ships with rules, and that is a result worth having.

**Honesty rules.** The expected answer is never in the prompt. Prompts are fixed before the held-out set is run. Confidence values are reported and never used as a quality threshold unless the benchmark itself shows they separate right from wrong answers.

## 4. Evidence levels

| Level | Means | May support |
|---|---|---|
| **simulated** | Fixture pages, scripted data, Storybook | That the interface behaves as designed |
| **replayed** | Recorded real output played back | That the interface handles real shapes |
| **live (local)** | The real API on the dev stack, synthetic identities | That the bindings are right |
| **live** | The deployed API, real accounts, recorded by a person | A promotion decision |

A promotion needs live evidence for every step of that surface's part of the journey. A step that could only be simulated blocks promotion of the surface that contains it until its backend request is met, and the ledger says so.

## 5. The ledger

`docs/progress/VIOLET-PILOT-2026-12.md`, opened in VP-00 with this skeleton.

```markdown
# Violet pilot

Opened <date> on main `<sha>`, tree `<sha>`. Status: <week n of 6>.

## Goals
| Goal | Status | Attempt | Evidence reached | PR | Handoff |
|---|---|---|---|---|---|
| VP-00 | not_started | | | | |
…

## Decisions
| Date | Decision | Who | Where recorded |
|---|---|---|---|

## Size
| Date | `src/next/` lines (no tests, no stories) | CSS bytes | Old code a promotion would delete |
|---|---|---|---|

## Backend requests handed to Design to Build
| # | Request | Unlocks | Status |
|---|---|---|---|

## Checkpoint · week two
Tasks T1 to T3, per person, per interface, per width. Verdict and who gave it.

## Final sessions
Tasks T1 to T6. Bars from the charter, per surface. Verdict and who gave it.

## Findings on today's Studio
Invariant failures observed on the incumbent, for its owners.
```

Rules for the ledger: source, tests, hosted evidence and human acceptance are kept apart, as the repository's other ledgers do. Unknown stays unknown. Nothing is marked done from a worker's report alone.
