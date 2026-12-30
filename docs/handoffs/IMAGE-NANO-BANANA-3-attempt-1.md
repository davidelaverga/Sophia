# Implementation-session handoff

Goal and attempt: owner request, default image model to Nano Banana 3, attempt 1 (outside the Violet pilot and the Live 1 work)
Human owner / executor resource: Davide / Claude Code cloud session
Native session: unknown (cloud thread, no dsh session)
Starting worktree/commit: `6efb519` (main), branch `images/nano-banana-3`
Ending commit/tree and changed files: see the PR; `config/models.json`, `apps/studio/fixtures/explore-data.ts`, this file

## Outcome

The model catalog's default image route `image-google` now names `gemini-nano-banana-3` instead of `gemini-3.1-flash-image`. The route id, role (`image_default`), endpoint family (`interactions`, D15 `store:false`), credential and the comparators (`image-google-pro`, `image-openai`, `image-openai-flare`) are unchanged, so the `ImageRequest.modelRoute` contract and the generated types do not change. The Explore fixture's labelled Google candidate shows the new model name.

Nothing generates images yet: the image adapters (`packages/creative/`, S1-06) are unbuilt and `config/models.json` is a catalog the adapters will read (DESTINATION_MAP: partial). This change therefore has no runtime or production effect today; it sets the model S1-06 will call.

Unverified: no live call to `gemini-nano-banana-3` was made (no Google key in this session), and no quality comparison against `gemini-3.1-flash-image` has been run.

## Evidence

- Model id `gemini-nano-banana-3`: Google Cloud blog "Dev's guide to Nano Banana 3" (code sets `MODEL_ID = "gemini-nano-banana-3"`; Interactions API in the examples, `generateContent` integrations "continue to work"). Third-party price tracking cites the Gemini API release note of 8 Dec 2026: paid tier only, no free tier.
- Price (computed from token rates $30 / 1M image output tokens, not a Google per-image figure): about $0.034 per 1K image, $0.050 per 2K, $0.113 per 4K; batch halves it. `gemini-3.1-flash-image` today: $0.067 per 1K, $0.101 per 2K, $0.151 per 4K (ai.google.dev pricing).
- `gemini-3.1-flash-image` is marked deprecated in the Gemini API changelog (no shutdown date), which is another reason to move the default.
- New request options worth using when S1-06 builds the adapter: `image_config.image_size` 1K/2K/4K/8K, `aspect_ratio`, `background` (transparent), `thinking_level`. Outputs carry SynthID and C2PA credentials.
- Commands: `pnpm check` (result in the PR).

## Decisions and changes

Davide asked on 18 Dec 2026 to replace Google's default image model with Nano Banana 3. The pack history (`docs/pack/`, `docs/execution/2026-10-01-unified/`) is left byte-identical and still names the old model; this catalog and record are the current statement.

## Remaining obligations

- Quality comparison before any user-facing image job relies on it: the same 10 to 12 briefs (UI mock, deck visual, dense text, photo-real, edit with a reference) through `gemini-nano-banana-3` and `gemini-3.1-flash-image` at 1K, judged blind by Davide, recording cost per image from usage evidence (`exact_cost_claim_requires_usage_evidence`).
- The old model is not kept as a selectable route; adding one would change the `modelRoute` contract and needs Davide's choice.
- Billing: Nano Banana 3 has no free tier, so the Google key must be on a paid project.

## Next bounded action

S1-06 builds the Google image adapter against `image-google` and runs the comparison above as its first live episode.
