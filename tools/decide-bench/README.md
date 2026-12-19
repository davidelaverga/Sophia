# Decision benchmark

The benchmark of the Violet pilot's goal VP-10 (`docs/missions/2026-12-16-violet-pilot/06_GOALS.md`, method in `07_ACCEPTANCE.md` §3). It answers one question: does any model beat the pilot's rules for Sophia's three decisions, at what cost and latency, and how often would it have done the wrong thing?

It is not part of the product and not a workspace package. It runs on plain Node 24 with no dependency of its own, and it reuses the pilot's rules and decide port from `apps/studio/src/next/decide/` rather than copying them.

## Run it

```sh
# The rules alone. Costs nothing, calls nothing, gives the same bytes every time.
node tools/decide-bench/src/cli.ts

# With the paid adapters. Each needs its key in the environment, a spend ceiling, and a list price.
ANTHROPIC_API_KEY=... OPENAI_API_KEY=... node tools/decide-bench/src/cli.ts \
  --adapters rules,haiku,openai --ceiling-usd 2 \
  --price openai=IN:OUT --price-date 2026-12-20
```

`results.md` and `results.json` are written to `tools/decide-bench/out/` (not tracked), or to `--out DIR`.

Checks, from the repository root:

```sh
node --test "tools/decide-bench/test/*.test.ts"
pnpm exec tsc --noEmit -p tools/decide-bench
pnpm exec oxlint --type-aware tools/decide-bench
```

The repository's own `pnpm test` and `pnpm typecheck` do not reach this folder; `pnpm lint` and `pnpm format:check` do.

## What it will not do

- **Run a paid adapter without an explicit ceiling.** No `--ceiling-usd`, zero, or not a number: it refuses before any call. One ceiling covers the whole run. Before each call it holds back the most that call can cost, so the total never passes the ceiling; when the next call would not fit, that adapter stops and its rows say so. A call whose outcome is unknown is charged its worst case.
- **Run a paid adapter without a confirmed list price.** Haiku 5.5's is built in with its date (`src/prices.ts`). OpenAI's API reference states none, so `--price openai=IN:OUT --price-date` is required.
- **Read a case that could carry message text.** Any string in a case's input longer than the decide port's label limit (40 characters), any key the shape does not name, or a labeller's note longer than one line of 160 characters is refused, and the refusal does not repeat the text.
- **Write or print a key.** Keys are read from the environment at run time, kept in memory, sent only in the request header, withheld from every error, and a file that would contain one is not written.

## The cases

`cases/*.json`, 200 in all: 100 for the order of the four cards beside the lead, 50 for the weight of a version card, 50 for whether to offer the follow-up after an approval. A third are held out (`heldOut`). They hold kinds, minutes, counts and flags only.

Every label starts as a **draft**: a scout's guess from a plain rule, with a one-line reason (`scripts/draft-cases.ts`). Drafts are not the owner's judgement. Until he corrects them, an accuracy figure says how far an adapter is from the drafts.

To correct them:

1. `node tools/decide-bench/scripts/review-sheet.ts DIR` writes `labels-to-correct.csv` (every case in words, the draft, its reason, an empty last column) and `labels-second-pass.csv` (60 cases without the drafts, to label again a week later for the self-agreement figure).
2. In the last column write `ok` to confirm a draft, or the label wanted: `sentence` or `media`; `offer` or `no offer`; for an order case the ids beside the lead, first to last, joined by `>`.
3. `node tools/decide-bench/scripts/apply-corrections.ts SHEET.csv`, then `pnpm exec prettier --write tools/decide-bench/cases`.

## How a case is played

The same questions in the same format go to every adapter, through the decide port's own shapes and its context check (at most 16 entries, strings of at most 40 characters). The label is never in a question.

- **Order.** The rules order the candidates; the lead and every hard-rule item keep their places. For each visible place a model may fill, one `choice` among the candidates still movable, offered in the rules order. The picks are applied with the pilot's `applyRanking`. Right: the four beside the lead equal the label. Wrong action: the item labelled first is not among them.
- **Weight.** One `choice` between `sentence` and `media`. The rules take the first offered, `sentence`. No wrong action is defined for it.
- **Follow-up.** One `predicate`; the offer is made at a probability of 0.5 or more. The rules have no opinion on a predicate, so the baseline is what the Studio does today: it offers. Wrong action: an offer the label says not to make.

An answer that fails, is outside what was offered, or takes more than 400 ms counts as a fallback and the rules' answer stands, as in the product.

## Adapters

| Name | What | State |
|---|---|---|
| `rules` | The pilot's rules, in process | Run; deterministic |
| `haiku` | Claude Haiku 5.5, Messages API, JSON-schema output, thinking off, effort low | Written from the API reference; not yet run against the service |
| `openai` | OpenAI Decisions, `POST /v1/decisions`, `gpt-6-luna` | Written from the public reference as read on 2026-12-19; not yet run. Two request details and the price are to be confirmed on the first call (see `src/adapters/openai-decisions.ts`) |

A local open-weight decider is optional in the goal and is not built.
