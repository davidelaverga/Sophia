# S1-05A release and production debugging

This covers the five processes that make Sophia's room voice and her briefs work, what each one needs, and how to follow a single conversation or brief through them when something fails. Values never go in this file, an issue or a transcript. Settings are named here; their values live in each platform's secret store.

## The five processes

| Process | Where | Start | Settings (names only) | How to tell it is up |
|---|---|---|---|---|
| API | Render web service `sophia-next-api` | `node apps/api/src/server.ts` | See the note below this table | `GET /health` means the process is alive. `GET /ready` means the database role is safe and the functions from migrations 0009–0014 exist, and from SMC-M01 on, 0018's too |
| Studio | Vercel `sophia-studio` | `pnpm --filter @sophia/studio build:release` (a clean checkout at the deploy commit: it names that commit and checks the built page) | `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | The room page loads and the snapshot request returns 200 |
| Worker | Render background worker `sophia-next-worker` | `node apps/worker/src/server.ts` | `SOPHIA_WORKER_DATABASE_URL`, a login granted `sophia_worker`; `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Logs `[sophia-worker] runtime dispatch started` |
| Media bridge | Render background worker `sophia-next-bridge`, **one instance** | `node apps/media-bridge/src/server.ts` | `SOPHIA_SERVICE_URL`, `SOPHIA_MEDIA_BRIDGE_TOKEN`, `GEMINI_API_KEY`, `SOPHIA_LIVE_MODEL` (`gemini-live-1`; `gemini-3.8-live` until 18 Dec 2026 and the rollback value), optional `SOPHIA_LIVE_VOICE` (Sophia's prebuilt voice, pinned across models; unset is the model's default), `NODE_ENV=production`, optional `SOPHIA_BRIDGE_INSTANCE`, optional `SOPHIA_LIVE_CAPTIONS` (`off` stops live captions, CX-0023; unset is on; a value it does not understand is read as off and logged as `bridge.setting_not_understood`), optional `SOPHIA_LIVE_SEARCH` (`on` grounds answers with Google Search and sends members a sources card; unset or off names no search tool; never under a voice qualification grant; a value it does not understand is read as off and logged) | Logs a banner, then `session.start` per exchange. The room shows Sophia's voice state. From SMC-M01 on: `guide.loaded` at start with the guide's ids and SHA-256s, `bridge.start` with the effective model (and, from SMC-M03, `liveCaptions`), and `provider.setup` per connection |
| Runtime host | Render background worker `sophia-next-runtime` with a 1 GB disk at `/var/data` | `pnpm build && pnpm artifacts` (Node exactly 24.21.0), then `PATH="$PWD/.render-tools/node_modules/.bin:$PATH" node scripts/runtime-host.mjs --root /var/data/sophia/<projectId>` | `SOPHIA_SERVICE_URL`, `SOPHIA_RUNTIME_TOKEN`, `OPENAI_API_KEY` (the model route: `openai/gpt-6-luna`, high) | The Studio's runtime resource reads online. Its JSON events report ready |

**API settings.** Required at start:
- `SOPHIA_API_DATABASE_URL`: a login granted `sophia_api`, over the session pooler with `verify-full`.
- `SUPABASE_JWT_ISSUER`, and `SUPABASE_JWKS_URL` or `SUPABASE_JWT_SECRET`.
- `STUDIO_ORIGINS`: the Studio's origin. **A blank value turns CORS off.**
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. **If `LIVEKIT_URL` is set, a blank key or secret stops the API at startup.**
- `SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256`: without it, `/v1/media/*` answers 401.
- `HOST=0.0.0.0` on Render. The default binds to localhost.

Optional: `INVITE_TOKEN_SECRET`, `STUDIO_URL`, `RESEND_API_KEY` and `INVITE_FROM`, for invitations. `RESEND_API_KEY` without `INVITE_FROM` logs a warning at start and turns invitation emails off; invitations still carry their link and QR code.

