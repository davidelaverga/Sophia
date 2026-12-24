# Decision benchmark

The benchmark of the Violet pilot's goal VP-10 (`docs/missions/2026-12-16-violet-pilot/06_GOALS.md`, method in `07_ACCEPTANCE.md` §3). It answers one question: does any model beat a hand-written baseline for Sophia's three decisions, at what cost and latency, and how often would it have done the wrong thing?

It is not part of the product and not a workspace package. It runs on plain Node 24 with no dependency of its own, and it reuses the pilot's rules and decide port from `apps/studio/src/next/decide/` rather than copying them.

## Run it

```sh
# The two free baselines. Costs nothing, calls nothing, gives the same bytes every time.
node tools/decide-bench/src/cli.ts

# With the paid adapters. Each needs its key in the environment, a spend ceiling, and the day's list price.
node tools/decide-bench/src/cli.ts \
  --adapters rules,hand-rule,openai,openai-unguided --ceiling-usd 2 \
  --price openai=IN:OUT --price-date YYYY-MM-DD
```

`openai` sends the owner's order in his own words (`GUIDANCE` in `src/adapters/wire.ts`) with every request; `openai-unguided` leaves them out, so the report shows what the words are worth. Both are fixed before any held-out case is run.

`--deadline-ms N` lets an answer take longer than the product's 400 ms and still count, for a run far from where the product would call from. The report says so, and the bar still holds the 95th percentile to 400 ms.

The keys are read from `ANTHROPIC_API_KEY` and `OPENAI_API_KEY`. Export them from a secret store or with `read -s` before the command; do not write them on the command line, where they would stay in the shell history.

`results.md` and `results.json` are written to `tools/decide-bench/out/` (not tracked), or to `--out DIR`.

Checks, from the repository root:

```sh
node --test "tools/decide-bench/test/*.test.ts"
pnpm exec tsc --noEmit -p tools/decide-bench
pnpm exec oxlint --type-aware tools/decide-bench
```

The repository's own `pnpm test` and `pnpm typecheck` do not reach this folder; `pnpm lint` and `pnpm format:check` do.

## What it will not do

- **Run a paid adapter without an explicit ceiling.** No `--ceiling-usd`, zero, or not a number: it refuses before any call. One ceiling covers the whole run. Before each call it holds back the most that call is expected to cost; when the next call would not fit, that adapter stops and the output says so.
- **Count an unknown cost as zero.** A call that fails, or whose reply does not report its usage in a form the adapter reads, is counted against the ceiling at its worst case. After three replies with unreadable usage, or five failed calls in a row, the adapter stops. What was counted against the ceiling (reserved) and what the provider reported (billed) are shown apart; the cost column uses the second only.
- **Promise more than it can hold.** Haiku's request carries an output limit, so its worst case is a bound. OpenAI Decisions has no output limit to send: for it the ceiling holds to "ceiling plus one call", and the output says so.
- **Run a paid adapter on an old price.** Every paid adapter needs a list price read within the last 30 days, given with its date. The Haiku price in `src/prices.ts` is a dated reference to check against, not a default that runs.
- **Read a case that could carry message text.** Any string in a case's input longer than the decide port's label limit (40 characters), any key the shape does not name, or a labeller's note longer than one line of 160 characters is refused, and the refusal does not repeat the text.
- **Write or print a key.** Keys are read from the environment at run time, kept in memory, sent only in the request header, withheld from every error, and a file that would contain one is not written. A key too short to withhold (under 8 characters) is refused. Of a provider's error only the HTTP status and its error type are kept.

## The cases

`cases/*.json`, 200 in all: 100 for the order of the cards beside the lead, 50 for the weight of a version card, 50 for whether to offer the follow-up after an approval. They hold kinds, minutes, counts and flags only. An item's id is its kind and four characters that mean nothing, and a case holds its items in a shuffled order, so neither an id nor a position hints at a label (a test plays shortcut policies to check).

- **Held-out set: 65 cases, labelled blind by the owner.** No prompt is tuned on them and the bar is read on them only.
- **Tuning set: 135 cases.** Prompts may be tried on these.

Every label starts as a **draft**: the output of the rule in `scripts/draft-cases.ts`, with a one-line reason. A draft is a second hand-written rule, not a judgement. **Any figure against drafts is a distance from that script and nothing more.** The drafts of the held-out set are placeholders the owner never sees.

