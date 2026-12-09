# M1 reader keyboard return handoff

- Goal and attempt — M1-DTB-READER, attempt 6, M1-07 keyboard access
- Human owner and executor — Davide Laverga, Codex GPT‑6.2 Sol high
- Native session — none. This was an isolated Codex source assignment.
- Worktree and starting commit — `design-build/dec08-reader-publish` at `f62decb5abd0da37fe006971f6c40203a8d9fc7a`
- Candidate — the single additive commit containing this handoff

## Outcome

Close and the final Escape return focus to the report's visible Knowledge card after an exact-version reload or direct link. Tab continues to **History and changes** beside that card. A card already hidden by filtering or a report refusal gives way to **Search reports**. If the shelf is scrolled past both controls, its visible Knowledge tab receives focus. The return matches the report ID and the checked version’s project against the current shell’s list. It keeps the scroll position during focus assignment and makes no lookup for the report. An opener that survives an in-place open retains precedence. The first Escape from an enlarged reader still steps down, and a replacement panel or another page keeps its own focus.

## Evidence

The independent joined rehearsal on `f6a647cb4625c357a52e1e675496eca039565182` showed document body focus after dismissing v1 after reload. The committed browser regression reproduced this on the published reader at desktop and 390 CSS pixels. Its missing-card case also reproduced the lost focus. The fixture checks exercise the visible card, keyboard continuation, an enlarged reader, a filtered list, a report refusal, a scrolled shelf and a page change. Dropping project identity from the card match made the same-artifact-ID regression fail because the unrelated card received focus. The existing report suite checks the replacement Chat focus, a surviving Chat opener and an unrelated or rejected history traversal. [Earlier reader handoff](M1-DTB-READER-attempt-1.md)

The local joined checks use the normal Studio, restricted-role API and fresh PostgreSQL 16.13, with synthetic Finch v1 and v2. Desktop (1440 × 900) and narrow (390 × 844) checks exercise live Enter/Escape, a reloaded exact v1 followed by Escape, and an exact v1 direct link followed by the Close button. In each path the exact card took focus and Tab moved to **History and changes**. The browser guard observed zero attempted API writes and zero external requests. The keyboard-visible images and local logs are in this chat’s `reader/` visualization directory.

## Remaining obligations

Carry the additive candidate through independent source and in-app review. Production, physical devices, and a live voice call are outside this local verification. No dispatch, push or release is part of this attempt.
