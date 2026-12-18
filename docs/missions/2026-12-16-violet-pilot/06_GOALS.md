# 06 · Goals

Twelve goals. A goal is an outcome; a coding session is one attempt at it. Each lists what a person can do when it is done, what it owns, who does it, its positive and adverse checks, and the evidence level it must reach. Goals start `not_started`; status changes only from real execution, recorded in the ledger.

```
Week 1   VP-00 ─┬─ VP-01 ── (Davide approves a look)
                ├─ VP-02 ──┐
                ├─ VP-03 ──┼─ VP-04 ──┐
                └─ VP-05 ──┘          │
Week 2   VP-06 ── VP-07               │     VP-10 (labelling starts)
         ── checkpoint ──             │
Week 3-4 VP-08 ── VP-09 ◄─────────────┘
Week 5   VP-10 (result) · one live run
Week 6   VP-11 verdict and cleanup
```

VP-01, VP-02, VP-03 and VP-05 can run in parallel after VP-00 because their folders do not overlap.

---

## VP-00 · Baseline and bindings

**Outcome.** The pilot is installed in the repository with nothing built, and everyone can see exactly what it will reuse.

**Owner.** Coordinator, with `vp-scout`.

**Does.**
1. Record the starting commit and tree, the state of CI on main, and which `VITE_SOPHIA_*` flags the deployed Studio and API serve today.
2. Install this package unchanged under `docs/missions/2026-12-16-violet-pilot/` and add its row to `docs/README.md` and `docs/missions/README.md`. `docs/DESTINATION_MAP.md` is left alone: its test accepts only `S<n>-<nn>` goal ids.
3. Copy the four agent definitions to `.claude/agents/`.
4. Propose the `AGENTS.md` amendment as its own commit.
5. Write `docs/coordination/VIOLET-PILOT/BINDING_MAP.md`: for each row of 03 §5, the exact exported functions and types, the flag each needs, and whether the route behind it is served in production, on the dev stack only, or by fixtures only.
6. Open the ledger `docs/progress/VIOLET-PILOT-2026-12.md`.
7. Capture the baseline: the six tasks in 07 §2 timed once by Davide on today's Studio at desktop and phone width, and line counts for the code a promotion would delete (Home: `features/personal/Welcome.tsx`, `NeedsYou.tsx`, their view modules and CSS).

**Checks.** Positive: `pnpm check` passes on the docs-only branch; every path in the binding map resolves. Adverse: the scout lists every 03 §5 module that no longer exists or has changed shape, and the coordinator corrects 03 before any build goal starts.

**Evidence.** n/a. Davide's answers are recorded in 00.

---

## VP-01 · Violet tokens and atmosphere

**Outcome.** A person opening the fixture page sees the Violet field, Sophia's light in it and three cards in each of two candidate treatments, at desktop and phone width.

**Owner.** `vp-builder`, then `vp-tester` for measurements.

**Owns.** `apps/studio/scripts/violet-tokens.mjs`, `apps/studio/src/next/theme/**`, `apps/studio/fixtures/next-look.html|.tsx`.

**Does.** Generate `violet.css` and `tokens.ts` from `tokens/sophia-violet.tokens.json`. Build the field (base, deep edge, two blooms), embed `SophiaLight` on it in `rest`, and hand-build one pill card, one sentence card with two tiles and one action card as static markup. Render primary-pill candidates A (ink) and B (violet) side by side.

**Checks.** Positive: every text pair at least 4.5:1 and every control boundary at least 3:1, measured by `e2e/contrast.ts`; pills at least 40 px on a coarse pointer; the generated CSS matches the tokens file (regenerate and compare). Adverse: with `prefers-reduced-motion`, nothing moves except opacity; with the dark theme chosen, the pilot root still reads (it keeps its own light ground and says so, or follows the dark roles; decide and record which).

**Evidence.** simulated. **Stops for Davide's approval** of candidate A or B and of the look. The losing candidate is deleted from the tokens file in the same PR.

---

## VP-02 · Component base spike

**Outcome.** A written decision, with numbers, between building the catalog on Astryx or on `@sophia/ui`.

