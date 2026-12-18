# 01 · Charter

## The question

Does an interface where a few finished, relevant cards lead, where Sophia is visibly present, and where the same shell carries a person from "what needs me" to an approved, built prototype, let a small non-technical team do the Finch journey faster and with fewer mistakes than today's Studio?

The pilot answers that with tasks on a real API, not with screenshots. V8.1 already showed how a beautiful prototype can hide a broken Send.

## Why now, and why small

- The repository is large and unreleased: about 201K lines of product code, 200 tables, all eight Design-to-Build milestones open on 8 December. A second app would double the problem Davide named: "overcrowd it with code without getting anything done."
- Studio already separates presentation from the hard parts. `apps/studio/src/api/` has typed clients, `projectors/projection.ts` projects the event stream, and `src/app/` holds about a hundred modules for sign-in renewal, kept sessions, lost-reply recovery, focus and deadlines. A new interface can reuse all of it and replace only what people see.
- So the pilot is a thin presentation layer with a hard size limit, and success means the codebase gets smaller.

## Scope

**In: one journey, five steps.**

1. **Home.** What needs you, as cards built from Sophia's records. One or a few lead; the rest stay reachable.
2. **Room entry.** A permanent, visible way into the project room directly above the composer. Text typed on Home survives entry. Send always answers.
3. **Studio loop.** A brief, a generated version in a sandboxed preview, a comment pinned to one element of one version, a regenerated version.
4. **Approve the exact version** on screen, then hand it to Build.
5. **Build report.** Stages a person understands, and a view of what changed from component up to page.

**Out, for the whole pilot.**

- Personal space, Constellation, Understanding, Direction, Explore, Resources, Connections.
- Any rebuild of voice, the call, or the light engine. They are embedded as they are.
- Any backend change: no migration, no new route, no worker or runtime change.
- Local companion, memory redesign, dreaming, Penpot, a native app.
- Team onboarding, pricing, the multi-team room.

If a goal seems to need something on the out list, the coordinator stops and asks. It does not widen scope.

## What the pilot produces

Even if the new Home loses, four things should survive on their own merit:

1. A **design token set** in DTCG format with a generated theme, and a decision on the component base.
2. A **surface catalog**: about ten registered components with typed props and named actions.
3. A **decide port** with a rules baseline and a measured comparison against one or two models.
4. A **Storybook workshop** for the new components, which is goal S2-03 finally landed.

## Success, decided before building

All four must hold for a surface to be promoted.

| Measure | Bar |
|---|---|
| **Tasks.** The same six tasks (07 §2) on old and new, desktop and phone. Planned for five people; Davide sits them himself unless he invites others at VP-11 (00, answer 5) | New is at least as fast on every task and clearly faster on two, with no more errors on any |
| **"What needs me now?"** asked after 10 seconds on Home | At least four of five people name the leading item correctly on the new Home |
| **Invariants** (07 §1) run as tests against both interfaces | All green on new. None may be weakened to pass |
| **Size.** Lines of TSX and CSS for the surface | New surface is smaller than the code it replaces, and the old code is deleted in the promoting PR |

The decision model has its own bar (07 §3): it stays only if it beats the rules baseline on labelled cases without a wrong-action rate above the agreed ceiling.

## Stop rules

- **Week-two checkpoint.** If the new Home is not at least equal on tasks and invariants with two people, stop building surfaces. Keep the tokens, catalog, decide port and Storybook; delete `home/` and `room-entry/`.
- **Size.** If `apps/studio/src/next/` passes 12,000 lines excluding tests and stories before VP-09 is done, stop and cut before continuing.
- **Touch budget.** If the pilot needs edits to more than the six existing files listed in 03 §3, stop and ask.
- **Backend pull.** If a goal cannot proceed without a backend change, mark it simulated, write the request, and move on. Three such requests in one week means the journey was mis-scoped: stop and re-plan with Davide.
- **Drift.** Two consecutive weeks where pilot PRs wait more than three days for Davide's review means the pilot is competing with Design to Build for his time. Pause until that is resolved.

## Timeline

Six weeks at most, with a checkpoint at the end of week two. Dates assume a start on Monday 21 December 2026 and should shift with the real start.

| Week | Goals | Ends with |
|---|---|---|
| 1 | VP-00 baseline, VP-01 tokens and atmosphere, VP-02 component spike, VP-03 Storybook, VP-04 catalog and host, VP-05 decide port | Davide approves a look. Component base chosen. One card renders from a spec in Storybook |
| 2 | VP-06 Home on the live needs API, VP-07 Room entry, VP-10 labelling starts | **Checkpoint**: two people do tasks 1 to 3 on old and new |
| 3 | VP-08 Studio loop | Comment pinned to an element produces a new version, simulated or replayed, labelled |
| 4 | VP-09 approval and Build report | Whole journey runs end to end in fixtures |
| 5 | VP-10 benchmark result, one fully live run of the journey | Evidence ledger shows which steps are live |
| 6 | VP-11 task sessions, verdict, promotion or deletion | One PR per surface that either deletes old code or deletes new code |

## Promotion and deletion

One surface at a time, never one big switch.

1. The surface meets the four bars.
2. Davide approves that surface as a significant UI candidate, by name.
3. A PR makes it the default and keeps the old one reachable at `?next=off` for two weeks.
4. A second PR deletes the old surface: components, CSS, tests, fixtures, plan notes that no longer describe anything.
5. If the surface fails, one PR deletes it from `next/` and records why in the ledger.

## Risks

| Risk | What contains it |
|---|---|
| Split attention with Design to Build | No backend work, a separate roster, the drift stop rule |
| Two interfaces to keep in step with every API change | The pilot imports the same API clients, so a contract change breaks both at typecheck, not in production |
| Judging "alive" by how it looks | Tasks and invariants decide. Design approval is necessary and not sufficient |
| A decision model that is confidently wrong | It only reorders prepared candidates, never gates an action, and falls back to a fixed order on low confidence or timeout |
| Beta dependencies (Astryx 0.7, json-render 0.24) | Exact pins, one adapter file each, a spike before commitment, and the option to keep `@sophia/ui` |
| The pilot quietly becoming permanent in parallel | The size limit, the two-week reachability window, and D8: both never stay |
