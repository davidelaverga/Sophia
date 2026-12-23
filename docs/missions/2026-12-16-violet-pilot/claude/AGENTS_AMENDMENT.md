# Amendment for `AGENTS.md`

Add this bullet to the "This repository" list in the repository's `AGENTS.md`, after the "December Design to Build assignments" bullet. It is installed by VP-00 in its own reviewed commit, for Davide to accept or drop when he reviews the pull request.

```markdown
- **Violet pilot assignments.** Use the [mission pack](docs/missions/2026-12-16-violet-pilot/00_START_HERE.md) and
  its [ledger](docs/progress/VIOLET-PILOT-2026-12.md). For this mission only, one Claude Code session on Fable 5.2
  coordinates and calls the `vp-scout` (Haiku 5.5), `vp-builder`, `vp-tester` and `vp-reviewer` (Sonnet 5.5)
  subagents in `.claude/agents/`. The pilot is a presentation layer under `apps/studio/src/next/` behind
  `VITE_SOPHIA_NEXT`; it changes no API, schema, worker, runtime or deployment, and edits existing files only as
  its architecture note lists. The Design to Build roster and its in-flight ownership are unchanged. Significant
  UI candidates still await Davide's candidate-specific approval. By Davide's decision of 16 December 2026, he
  reviews and merges this pilot's pull requests himself; no agent merges. Installation grants no new account,
  spending, merge or deployment authority.
```
