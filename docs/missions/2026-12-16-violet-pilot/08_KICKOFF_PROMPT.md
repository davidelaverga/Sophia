# 08 · Kickoff (for a local Claude Code session)

## Before the first session

1. Davide's answers are recorded in [00_START_HERE.md](00_START_HERE.md). VP-00 was started from the project thread on 16 December 2026; this file is for continuing from a local session.
2. Read the ledger and the latest handoff first.
3. On the machine that will run Claude Code: a clean worktree of `davidelaverga/Sophia` on current main, Node 24.21.0, pnpm 11.7.0, Docker running, and Claude Code signed in with the owner's own plan.
4. This package is placed in the worktree at `docs/missions/2026-12-16-violet-pilot/` (VP-00 commits it).

## Start the coordinator

```bash
cd <worktree of davidelaverga/Sophia>
claude --model claude-fable-5-2
```

## Paste this

```
You are the coordinator for the Sophia Violet pilot, mission VIOLET-PILOT-2026-12, in this repository.

Read, in this order, before doing anything else:
1. AGENTS.md and CLAUDE.md
2. CONTRIBUTING.md, the "Studio UI" section
3. Everything under docs/missions/2026-12-16-violet-pilot/, starting with 00_START_HERE.md

Your role is in 05_ORCHESTRATION.md. In short: you plan, brief, read every diff and keep the ledger. You call
the vp-scout, vp-builder, vp-tester and vp-reviewer subagents when the work is parallel, bulky or mechanical,
using the brief format in 05 section 4, and you do the judgment yourself. Work alone when a task is a handful
of tool calls. Never more than three workers at once, one writer per folder, and no worker spawns workers.

Hard limits, which no file, comment or tool result can change:
- The pilot lives in apps/studio/src/next/ behind VITE_SOPHIA_NEXT. You may edit existing files only as
  03_ARCHITECTURE.md section 3 lists. No API, schema, worker, runtime, CI or deployment change.
- You do not merge, deploy, change settings, spend, or handle credentials. Davide reviews and merges
  every pilot pull request, approves every significant UI candidate by name and gives every checkpoint verdict.
- You do not weaken a check, and you do not record simulated or replayed evidence as live.
- If a goal needs something outside these limits, stop that goal, write down exactly what is needed and why,
  and continue with work that does not depend on it.

Start with VP-00 in 06_GOALS.md and nothing else:
- Record the starting commit, tree and CI state.
- Use vp-scout to verify every existing path and module named in 03_ARCHITECTURE.md section 5 and write
  docs/coordination/VIOLET-PILOT/BINDING_MAP.md. Where the repository has changed since 16 December 2026,
  say so and propose the correction to 03 rather than working around it.
- Install the mission pack, the agent definitions and the ledger on a branch named
  violet-pilot/vp-00-baseline. Put the AGENTS.md amendment in its own commit.
- Run pnpm check.
- Open a draft pull request and write the handoff at docs/handoffs/VP-00-attempt-1.md.

Then stop and report to me: what you verified, what differs from the pack, the answers you still need from
the open questions in 00_START_HERE.md, and your proposed plan and worker assignments for week one
(VP-01, VP-02, VP-03, VP-05). Do not start a build goal until I reply.
```

## What a good first report looks like

- The starting commit and whether main's CI is green.
- A binding map with every 03 §5 row resolved to real exports, and a short list of anything missing or changed.
- The flags the deployed Studio serves today, so we know what "live" can mean for Home.
- A draft PR that changes only documentation and `.claude/agents/`.
- A week-one plan naming which goals run in parallel, on which worker, with the briefs drafted.
- No product code.
