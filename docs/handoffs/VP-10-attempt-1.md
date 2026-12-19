# VP-10 · Decision benchmark · attempt 1

> Read the **Review** section at the end first: an independent review changed the cases, the baselines and the labelling plan. Where the sections above it differ, the Review section stands.

Branch `violet-pilot/all`. Goal: docs/missions/2026-12-16-violet-pilot/06_GOALS.md, "VP-10 · Decision benchmark"; method in 07 §3.

No paid call was made. No key was asked for, read or written. Evidence so far is the benchmark's own, for the rules adapter only.

## What exists

`tools/decide-bench/` (how to run it: its README). Plain Node 24, no dependency, not a workspace package, so the lock, the workspace file and the runtime artifact are untouched.

- **Harness** (`src/run.ts`, `play.ts`, `stats.ts`, `output.ts`). Plays every case against every adapter through the decide port's own shapes and context check, applies answers the way the pilot does (`orderCandidates`, `applyRanking` and `isHard` are imported from `apps/studio/src/next/decide/rules.ts`, the baseline is the pilot's `rulesAdapter`), and reports per adapter and per use, over all cases and over the held-out third: accuracy, wrong-action rate, fallback rate, median and 95th-percentile latency, cost per thousand decisions, and whether the bar of 07 §3 is cleared. It logs per call what 04 §5 says a call records and never a context, a prompt or a key.
- **Cases** (`cases/*.json`): 200. Order beside the lead 100, weight of a version card 50, follow-up after approval 50; 65 held out. Kinds, minutes, counts and flags only.
- **Draft labels.** Every label is a draft with a one-line reason, written by `scripts/draft-cases.ts` from a plain rule that deliberately weighs signals the ordering rules ignore (an expiry within a day, three days of waiting, a busy project, the person's own item). They are a scout's guess, not Davide's judgement.
- **Review sheets** (`scripts/review-sheet.ts`, `scripts/apply-corrections.ts`, `src/sheet.ts`): `labels-blind-held-out.csv` for the 65 held-out cases (no draft shown; filled again a week later for the self-agreement figure) and `labels-drafts-tuning-set.csv` for the 135 others.
- **Adapters**: `rules` (run); `haiku` (Claude Haiku 5.5, Messages API by plain HTTP, JSON-schema output, thinking off, effort low); `openai` (OpenAI Decisions, `POST /v1/decisions`, `gpt-6-luna`).
- **Spend and keys** (`src/budget.ts`, `secrets.ts`): the refusals listed in the README.

## Baselines-only result

`docs/coordination/VIOLET-PILOT/DECISION_BENCHMARK_RULES_ONLY.md`, byte for byte what `node tools/decide-bench/src/cli.ts` writes. **Every label is still a script's draft, so each figure is a distance from that script and says nothing about quality.** On all cases (held-out sets are 33, 16 and 16 cases):

| Use | Row | Accuracy | Wrong action | Withheld |
|---|---|---|---|---|
| Order beside the lead | rules | 34.0% | 7.0% | n/a |
| Weight of a version card | constant, always sentence (no rule exists) | 68.0% | none defined | n/a |
| Weight of a version card | plain hand rule (proposed) | 82.0% | none defined | n/a |
| Follow-up after approval | constant, always offer (no rule exists) | 46.0% | 54.0% | 0.0% |
| Follow-up after approval | plain hand rule (proposed) | 84.0% | 16.0% | 0.0% |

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

1. **The 65 held-out cases labelled blind**: `/mnt/project-files/violet-pilot/vp-10/labels-blind-held-out.csv`, with `how-to-label.md` beside it (about 35 to 45 minutes). A week later, the same sheet again for the self-agreement figure. Optional: `labels-drafts-tuning-set.csv`.
2. **The plain hand rules confirmed or replaced** (README, "Baselines"): they are what a model is held against for the weight and the follow-up.
3. **Whether to label more weight and follow-up cases.** Each has 16 held-out cases; the bar is not read under 30.
4. For the paid run: the two keys in the environment of whoever runs it, a spend ceiling, and the day's list price for Haiku and for OpenAI Decisions with its date. A full run is 200 requests per adapter.

## Deviations and gaps

- The labels were drafted by a script's rule, not by the `vp-scout` agent reading each case.
- The cases are invented shapes from the fixture scenarios. None is an observed shape from the dev stack: there is no dev stack in the cloud session.
- No rule exists for the weight or the follow-up. The harness falls back to a constant there (`sentence`, the first offered; "offer"), reported as a constant, and a proposed plain hand rule is the baseline. Neither is written in the pack; both are stated in `src/adapter.ts`.
- 07 §3 defines a wrong action for the order and the follow-up only, so the weight rows show none.
- The offer threshold (0.5) and the prompts are fixed in `src/play.ts` and `src/adapters/wire.ts`. No prompt has been tuned, so the held-out split is unused so far.
- Confidence values are recorded for OpenAI Decisions and not used.
- The optional local open-weight decider is not built.
- The repository's `pnpm test` and `pnpm typecheck` do not reach `tools/`; adding it there is a change to the root scripts and was left for a decision.
- `tools/decide-bench/tsconfig.json` names the Studio's Vite types by path, because the rules' type imports reach Studio modules that read the build environment.

## Review (independent, 2026-12-19) and what changed

An independent read-only review of 3a9e886 found 14 points; its verdict was that the rules-only table was not meaningful to show as a result. All 14 were real. What was done:

| # | Finding | Done |
|---|---|---|
| 1 | Weight and follow-up "rules" rows were label base rates | Fixed. Those rows are printed as "no rule exists today; constant baseline (always X)". A `plain hand rule` adapter is the baseline there, written down as a proposal for the owner. Nothing claims what today's Studio does. |
| 2 | "Never offer" cleared the follow-up bar | Fixed. The error is two-sided (wrong action and withheld), both reported, both in the bar; a test plays "always" and "never" against the bar. |
| 3 | Order ids leaked which item the label promotes | Fixed. Ids are the kind plus four meaningless characters, the twist lands on a random soft item, candidates and families are shuffled; a test plays six id and position shortcuts and none beats the rules. |
| 4 | Labels are a second hand-written rule | Addressed by process, not by code: the owner labels the 65 held-out cases **blind** (no draft, no reason, items lettered in a meaningless order). `ok` is refused on a held-out case. Every output says a figure against drafts is a distance from a script. The 135 others are the tuning set. |
| 5 | A reply with unrecognised usage was charged zero | Fixed. Missing or zero input tokens read as unknown: counted at the worst case, and the adapter stops after three. |
| 6 | OpenAI worst case not a bound; Haiku price trusted | Fixed. An adapter says whether its output is limited; where it is not the output prints "ceiling plus one call". Every paid adapter needs a price read within 30 days, with its date. |
| 7 | Sample sizes cannot carry the bar | Partly. Each rate carries its 95% interval and count; under 30 cases the bar reads "too few cases"; 93 of 100 order cases hold six or more candidates; hard cases now freeze one item and twist another. **Left:** weight and follow-up still have 16 held-out cases each, by the instruction to keep 65 held out; their bar cannot be read until more are labelled. |
| 8 | Ten drafts gave a false reason | Fixed. The reason is derived from the actual difference and names the own-item rule; a test ties "the rules order is kept" to the order being kept. |
| 9 | Order latency and cost were per call, four calls a decision | Fixed. Every case is one request (the port's `questions[]`), so latency, the 400 ms deadline and cost are per decision. This is the shape the product would have to call it in; the pilot does not call the port for the order yet. |
| 10 | Failed calls put phantom cost in the table | Fixed. Reserved (against the ceiling) and billed (reported usage) are separate; the cost column uses billed. Five failed calls in a row stop the adapter. |
| 11 | Confidence not reported; a wrong scale would silently fall back | Fixed. Confidence is recorded per question and reported for right and wrong cases; fallback reasons are counted per adapter; a confidence outside 0 to 1 fails the call with a message naming the scale. |
| 12 | Tests that proved little | Fixed. See `test/`: 42 tests. |
| 13 | Secret handling gaps | Fixed. README no longer shows keys inline; a paid run without a key holder is refused; a key under 8 characters is refused; of a provider's error only the status and error type are kept. |
| 14 | Unflagged unverified OpenAI parts | Flagged, in `src/adapters/openai-decisions.ts` and here: the `{ value }` choice format, the usage field names (`usage.input_tokens`, `usage.output_tokens`), the confidence scale (assumed 0 to 1), answers read by `name` when every answer carries ours and by position otherwise, and no output limit. |

Still true after the fixes:

- Drafts remain a script's rule, and the draft for an order case is still built from the rules order. They are for the tuning set only.
- Cases are invented shapes; none is observed on a dev stack.
- Neither paid adapter has been run against its live service. The first Haiku structured-output call may be slow and count as a timeout.
- Asking four places in one request changes the question a model sees from the first attempt (it no longer sees what it already picked); the legend tells it to name a different item for each.

Checks after the fixes: 42 tests in `tools/decide-bench/test`, `tsc -p tools/decide-bench`, `oxlint --type-aware tools/decide-bench`, `prettier --check tools/decide-bench docs`. Not run: `pnpm check`. `apps/studio` was not changed.
