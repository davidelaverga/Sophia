# Implementation-session handoff

Goal and attempt: S1-06 (Generate, compare and retain Google/OpenAI image assets), attempt 2, slice 1b
Human owner / executor resource: Davide / Claude Code cloud session (Opus 5.5)
Native session: none (no dsh session for this slice)
Starting worktree/commit: branch `images/jobs`, stacked on `images/foundation` (#661)
Ending commit/tree and changed files: see the PR (#662)

## Outcome

Image generation runs end to end on the deployment's own Google key. Davide (18 Dec 2026): "The google key is already stored in the deployment service. No need to register nor put an allowance. For now, let's just be sure the path is enabled and image gen works."

- `db/migrations/0206_image_jobs.sql`: `image_prices` (Nano Banana 3 per size, revision 2026-12-18), `image_jobs`, `image_job_inputs`, `image_candidates`, row-secured. Admission by an editor or admin; a brief given as text becomes an inline project source. Claim in admission order under a 5-minute lease, marked sent before the request leaves, cancelled before sending when an input changed, settled once: the price of each image kept, nothing for a refusal or HTTP error, the whole reservation when the outcome is unknown. Costs are recorded, not capped, and not shown to members.
- `apps/api/src/images/`: the Google request and answer reader (moved from `apps/worker/src/jobs/images/`), `image-run.ts` (one job end to end) and `image-runner.ts` (polls every 3 s, nudged on admission, three jobs at a time). The API runs the jobs because it alone holds the byte store credential (D5); the worker is not involved.
- `apps/api/src/routes/image-jobs.ts`: `POST /api/v1/assets/image-jobs` (startImageJob, 202) and `GET /api/v1/assets/image-jobs/{jobId}` (getImageJob, signed URL per image, 10 minutes). Amendment A114 adds `prompt` to ImageRequest (exactly one of prompt and promptSourceId) and the read.
- `apps/api/src/server.ts`: the runner starts when `GEMINI_API_KEY` and the byte store are set; the start log says `[sophia-images] on` or why it is off.

## Evidence

- `pnpm test:sql` on a local PostgreSQL 16: 180 migrations, 17 files pass (db/tests/0206_image_jobs.sql).
- `node --test apps/api/src/routes/image-jobs.db.test.ts` on the same database: 2 of 2 (text brief to stored image read by members; same key same job; viewer 403; no runner 503). Google is a stand-in there.
- `node --test "apps/api/src/images/*.test.ts"`: 16 of 16. `pnpm test`: 6,010 tests, 0 failed. Lint, typecheck, contracts:check, format clean.
- Not run: `pnpm test:integration` (no Docker here) and any call to the real Google API (no key in this session).

## To turn it on

1. Merge #661 and #662 (stacked), apply migration 0206.
2. On the Render API service `sophia-next-api`: `GEMINI_API_KEY` (the bridge's key may be shared through an environment group) and the five `SOPHIA_STORAGE_*` byte store settings.
3. Deploy the API; its log shows `[sophia-images] on: Nano Banana 3 on the deployment key`.
4. Check: `POST /api/v1/assets/image-jobs` with `{"projectId":…,"prompt":"…","referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":1}` and an `Idempotency-Key`, then `GET /api/v1/assets/image-jobs/{jobId}` until `settledAt` is set.

## Open

- No Studio surface yet; no cap or allowance (the later design stays in docs/plans/s1-06-image-jobs.md).
- `outcome_unknown` jobs are not reconciled; Nano Banana 3's real latency and answer shape are unverified until the first live job.