**Owner.** Two `vp-builder` runs in separate worktrees, one per option; `vp-tester` measures both; the coordinator writes the decision.

**Owns.** `apps/studio/src/next/_spike/**` on two throwaway branches. Nothing from the spike merges.

**Does.** Each branch builds the same three things in the approved look: the composer with its Room entrance, one action card, one `PinNote`. Option 1 uses `@astryxdesign/core` 0.7.27 with a theme generated from the tokens (Astryx's own palette recipe, light and dark). Option 2 extends `@sophia/ui` (`Button`, `Card`, `Field`, `Tip`, `Menu`).

**Measure.** Lines of TSX and CSS written; bundle size added to the Studio's `next` chunk; contrast and target sizes; keyboard and screen-reader behaviour of the composer; whether the result still looks like Sophia in the approved look (Davide judges this one); how much of Astryx's default look had to be overridden; a small blind comparison in the manner of Astryx's "vibe tests": the same three prompts to a fresh `vp-builder` on each base, scored without knowing which is which.

**Decision rule.** Astryx wins only if it is smaller, passes the same measurements, and Davide does not see "everyone else's app". Otherwise keep `@sophia/ui` and borrow Astryx's methods: its motion and reduced-motion specs, authority labels on docs, agent-readable component docs.

**Evidence.** simulated. Decision recorded in the ledger by Davide.

---

## VP-03 · Storybook workshop

**Outcome.** `pnpm --filter @sophia/studio run storybook` opens a workshop for the pilot's components with network mocks, accessibility checks and an agent interface. This lands goal S2-03 of the frontend pack on the pilot's layer.

**Owner.** `vp-builder`. **Owns.** `apps/studio/.storybook/**`, the `storybook` scripts and dev dependencies in `apps/studio/package.json`, the lock.

**Does.** Storybook 11.0.7 on `@storybook/react-vite`, with the a11y addon, MSW 3 handlers built from the existing fixture data, the components manifest, and the MCP server enabled for local use so builders can look components up instead of inventing props. Stories live beside components as `*.stories.tsx` under `src/next/**` only. One global decorator sets `[data-next]` and the Violet theme.

**Checks.** Positive: the three VP-01 cards exist as stories and pass story tests with the a11y checks; `pnpm check` still passes and takes no more than two minutes longer; a production Studio build contains no Storybook code. Adverse: a story with a deliberate contrast failure fails the a11y check. Any install script a dependency wants is reported, not allowed silently.

**Evidence.** simulated. A story is simulated evidence and is never offered as proof of the live product; the frontend pack already says so.

---

## VP-04 · Surface catalog and host

**Outcome.** A spec built by code renders as real cards, and pressing a pill runs a named action whose result shows on the card.

**Owner.** Coordinator writes `catalog.ts` and the action list (the contract); `vp-builder` implements registry, host and components; `vp-tester` writes the adverse cases.

**Owns.** `apps/studio/src/next/surface/**`. **Depends on** VP-01 approved, VP-02 decided, VP-03.

**Does.** The ten components and eleven actions of 04, on json-render 0.24.0, with `zod` confined to `catalog.ts`. `SurfaceHost` validates a spec before rendering, shows the evidence label, and falls back to the plain ordered list on any surface failure.

**Checks.** Positive: every component has a story and passes a11y; three fixture specs (a pill card, the action card in 04 §2, a focus view) render identically in Storybook and on a fixture page; a press shows sending, then the result. Adverse: a spec with an unknown component type, a `Card` without a `ScopeLine`, three `PillButton`, an HTML string in a prop, or an action name not in the catalog is rejected and the plain list shows; an action handler given a spec-supplied target ignores it and uses the candidate's record; a renderer exception inside one card does not take down the others.

**Evidence.** simulated.

---

## VP-05 · Decide port and rules baseline

**Outcome.** One interface answers ordering questions, with rules behind it by default, a hard deadline and a logged fallback.

**Owner.** Coordinator writes `port.ts`; `vp-builder` implements `rules.ts` and the replayed adapter. **Owns.** `apps/studio/src/next/decide/**`.

**Does.** The types and guarantees of 04 §5; the ordering rules of 04 §4 as pure functions; an in-memory session log.

**Checks.** Positive: unit tests for every rule in 04 §4, including ties and empty sets. Adverse: an adapter that never answers is cut at 400 ms and the rules order stands; an adapter that answers with a choice not offered, or throws, falls back and logs it; no adapter can change the lead chosen by the hard rule or drop a candidate; the context object rejects any value longer than a short label, so message text cannot be passed by accident.

**Evidence.** n/a (pure).

---

## VP-06 · Home on live needs

**Outcome.** With the flag on, a signed-in person's Home shows what needs them as Violet cards built from the real needs API, with one leading, and every press goes where today's Home would take it.

**Owner.** `vp-builder` for `home/`; the coordinator makes the `SignedIn.tsx` edit itself; `vp-tester`; `vp-reviewer`.

**Owns.** `apps/studio/src/next/home/**`, `apps/studio/src/app/next.ts`, the one branch in `SignedIn.tsx`, the flag in `vite-env.d.ts`, `vite.next.config.ts`, `playwright.next.config.ts`, `e2e-next/home*.spec.ts`, `fixtures/next-home.*`.

**Does.** The flag (03 §3). `toCandidates` for the five need kinds and for projects with a live room. The field layout at desktop width and the single column on a phone. "Everything waiting". The plain-list toggle. Empty Home. The composer bound to the existing private send path, saying "private to you".

**Checks.** Positive: on the fixture API and on the local dev stack, the cards match the needs the service returns, one to one; every card has a scope line; a press on each kind lands where `api/needs.ts` says that need lives; `markSeen` removes a reply. Adverse: a slow needs read shows the slow note after six seconds and can be left; a refused read (401, 403) shows the closed-door notice, not an empty Home; an unknown-outcome write offers Try again with the same key; a need of an unknown kind is listed plainly, not dropped; with `?next=off` today's Home shows; with the build flag unset no pilot chunk is downloaded; invariants I-1 to I-9 in 07.

**Evidence.** live (local) required, live (hosted) wanted. **Stops for Davide's approval** of Home as a UI candidate.

---

## VP-07 · Room entry

**Outcome.** From Home, one visible press takes a person into the right project's room with their typed text intact, and Send always answers.

**Owner.** `vp-builder`; `vp-tester`. **Owns.** `apps/studio/src/next/room-entry/**`, `e2e-next/room-entry*.spec.ts`.

**Does.** The Room entrance above the composer on Home and on the pilot's Studio. Project choice when there are several. Carrying the draft across with the audience restated and nothing sent by the move. The existing Room, embedded unchanged.

**Checks.** Positive: type on Home, enter the room, the text is in the room's composer and the audience line has changed; Send from there appears once in the room's chat with a visible acknowledgment; Back returns to Home with the call kept, as today. Adverse: entering never joins audio or turns on a microphone by itself; a draft typed for "private to you" is never delivered to the room without a second explicit Send; leaving before the room joins drops the join request (`joinStands`); a failed send says so in place and keeps the text; the V8.1 regression is tested by name: "can you send me the brief?" is delivered as a message and never produces a permission refusal.

**Evidence.** live (local) required. Two real people in one room wanted before the checkpoint.

### Checkpoint · end of week two

Davide does tasks 1 to 3 of 07 §2 on old and new, desktop and phone. Results go in the ledger. The stop rule in 01 applies.

---

## VP-08 · Studio loop

**Outcome.** In a project, a person reads the brief, sees a named version in the sandboxed preview, pins a comment to one element, asks for a new version and compares the two.

**Owner.** Coordinator designs the pin model and the fixture scheme; `vp-builder`; `vp-tester`; `vp-reviewer`.

**Owns.** `apps/studio/src/next/studio/**`, the one branch in `ProjectShell.tsx`, `e2e-next/studio*.spec.ts`, `fixtures/next-studio.*`, and `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`.

**Does.** The version bar with the viewed and approved versions named. The preview through the existing fixed-frame and preview-address modules. Comment pins addressed by `{versionId, outputChecksum, elementId}`. The comment column as `PinNote` surfaces. Regenerate, against fixtures built from two recorded Finch versions (B1 and B2) whose HTML carries stable ids added in the fixture.

**The backend request it writes, and does not build.** (1) The generator stamps a stable id on every element and keeps ids stable across versions where the element survives. (2) Preview feedback accepts an optional element id. (3) A route that asks for a new version from a set of pinned comments. Each with the user-visible behaviour it unlocks.

**Checks.** Positive: the version named on screen is the one in the frame, verified by checksum; a pin survives reload and switching versions and shows as "on B1" when viewing B2; feedback saved through the existing client is stored against the version and checksum, live, even while the element id is simulated. Adverse: nothing inside the frame can read or call anything outside it; a comment on a version whose checksum no longer matches is shown as stale, not silently moved; an unavailable regenerate route is stated in words on the button's result, with the "simulated" label visible; B3 arriving does not change which version is shown as approved.

**Evidence.** Mixed and labelled per step: viewing and version-bound feedback live (local); element pins and regeneration simulated or replayed.

---

## VP-09 · Approval and Build report

**Outcome.** A person approves the exact version on screen, hands it to Build, and follows the Build as four understandable stages with a view of what changed.

**Owner.** `vp-builder`; `vp-tester`; `vp-reviewer`. **Owns.** `apps/studio/src/next/build/**`, approval parts of `next/studio/**`, `e2e-next/build*.spec.ts`.

**Does.** The approval focus view naming the version, checksum prefix and audience. `sendToBuild` through `api/explore-build-handoff.ts`. `report-view.ts` mapping the existing Build events and return records to the four stages. `StageList` and `ChangeList` surfaces. The Build-stage card on Home.

**Checks.** Positive: approving B2 records B2 and nothing else; the report's stage follows the event stream without a reload; a returned build shows its source commit and verification state from the record. Adverse: approval is impossible while the frame shows a different version from the one named; a provider "done" without Sophia's return record shows "not confirmed"; a gap in the event stream asks for a snapshot and the report does not invent a stage; an uncertain handoff offers Try again with the same key and never a second handoff; the report card never says "built" for a simulated run.

**Evidence.** Approval live (local). Build handoff and return replayed from a recorded run unless an owner-operated Build is available that week; if one is, one live run is recorded in week five.

---

## VP-10 · Decision benchmark

**Outcome.** A table that says whether any model beats the rules for Sophia's three decisions, at what cost and latency, and how often it would have done the wrong thing.

**Owner.** `vp-scout` drafts labels; Davide corrects them; `vp-builder` writes the harness; the coordinator reads the results. **Owns.** `tools/decide-bench/**`.

**Does.** About 200 labelled cases across the three uses in 04 §5, built from fixture scenarios and anonymised real shapes of needs, with no personal content. Adapters: rules; a cheap language model with structured output (Haiku 5.5); OpenAI Decisions, as Davide chose; optionally one open-weight decider run locally. Method in 07 §3.

**Checks.** Positive: the harness is deterministic for the rules adapter and reports per-adapter accuracy, wrong-action rate, median and 95th-percentile latency, and cost per thousand decisions. Adverse: the harness refuses to run a paid adapter without an explicit ceiling and stops at it; it refuses any case containing free text over the label limit; no key is written to disk or logs.

**Evidence.** The benchmark's own. **Needs Davide's** key and spend ceiling before any paid call.

---

## VP-11 · Task sessions, verdict and cleanup

**Outcome.** For each surface, a recorded verdict and a PR that makes the codebase smaller either way.

**Owner.** Coordinator prepares; Davide runs the sessions, decides and merges.

**Does.** The six tasks with at least five people on old and new, desktop and phone (07 §2). One fully live run of the journey, recorded. The four bars of 01 checked per surface. Then, per surface: the promotion PR and, two weeks later, the deletion PR for the old surface; or the PR deleting the pilot surface. A closing note in the ledger: what survived (tokens, catalog, decide port, Storybook), what was deleted, the backend requests handed over, and what the next experiment should be.

**Checks.** Positive: after cleanup, `apps/studio` has fewer lines than at VP-00's baseline plus the surviving pilot parts; `next-boundary.test.ts` still passes or is deleted with the folder. Adverse: no flag is left that nothing reads; no fixture or plan note describes a surface that no longer exists.

**Evidence.** live.
