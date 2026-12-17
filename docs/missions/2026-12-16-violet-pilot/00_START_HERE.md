# Sophia Violet Pilot · spec package

Mission ID: `VIOLET-PILOT-2026-12` · goal prefix `VP-` · written 16 December 2026 · status: **proposed, nothing built**

This package specifies one experiment: an alternative Home and Studio interface for Sophia, built inside the existing Studio app, with generative UI surfaces and a swappable decision model, proven on the Finch journey and then either promoted surface by surface or removed. It is written to be run in Claude Code with Fable 5.2 as the coordinator, calling cheaper and faster worker models when the work calls for it.

It is a plan to review. It grants no authority to merge, deploy, spend, add accounts or touch production data. Those stay with Davide.

## Read in this order

| File | What it settles |
|---|---|
| [01_CHARTER.md](01_CHARTER.md) | The hypothesis, scope, success and stop rules, timeline, what gets deleted |
| [02_DESIGN_DIRECTION.md](02_DESIGN_DIRECTION.md) | What we take from Truffle, what we change for Sophia, tokens, each surface |
| [03_ARCHITECTURE.md](03_ARCHITECTURE.md) | Where the code lives, the flag, what is reused, dependencies, trust boundary |
| [04_SURFACE_CONTRACT.md](04_SURFACE_CONTRACT.md) | The component catalog, named actions, candidate preparation, the decide port |
| [05_ORCHESTRATION.md](05_ORCHESTRATION.md) | Fable as coordinator, the worker roster, delegation and review rules |
| [06_GOALS.md](06_GOALS.md) | The twelve goals, each with scope, owner, checks and evidence level |
| [07_ACCEPTANCE.md](07_ACCEPTANCE.md) | Invariants, the task protocol, the decision benchmark, the evidence ledger |
| [08_KICKOFF_PROMPT.md](08_KICKOFF_PROMPT.md) | The prompt to paste into Claude Code to start VP-00 |
| [claude/agents/](claude/agents/) | Ready worker definitions for `.claude/agents/` |
| [claude/AGENTS_AMENDMENT.md](claude/AGENTS_AMENDMENT.md) | The paragraph to add to the repository's `AGENTS.md` |
| [tokens/sophia-violet.tokens.json](tokens/sophia-violet.tokens.json) | The pilot's design tokens, W3C DTCG format |

## What this is built from

- **The conversation "Sophia product vision and architecture"** (15 and 16 December): the critique of the vision brief, the one-Sophia split, memory governance, the persistence model, and the donor reviews of OpenBot, Open Design, Penpot, Astryx, Storybook and json-render. The trial shape in its last answer is the base of the charter here.
- **The Product Vision continuation brief** (9 to 14 December) and the **V8.1 prototype**, as mood and interaction reference only.
- **The ten Truffle screenshots** Davide shared, and truffle.net as fetched on 16 December.
- **Repositories read on 16 December:**

| Repository | Commit read | Used for |
|---|---|---|
| `davidelaverga/Sophia` | `03708a6` (main, the #650 merge) | Everything in 03 and 06: real paths, flags, rules, conventions |
| `vercel-labs/json-render` | `ae6a3a6`, core and react at 0.24.0 | Catalog, registry, renderer, evaluator contract |
| `meta/astryx` | `e37433f`, `@astryxdesign/core` 0.7.27 | Component base candidate, theme recipe, motion and agent-state docs |
| `storybookjs/storybook` | npm 11.0.7 (repo read in the conversation at `046e175`) | Workshop, components manifest, MCP server |
| `deepseek-ai/dsh-superagent-prototype` | `8c32a9d` | Reachable. Background for the work model; not part of this pilot |
| `deepseek-ai/deepseek-harness` | `d87fa15` | Reachable. Sophia's runtime; the pilot does not touch it |
| `nexu-io/open-design`, `penpot/penpot`, `CopilotKit/OpenBot` | as read in the conversation | Patterns only: element anchoring, tokens format, discipline rules |

Every repository named was reachable. Nothing was pushed anywhere.

## Evidence labels used throughout

The repository already keeps these apart, and so does this package.

- **Decided**: Davide said it in the conversation or the brief.
- **Recommended**: proposed in the conversation and not contradicted. Treated as the working assumption.
- **Open**: needs Davide's word before the goal that depends on it starts.
- For results: **simulated** (fixture or scripted), **replayed** (recorded real output), **live** (real API, real account).

## Decisions this package assumes

These come from the conversation. Change any of them and the listed files change with it.

| # | Assumption | Status | Affects |
|---|---|---|---|
| D1 | The pilot is a second interface inside `apps/studio`, merged to main in small pieces behind a flag, not a long-lived branch. Work still happens on short feature branches. | Decided 16 Dec | 03, 05, 06 |
| D2 | Scope is one journey, the Finch slice: Home, Room entry, Studio loop, approval, Build report. Personal, Explore, Resources, Connections and voice are out. | Recommended | 01, 06 |
| D3 | Rules decide what is allowed and what is true. A decision model only ranks among candidates the app prepared. | Decided | 04 |
| D4 | Jev is optional. Sophia owns a small decide port; rules are the baseline; a model stays only if it beats rules on labelled cases. | Decided in direction, vendor open | 04, 07 |
| D5 | The component base (Astryx or `@sophia/ui`) is chosen by a spike in week one. | Recommended | 02, 06 |
| D6 | The look is Truffle's interaction logic on Sophia's own brand: light violet atmosphere, the Umbral mark, the light engine. | Decided | 02 |
| D7 | The pilot stays off the backend. It binds to existing API clients; anything missing is simulated and labelled, and written down as a backend request. | Recommended | 03, 06 |
| D8 | If a surface wins it becomes the default and the old one is deleted. If it loses, the new one is deleted. Both never stay. | Recommended | 01 |
| D9 | Fable 5.2 coordinates and delegates to Sonnet 5.5 and Haiku 5.5 workers. Davide reviews and merges pilot PRs and keeps every significant UI decision. | Decided 16 Dec | 05 |

## Davide's answers, 16 December 2026

The five questions this package first left open were answered by Davide the same evening. They are decisions now.

| # | Question | Answer |
|---|---|---|
| 1 | In-tree behind a flag, or a long-lived branch? | **In `apps/studio`, behind the flag.** D1 is decided |
| 2 | Is Luis the integrator for pilot PRs? | **No.** For this pilot Davide reviews and merges pilot PRs himself, working with the coordinator. The Design-to-Build roster and Luis's integration role there are unchanged |
| 3 | Light violet as the pilot's default, dark room still available? | **Confirmed** |
| 4 | Decision model for the benchmark? | **OpenAI Decisions.** The API key source and the spend ceiling are still to be given before any paid call (VP-10) |
| 5 | Who sits the task sessions? | **Davide.** The bar of five people in 01 therefore needs his word at VP-11: either more people are invited then, or the bar is restated for one tester and recorded as weaker evidence |

Davide also asked that the work start and that he be contacted only when something needs his attention or there are results to show. The coordinator therefore runs in the project thread where this package was written, not in a local terminal, and 08 is kept for anyone who later continues from a local Claude Code session.