**On Render** (as released in OP-0002; see [CC-0012](../docs/coordination/S1-05A/S1-05A-CC-0012.md) and [CC-0013](../docs/coordination/S1-05A/S1-05A-CC-0013.md)):
- **Builds pin pnpm themselves.** Render ignores `packageManager`, and the runtime host checks `pnpm --version` at every start. Each build therefore starts with `npm install --no-save --no-audit --no-fund --prefix .render-tools pnpm@11.7.0 && export PATH="$PWD/.render-tools/node_modules/.bin:$PATH"`, and the runtime host's start command puts the same folder on `PATH`. Every service sets `NODE_VERSION=24.21.0`.
- **The API runs on a free instance.** It sleeps when idle; the first request after a sleep can take longer than 15 s. The bridge and runtime host reach it at its **public** URL (`SOPHIA_SERVICE_URL`, the same value as Studio's `VITE_API_URL`), and their long polls keep it awake.
- **A bridge deploy overlaps briefly.** Render starts the new instance before it stops the old one, so for a short while two bridges serve every exchange that is still open. Expect `session.lost` and `room.connection` lines for those exchanges until the old instance exits (OP-0006 revision 5, CX-0056). Deploy the bridge when nobody is in a call.
- **Database URLs name the CA by its repository-relative path,** `sslrootcert=deploy/supabase/prod-ca-2021.crt`. `pg` resolves it from the working directory, which is the repository root on Render.
- **`SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256` is the capability's hash, never the capability.** Both are 64 lowercase hex, so check the value by equality. Uppercase stops the API at start.
- **Studio has no Git connection on Vercel.** Build at the exact commit with `pnpm --filter @sophia/studio build:release` and the Production `VITE_` values (Codex r4233230048). From a clean checkout only (any changed or untracked file refuses it), it empties `dist`, sets `VITE_SOPHIA_COMMIT` to the checkout's HEAD (a `--commit <sha>` or a `VITE_SOPHIA_COMMIT` already set must be that same commit), builds, and checks that `dist/index.html` names exactly that commit once in `<meta name="sophia-build">`; otherwise it exits 1 and `dist` is not to be uploaded. `-- --check` checks a `dist` already built. Then upload `apps/studio/dist` with `vercel deploy … --prod --meta commit=<sha>`, the same `<sha>`; `vercel.json` travels inside `dist`.

**Before the API runs this candidate**, the hosted database needs migrations 0012–0016. In production all five are applied: 0012–0014 in OP-0002, and 0015 and 0016 in OP-0007 revision 4, before the API moved to `2d59884` (CX-0052). The API at `ce8bb8f` also runs unchanged on both. Apply them with the owner connection: `SOPHIA_MIGRATION_DATABASE_URL=… pnpm db:migrate -- --dry-run`, then again without `--dry-run`. `scripts/register-runtime.ts <projectId> <adminEmail>` registers the runtime and prints its capability once. Migration 0017 (an exchange ends once its room has been empty for five minutes) changes only the database: no process depends on it, and every one runs on it unchanged.

**SMC-M01 (the mission ledger and the voice guide).** The release request is [SMC-M01-CC-0003](../docs/coordination/SMC-M01/SMC-M01-CC-0003.md); what follows is what it depends on.
- **Schema first.** Migration 0018 (`d6e6598c3a4c4e1a9771c3ac8169fad5cca55d33c1f5a6cb119859e9a87aa181`) goes in with the same owner-connection dry run and apply. It was applied in production on 2026-09-29 by SMC-M01 OP-0004, after a rollback rehearsal on PostgreSQL 17.6. A later release checks it rather than applying it. It also creates `sophia_secrets.mission_preview_keys` with a random key of its own, which signs the forget preview; there is nothing to set, and a dry run's key goes with its rollback. A backup taken after 0018 must keep `sophia_secrets` with the rest of the schema; restored without the key row, forgetting is refused until a key is present, and never lets an erase through (CX-0009). The API at `0391bc6` runs unchanged on 0001–0018: its own `test:sql` and `test:db` pass there. The new API's `/ready` answers 503 `schema` until 0018 is applied.
- **Deploy by commit.** The Render services track `claude/affectionate-cannon-496z9m`, not `main`. Use "Deploy a specific commit" with the merged commit; "Deploy latest commit" would deploy the old branch (SMC-M01-CX-0004 §3).
- **API and bridge back to back, nobody in a call.** The new API's assignments carry three more revisions, and an old bridge refuses them. A new bridge refuses to start a Live session until the API's `/v1/media/tool-surface` lists exactly its six operations; it says so in the room's voice state and retries every 30 seconds.
- **The guide ships in the bridge's checkout** (`apps/media-bridge/src/content/mission-guide/`). The bridge checks every file's SHA-256 and length at start and exits if one differs; there is no fallback prompt. `guide.loaded` must show combined `7fe8f7291389574d50f075742b226fbbef5fe6f6bed50299cfa573f7fe7a8f6d` (24410 bytes).
- **Note capture is off for every project** until an admin turns it on in the Studio, and each member's own consent is needed for notes from their turns. Nothing in the release turns it on.
- **Studio after the API.** The old Studio's brief form gets 410 from the new API, with a message saying what to do instead.
- **Rolling back** the API and the bridge (both, together) needs no schema change: 0018 stays, and notes, proposals and decisions stay readable to a later release.

## What each process records

Every line carries ids and codes only: no audio, transcripts, brief text, tokens or emails.

- **Media bridge.** JSON lines of the form `{"at", "event", …}`.
  - `session.start` carries `exchangeId` and `roomId`.
  - Joining the room: `room.joined`, `room.connection` (with LiveKit's reason) and `session.lost`.
  - `holder.absent`: the floor holder was reported absent, with `departed`. `true` means the bridge saw them in the room and then leave, and it pauses at once. `false` means they did not appear within 5 s of the bridge joining, rejoining or the floor passing to them.
  - Google: `provider.ready`, `provider.recover` (with Google's close reason), `session.unavailable` and `provider.usage`.
  - `assignment.changed`: the input, playback and observation epochs.
  - `tool.answered`: the name, the status, and the `workId`/`commandId` it started or a refusal `code`. Also `tool.dropped` and `tool.failed`.
  - `audio.reply_fenced`: why a stop dropped a reply (`responding`, `transcript` or `sound`).
  - `audio.reply`: one line per reply, with no content, all figures in ms:
    - `ended`: `played`, `stopped` (Stop Speaking, a pause or a handoff), `interrupted` (barge-in: Google's, or the holder's words over a reply still playing), `recovered` (the provider connection dropped mid-reply) or `closed`;
    - `turns`: Google's turns in it, more than one when a turn began before the last had played out;
    - `receivedMs` and `arrivalMs`: how much audio Google sent, and over how long;
    - `playedMs`: how much reached the room;
    - `droppedMs`: refused because the three-minute backlog was full;
    - `clearedMs`: queued when the reply was cut;
    - `maxQueuedMs`: the deepest the queue got.

    A reply that played whole has `playedMs` at least `receivedMs`, since its last frame is padded to 20 ms. One with `ended: played` and `playedMs` short of `receivedMs` lost audio.
  - `announce.not_heard` and `announce.record_failed`.
  - `quiesce.ack_failed`, `presence.report_failed` and `holder.event_failed`.
- **API.** Fastify JSON lines: one per request (`reqId`, method, URL, status, time).
  - `request refused` carries the `status` and error `code` of every 4xx.
  - Every 5xx is logged with its cause.
  - Each error body sent to a client carries the same `requestId`, so a browser error can be matched to its line.
- **Worker.** `[sophia-worker]` lines.
  - One per dispatch: `dispatch outbox <id>: enqueued as runtime command <id> (seq n)`, `deferred: waiting for Sophia's runtime to …`, `denied: …` or `outcome_unknown: …`.
  - One per guest removal: `room removal <id> removed | absent | still pending`.
- **Runtime host.** JSON events from the supervisor (`live: true` against the real model), covering start, ready, restarts and command handling.
- **Database and rooms.** `apps/api/scripts/diagnose.ts` is a read-only snapshot of exchanges, presence, quiesce requests, native tasks, runtime commands (with their receipt stages in order), removals and events. It needs the owner connection; with the LiveKit settings it also lists live rooms. Its output is an allowlist:
  - 8-character ids;
  - enumerations and system codes only from each field's own vocabulary;
  - `redacted:<hash>` for any text or unknown code;
  - each LiveKit room as counts (people by standing, unmuted tracks by source) plus Sophia's own state. There is no person's identity, join time or track list, and the room's session id appears only as a digest.

  The full JSON is private evidence. Keep it in the owner's private store, and post only a reviewed summary with a reference to it.
- **LiveKit.** The room's name is the Sophia room id. Sophia's participant identity is `sophia`; members and guests appear by their actor ids.
  - Sophia publishes `sophia.voice`, `sophia.input`, `sophia.output` and `sophia.inputEpoch` as participant attributes, so the trace shows what the bridge observed at each moment.

LiveKit traces show the room. They do not show Google, the tool calls, the work, the database or the API's refusals, which is why the lines above exist.

## Following one conversation or one brief

1. **Start from the room.** In LiveKit, the room name is the `roomId`. In the bridge log, `session.start` with that `roomId` gives the `exchangeId`. Filter every other bridge line by that `exchangeId`.
2. **A brief asked for by voice.** Its `tool.answered` line (`name: start_brief`) gives the `workId`.
   - The Studio's work view and `diagnose.ts` show that task's phase and reason.
   - The worker's `dispatch outbox` line shows it being enqueued, deferred or denied.
   - The runtime host's events show the command's handling.
3. **A refused request.** The API's `request refused` line with the same `reqId` gives the error code.

## Where to look first

| Symptom | Look at |
|---|---|
| The API does not start | The start log: a missing `LIVEKIT_API_KEY`/`SECRET` while `LIVEKIT_URL` is set, `SUPABASE_JWT_ISSUER`, the format of `SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256`, or the role-safety check |
| Studio calls fail in the browser | `STUDIO_ORIGINS` (CORS), `VITE_API_URL` |
| `/ready` is 503 with `schema` | Migrations 0012–0016 are not all applied |
| Sophia never joins the room | Bridge `session.start`/`room.joined`/`session.unavailable`; API 401s on `/v1/media/*` (the bridge token and its hash differ); the LiveKit settings |
| Sophia's voice reads unavailable or recovering | Bridge `provider.recover` reasons: the key, the model name, Google's close reason |
| "Sophia paused: … is not in the room" when nobody left | Bridge `holder.absent` (`departed`) and `room.joined` (`people`), then the holder's join and leave times in the LiveKit trace |
| Sophia skips words or jumps in a longer reply | Bridge `audio.reply` for that reply: `droppedMs` above 0, or `playedMs` below `receivedMs`. Many `interrupted` endings mean barge-in: Google's, or the holder's words over a reply still playing (echo, or someone speaking) |
| Stop Speaking did not silence a reply, or a reply went missing after a stop | Bridge `audio.reply_fenced` and `assignment.changed` (the playback epoch) |
| A brief stays queued | The task's reason in the Studio ("waiting for Sophia's runtime to connect / report ready / reconnect"); worker `deferred` lines; the runtime host's events |
| A brief fails | The task's reason (`the native turn ended: …`); the runtime host's events; the model key |
| A guest cannot join | A 503 means Sophia is being paused: look at `quiesce.ack_failed` and the diagnostic's quiesce requests. "Guest access is not turned on" means Supabase anonymous sign-ins are off |
| A declined guest is still in the call | Worker `room removal` lines; the removal row in the diagnostic |

## Evidence per incident

Report in [#14](https://github.com/davidelaverga/Sophia/issues/14), sanitized, following the evidence contract in [S1-05A-CC-0002](../docs/coordination/S1-05A/S1-05A-CC-0002.md):
- a UTC time window;
- every service's deploy id and commit;
- the diagnostic: a reviewed summary here, and the full JSON in the private store;
- the bridge, API and worker lines in the window;
- the LiveKit trace for the room;
- what the browser showed.

Render keeps logs only for a limited time. Capture them during the window, or have the owner set up a log stream.
