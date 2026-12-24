# Violet pilot

Opened 16 December 2026 on main `03708a63a1dca3f40f7e2cc939e17f074c90debe`, tree `a3ab9edbe4c8a11428e443b1c2757536e9f986be`. Status: week 0, VP-00 in review. Nothing is built.

Mission pack: [docs/missions/2026-12-16-violet-pilot/](../missions/2026-12-16-violet-pilot/00_START_HERE.md). Binding map: [coordination/VIOLET-PILOT/BINDING_MAP.md](../coordination/VIOLET-PILOT/BINDING_MAP.md).

Roster for this mission only: one coordinator on Fable 5.2 in the project thread; `vp-scout` (Haiku 5.5), `vp-builder`, `vp-tester`, `vp-reviewer` (Sonnet 5.5) from `.claude/agents/`. Davide reviews and merges every pilot pull request and approves every significant UI candidate by name. No agent merges, deploys or spends.

## Goals

| Goal | Status | Attempt | Evidence reached | PR | Handoff |
|---|---|---|---|---|---|
| VP-00 Baseline and bindings | in review | 1 | n/a (documentation) | [#651](https://github.com/davidelaverga/Sophia/pull/651) | [attempt 1](../handoffs/VP-00-attempt-1.md) |
| VP-01 Violet tokens and atmosphere | in review | 1 | simulated | [#653](https://github.com/davidelaverga/Sophia/pull/653) | on its branch |
| VP-02 Component base spike | decided: `@sophia/ui` | 1 | simulated | none (throwaway) | Decisions, below |
| VP-03 Storybook workshop | in review | 1 | simulated | [#655](https://github.com/davidelaverga/Sophia/pull/655) | on its branch |
| VP-04 Surface catalog and host | in progress (contract half in review) | 1 | simulated | [#656](https://github.com/davidelaverga/Sophia/pull/656) | on its branch |
| VP-05 Decide port and rules baseline | in review | 1 | simulated | [#652](https://github.com/davidelaverga/Sophia/pull/652) | on its branch |
| VP-06 Home on live needs | approved 2026-12-17 | 2 | simulated | [#657](https://github.com/davidelaverga/Sophia/pull/657) | [attempt 1](../handoffs/VP-06-attempt-1.md), [attempt 2](../handoffs/VP-06-attempt-2.md) |
| VP-07 Room entry | approved 2026-12-18 | 1 | simulated | [#657](https://github.com/davidelaverga/Sophia/pull/657) | [attempt 1](../handoffs/VP-07-attempt-1.md) |
| VP-08 Studio loop | approved 2026-12-18 | 1 | simulated | [#657](https://github.com/davidelaverga/Sophia/pull/657) | [attempt 1](../handoffs/VP-08-attempt-1.md) |
| VP-09 Approval and Build report | approved 2026-12-19 | 1 | simulated | [#657](https://github.com/davidelaverga/Sophia/pull/657) | [attempt 1](../handoffs/VP-09-attempt-1.md) |
| VP-10 Decision benchmark | in progress: harness and cases built, reviewed (14 findings fixed), free baselines run; the 65 held-out cases are labelled blind by the owner; the first model (OpenAI Decisions) was run on 22 December and does not beat the default order | 1 | the benchmark's own (free baselines, against drafts) | [#657](https://github.com/davidelaverga/Sophia/pull/657) | [attempt 1](../handoffs/VP-10-attempt-1.md) |
| Adaptive Home (added by the owner, 2026-12-19) | approved 2026-12-22 | 1 | simulated | [#657](https://github.com/davidelaverga/Sophia/pull/657) | [attempt 1](../handoffs/VP-ADAPT-attempt-1.md) |
| VP-11 Task sessions, verdict and cleanup | not_started | | | | |

## Decisions

| Date | Decision | Who | Where recorded |
|---|---|---|---|
| 2026-12-16 | The pilot lives in `apps/studio` behind `VITE_SOPHIA_NEXT`, not on a long-lived branch | Davide | pack 00, answer 1 |
| 2026-12-16 | Davide, not Luis, reviews and merges this pilot's pull requests | Davide | pack 00, answer 2 |
| 2026-12-16 | Light violet is the pilot's default appearance; the dark room stays available | Davide | pack 00, answer 3 |
| 2026-12-16 | OpenAI Decisions is the hosted model in the benchmark. Key source and spend ceiling not yet given | Davide | pack 00, answer 4 |
| 2026-12-16 | Davide sits the task sessions himself | Davide | pack 00, answer 5 |
| 2026-12-16 | The primary pill is ink (candidate A); violet is kept for Sophia and live things. Studio's shadow, glow and motion guards leave `src/next/` to the pilot's own guard. The changed runtime identity is accepted so Storybook lives in the workspace | Davide | decision cards, 16 December |
| 2026-12-17 | The agent definitions in `.claude/agents/` are the ones in force and now differ from the sealed copies in the pack's `claude/agents/`: a builder may add the dependencies its brief names from 03 section 6 and may embed the modules 03 section 4 allows; the tester runs `e2e/next-*.spec.ts` with the command in its brief until VP-06 adds `playwright.next.config.ts`; the scout has no shell; the reviewer's read-only rule is an instruction, not an enforced limit. This also supersedes 05 section 3's "needs a dependency" stop for dependencies a brief names | Coordinator, after the 17 December review | review comments on pull request 651 |
| 2026-12-17 | The catalog is built on `@sophia/ui`, not Astryx (VP-02). The spike page weighed 239 KB of script and 155 KB of CSS on `@sophia/ui` against 1,048 KB and 481 KB on Astryx 0.7.27; lines written were 876 against 657. In the blind comparison two judges preferred the `@sophia/ui` result on all three prompts (67 and 64 of 75 against 43 and 48); the draw put it on the same side each time. Borrowed from Astryx: its motion and reduced-motion specs and agent-readable component docs. Nothing from the spike merges | Davide | decision card, 17 December |
| 2026-12-18 | The size stop rule of the charter (01, «Stop rules») is raised from 12,000 to 16,000 lines of `apps/studio/src/next/` excluding tests and stories. The folder stood at 13,428 when VP-09 was due to start; the excess is work asked for after the charter (live mode, the richer Home). The sealed charter file is left as installed; this row is the rule in force | Davide | decision card, 18 December |
| 2026-12-19 | Approval and Build report (VP-09) is approved with "Who builds it" shown. A low or spent subscription quota warns before the handoff and never blocks it | Davide | decision card, 19 December |
| 2026-12-19 | Model first, inside guarantees. The charter's line that rules come first and a model only reorders the tail (01) is replaced: a short list of guarantees stays as rules, a decision model chooses the rest among what the catalog allows, and what the person does feeds back. The sealed charter is not edited. The proposed guarantee list is `docs/coordination/VIOLET-PILOT/GUARANTEES.md`; the study is the document "Sophia: decision models and adaptive UI" | Davide | decision card, 19 December |
| 2026-12-19 | The size stop rule is raised again, from 16,000 to 20,000 lines of `apps/studio/src/next/` excluding tests and stories, for the adaptive Home | Davide | decision card, 19 December |
| 2026-12-19 | The calm default order of Home: a meeting that is waiting first, then what needs a decision or a permission, then a work result; a decision model may sort better. The kinds he did not name (approval wanted, mention, reply, Build stage, live room) are placed from his 65 blind answers | Davide | his message of 19 December; `decide/rules.ts` `KIND_ORDER` |
| 2026-12-21 | Correction to the row above: the first build put a permission before a decision. His message names the decision first, and so do 3 of his 4 blind answers that hold both, so the default is now guest, decision, permission, work result | Davide's words of 19 December, applied by the coordinator | `decide/rules.ts` `KIND_ORDER` |
| 2026-12-22 | The adaptive Home is approved, with the owner's order as the default (candidate at 20ad12b, merged with main at 1e5d2a3) | Davide | decision card, 22 December |
| 2026-12-22 | The first model test runs with OpenAI Decisions under a ceiling of $2 in total | Davide | decision card, 22 December |

## Open, needing Davide

- Confirm or correct the guarantee list (`docs/coordination/VIOLET-PILOT/GUARANTEES.md`), in particular the bound of two changed positions per visit.
- Which model to try first, and whether personal-space history may leave the device (proposed: a small language model first; no, a local model for that space).

- The OpenAI key, an Anthropic key for Haiku 5.5, a spend ceiling and the day's list prices for Haiku and OpenAI Decisions, before any paid call in VP-10 (how: `tools/decide-bench/README.md`).
- The 65 held-out cases of the decision benchmark labelled blind (sheet `labels-blind-held-out.csv`, guide `how-to-label.md`), and the same sheet filled again a week later; the plain hand rules for weight and follow-up confirmed or replaced.
- Which `VITE_SOPHIA_*` flags the deployed Studio serves, so "live" can be claimed honestly for Home (binding map, "Served").
- The six baseline tasks timed once on today's Studio (pack 07 §2), any time before the week-two checkpoint.

## Size

| Date | `src/next/` lines (no tests, no stories) | Pilot CSS bytes | Old code a Home promotion would delete |
|---|---|---|---|
| 2026-12-16 | 0 | 0 | `features/personal/Welcome.tsx` 709, `NeedsYou.tsx` 95, the Home parts of `places-view.ts` (621) and `Places.tsx` (754), and their share of `personal.css` (69,672 bytes) |

Baseline for the whole Studio at the opening commit: 108,901 lines of TypeScript and TSX outside tests under `apps/studio/src`, and 554,864 bytes of CSS.

## Backend requests handed to Design to Build

None yet. VP-08 writes them.

## Checkpoint · week two

Not reached.

## Final sessions

Not reached.

## Findings on today's Studio

None recorded.
