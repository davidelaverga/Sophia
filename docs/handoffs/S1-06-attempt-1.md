# Implementation-session handoff

Goal and attempt: S1-06 (Generate, compare and retain Google/OpenAI image assets), attempt 1, slice 1a
Human owner / executor resource: Davide / Claude Code cloud session (Opus 5.5)
Native session: none (no dsh session for this slice)
Starting worktree/commit: `6efb519` (main), branch `images/foundation`
Ending commit/tree and changed files: see the PR; `packages/contracts/amendments/A113-…`, generated contract files, `apps/worker/src/jobs/images/*`, `scripts/image-probe.ts`, `docs/DESTINATION_MAP.md`, this file

## Outcome

Slice 1a of the image foundation Davide approved on 18 Dec 2026 (first stage of "precise editing of any design, coded or generated"):

- **Contract (A113).** `ImageRequest` gains optional `aspectRatio`, `imageSize` (1K, 2K, 4K), `background` (auto, opaque, transparent) and `region` (`baseAssetId` + `maskAssetId`) for editing one exact area. All optional: earlier requests keep their meaning.
- **Google request and answer (`apps/worker/src/jobs/images/`).** Pure request building for Nano Banana 3 on the Interactions API: `store:false`, no `previous_interaction_id`, base image and mask annotated, PNG output. Refuses before sending a request that cannot be right (mask without base, mask of another size, bytes that are not their declared type, empty or long brief). The answer reader keeps only final `model_output` images, checks each image's bytes and size, treats a finished answer without an image as refused, and keeps only numeric usage.
- **Send.** One fetch with a deadline; the key in a header; redirects refused. Says what is known: answered, HTTP error (definite), uncertain (timeout, network, unreadable body: may have been billed), or not sent (stopped first).
- **Probe (`scripts/image-probe.ts`).** Ten work-shaped briefs through `gemini-nano-banana-3` and `gemini-3.1-flash-image` at 1K, plus a half-image region edit of each result; writes PNGs, `results.json` (time, usage, outcome) and a blind A/B page with a separate key.

Not built yet: the image job itself (admission, lease, metering, storage), read-back of jobs and candidates, the API route, Studio. Those are slices 1b and 1c.

Unverified: no live request has been made (no Google key in this session). The wire names come from Google's Nano Banana 3 guide and are `source_bound_live_probe_required` until the probe runs. Which side of the mask Google treats as the area to change is one of the things the probe shows.

## Evidence

- `node --test apps/worker/src/jobs/images/google-image.test.ts`: 9 of 9 pass.
- `pnpm test`: 6,003 tests, 0 failed. `pnpm lint`, `pnpm format:check`, `pnpm contracts:check`, root and worker typecheck: clean.
- Source: Google Cloud blog "Dev's guide to Nano Banana 3" (model id, response_format fields, `background`, `base_image`/`mask` annotations, output in `model_output` steps).

## Decisions and changes

- The adapter lives under `apps/worker/src/jobs/images/` (an S1-06 destination) rather than a new `packages/creative`, because a new workspace package changes the lock and therefore the recorded runtime artifact identity (darwin-arm64 can only be re-recorded on a Mac). It uses `fetch` directly for the same reason: no new dependency.
- The request uses the guide's `response_format` with `type: 'image'`, matching architecture 07 §3; generation settings (`thinking_level`) go in `generation_config`.

## Remaining obligations

- Run the probe with a paid-tier `GOOGLE_API_KEY` (owner-operated); Davide judges `blind.html` before `key.json`.
- Slice 1b: image job tables and lifecycle (admitted, sent, uncertain, refused, candidate), write-once candidate storage in the byte store, read-back, image meter.
- Slice 1c: `POST /api/v1/assets/image-jobs` and job/candidate reads; Studio wiring follows Davide's choice of where the editing tools live.

## Next bounded action

Slice 1b on the same branch family, after this PR's review.