To label:

1. `node tools/decide-bench/scripts/review-sheet.ts DIR` writes `labels-blind-held-out.csv` (the 65 held-out cases in words, no draft, no reason, an empty last column) and `labels-drafts-tuning-set.csv` (the 135 tuning cases with the script's guess and reason).
2. In the last column: `sentence` or `media`; `offer` or `no offer`; for an order case the letters of the items wanted beside the lead, first to last, joined by `>`. On the drafts sheet `ok` confirms a draft. On a held-out case `ok` is refused: those are labelled blind.
3. `node tools/decide-bench/scripts/apply-corrections.ts SHEET.csv`, then `pnpm exec prettier --write tools/decide-bench/cases`.
4. A week later the owner fills the blind sheet again without the first; his self-agreement is reported (07 §3).

## Baselines

Only the order has a rule today (contract 04 §4). The other two questions have none, and the benchmark does not pretend otherwise:

| Row | What it is |
|---|---|
| `rules`, order | The pilot's ordering rules, in process. The baseline for the order. |
| "no rule exists today; constant baseline", weight and follow-up | A constant (`always sentence`, `always offer`), shown for scale. It is also what the harness answers when a model falls back. It says nothing about what any product does. |
| `plain hand rule`, weight and follow-up | A proposal for the owner to confirm or replace (`src/adapter.ts`). Weight: a media card when there is a preview and the version is the first or changes three elements or more. Follow-up: offer when the version is the newest, no comment is open and no Build is running. The baseline a model is held against for these two. |

## How a case is played

The same questions in the same format go to every adapter, through the decide port's own shapes and its context check (at most 96 entries, strings of at most 40 characters). The label is never in a question. **Every case is one request**, because the product's deadline (400 ms) is for one round trip: a latency and a cost in the table are those of one decision.

- **Order.** The rules order the candidates; the lead and every hard-rule item keep their places. The request is Home's own (`placeQuestion` in `ask-order.ts`, `contextFor` in `signals.ts`): a `choice` per free visible place, each among every movable candidate, offered by position in the rules order (`c0` is the first) and never by id. The events in a candidate's project, which the owner's sheet showed, are not sent, because Home does not know them. The picks are applied with the pilot's `applyRanking` (a pick named twice counts once). Right: the cards beside the lead equal the label. Wrong action: the item labelled first is not among them.
- **Weight.** One `choice` between `sentence` and `media`. No wrong action is defined for it (07 §3).
- **Follow-up.** One `predicate`; the offer is made at a probability of 0.5 or more. The error has two sides and both are reported: wrong action (an offer the label does not want) and withheld (an offer the label wants, not made).

An answer that fails, is outside what was offered, or takes more than 400 ms counts as a fallback, with its reason counted, and the baseline's answer stands.

**The bar** (07 §3), on the held-out cases of one use: wrong action no higher than the baseline's on both sides, accuracy at least five points above the baseline's, and 95th-percentile latency under 400 ms. Because both sides count, neither "always offer" nor "never offer" can clear it (a test checks). Each rate is printed with its 95% interval and its count, and under 30 cases the bar reads "too few cases": the weight and the follow-up have 16 held-out cases each, so their bar cannot be read until more are labelled.

Stated confidence is recorded per question and reported as a mean for right and for wrong cases. It is never used as a threshold.

## Adapters

| Name | What | State |
|---|---|---|
| `rules` | The pilot's rules for the order; constants elsewhere | Run; deterministic |
| `hand-rule` | The plain hand rule for weight and follow-up | Run; deterministic |
| `haiku` | Claude Haiku 5.5, Messages API, JSON-schema output, thinking off, effort low, output limited | Written from the API reference; not yet run against the service |
| `openai`, `openai-unguided` | OpenAI Decisions, `POST /v1/decisions`, `gpt-6-luna` | Written from the public guide and reference, read again on 2026-12-22, whose example shows the choice format, the confidence scale and the usage names it relies on; run on 2026-12-22, all three as assumed. The guide lists $0.10 per million input tokens and no charge for output (copy of 2026-12-20) |

A local open-weight decider is optional in the goal and is not built.
