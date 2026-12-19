# VP-10 · Decision benchmark · attempt 1

Branch `violet-pilot/all`. Goal: docs/missions/2026-12-16-violet-pilot/06_GOALS.md, "VP-10 · Decision benchmark"; method in 07 §3.

No paid call was made. No key was asked for, read or written. Evidence so far is the benchmark's own, for the rules adapter only.

## What exists

`tools/decide-bench/` (how to run it: its README). Plain Node 24, no dependency, not a workspace package, so the lock, the workspace file and the runtime artifact are untouched.

- **Harness** (`src/run.ts`, `play.ts`, `stats.ts`, `output.ts`). Plays every case against every adapter through the decide port's own shapes and context check, applies answers the way the pilot does (`orderCandidates`, `applyRanking` and `isHard` are imported from `apps/studio/src/next/decide/rules.ts`, the baseline is the pilot's `rulesAdapter`), and reports per adapter and per use, over all cases and over the held-out third: accuracy, wrong-action rate, fallback rate, median and 95th-percentile latency, cost per thousand decisions, and whether the bar of 07 §3 is cleared. It logs per call what 04 §5 says a call records and never a context, a prompt or a key.
- **Cases** (`cases/*.json`): 200. Order beside the lead 100, weight of a version card 50, follow-up after approval 50; 65 held out. Kinds, minutes, counts and flags only.
- **Draft labels.** Every label is a draft with a one-line reason, written by `scripts/draft-cases.ts` from a plain rule that deliberately weighs signals the ordering rules ignore (an expiry within a day, three days of waiting, a busy project, the person's own item). They are a scout's guess, not Davide's judgement.
- **Review sheets** (`scripts/review-sheet.ts`, `scripts/apply-corrections.ts`, `src/sheet.ts`): `labels-to-correct.csv` for all 200, `labels-second-pass.csv` for the 60 to label again a week later without the drafts.
- **Adapters**: `rules` (run); `haiku` (Claude Haiku 5.5, Messages API by plain HTTP, JSON-schema output, thinking off, effort low); `openai` (OpenAI Decisions, `POST /v1/decisions`, `gpt-6-luna`).
- **Spend and keys** (`src/budget.ts`, `secrets.ts`): the refusals listed in the README.

## Rules-only result

`docs/coordination/VIOLET-PILOT/DECISION_BENCHMARK_RULES_ONLY.md`, byte for byte what `node tools/decide-bench/src/cli.ts` writes. Against the **draft** labels:

| Use | Accuracy (all / held out) | Wrong action (all / held out) |
|---|---|---|
| Order beside the lead | 51.0% / 57.6% | 4.0% / 6.1% |
| Weight of a version card | 62.0% / 62.5% | none defined |
| Follow-up after approval | 42.0% / 37.5% | 58.0% / 62.5% |

These numbers say how far the rules are from the drafts and nothing more until the labels are corrected. The follow-up row is the one to look at first: today's Studio always offers the handoff, so every case the label marks "no offer" counts as a wrong offer.

## Checks

| Check of the goal | Where | Result |
|---|---|---|
| Deterministic for the rules adapter | `test/run.test.ts`: two runs, same table and log byte for byte | passes |
| Reports accuracy, wrong-action rate, median and 95th latency, cost per thousand | `test/run.test.ts`, with a fake clock and invented prices | passes |
| Refuses a paid adapter without an explicit ceiling | `test/run.test.ts` (no ceiling, null, 0, negative, not a number: no call made); `test/adapters.test.ts` (the command line) | passes |
| Stops at the ceiling | `test/run.test.ts`: a fake adapter at an invented dollar a call, ceiling 5, exactly 5 calls; one ceiling across two adapters; unknown outcome charged its worst case | passes |
| Refuses free text over the label limit | `test/cases.test.ts`: a value, a key, an id and a nested id over 40 characters; the refusal does not repeat the text | passes |
| No key on disk or in logs | `test/adapters.test.ts`: a made-up key echoed back by a fake provider and thrown in an error never reaches the output or an error line; a file holding it is not written; the command line prints none and writes nothing when it refuses | passes |

Run here: 27 tests in `tools/decide-bench/test`, `tsc -p tools/decide-bench`, `oxlint --type-aware tools/decide-bench`, `prettier --check tools/decide-bench`. `apps/studio` was not changed. Not run: `pnpm check`.

## Not verified

- **Haiku adapter against the live service.** The request follows the Claude API reference (`anthropic-version: 2026-10-21`, `output_config.format` with a JSON schema, `thinking: disabled` at effort `low`, no sampling parameters). Its tests use a stand-in server.
- **OpenAI Decisions adapter against the live service.** Written from the public reference (developers.openai.com, Decisions, "create") as read on 2026-12-19. Taken from a summary of that page, to confirm on the first real call: a choice is sent as `{ "value": "..." }` and its answer's `choice` is that value. The API has no output limit to set, so the amount held back per call is a budget, not a bound.
- **Prices.** Haiku 5.5: $0.10 in and $0.50 out per million tokens, read from Anthropic's model table dated 2026-11-03; check it on the day. OpenAI Decisions: the reference states no price, a news report gives $0.10 per million input tokens; nothing is built in and the harness refuses to run it until a price is given.
- **Latency.** Measured from wherever the harness runs. A run from the cloud session would not stand for the deployed Studio's latency.

## Needs Davide

1. The labels corrected: the sheet is at `/mnt/project-files/violet-pilot/vp-10/labels-to-correct.csv`.
2. For the paid run: the two keys in the environment of whoever runs it, a spend ceiling, and the day's list price for OpenAI Decisions. A full run is about 449 calls per adapter; at the built-in Haiku price the amount held back is under $0.001 a call.
3. A week after the first pass, the 60-case second pass for the self-agreement figure.

## Deviations and gaps

- The labels were drafted by a script's rule, not by the `vp-scout` agent reading each case.
- The cases are invented shapes from the fixture scenarios. None is an observed shape from the dev stack: there is no dev stack in the cloud session.
- The rules' answer for the weight question is `sentence` (the first offered) and for the follow-up is "offer" (what the Studio does today). Neither default is written in the pack; both are stated in `src/adapter.ts` and `src/play.ts`.
- 07 §3 defines a wrong action for the order and the follow-up only, so the weight rows show none.
- The offer threshold (0.5) and the prompts are fixed in `src/play.ts` and `src/adapters/wire.ts`. No prompt has been tuned, so the held-out split is unused so far.
- Confidence values are recorded for OpenAI Decisions and not used.
- The optional local open-weight decider is not built.
- The repository's `pnpm test` and `pnpm typecheck` do not reach `tools/`; adding it there is a change to the root scripts and was left for a decision.
- `tools/decide-bench/tsconfig.json` names the Studio's Vite types by path, because the rules' type imports reach Studio modules that read the build environment.
