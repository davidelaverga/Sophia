# Implementation-session handoff

Goal and attempt: LIVE-1 (switch Sophia's live voice from `gemini-3.8-live` to Gemini Live 1), attempt 1  
Human owner / executor resource: Davide / Claude Code (project thread "Switch live voice to Live 1")  
Native session: unknown  
Starting worktree/commit: `main` at `6efb519` (merge of PR 654)  
Ending commit/tree and changed files: branch `voice/live-1`; `apps/media-bridge/src/server.ts`, `live-session.ts`, `live-session.test.ts`, `qualification-recorder.test.ts`, `.env.example`, `config/models.json`, `deploy/S1-05A-release.md`, `docs/SOURCE_MAP.md`, this record

## Outcome

The bridge's default live model is now `gemini-live-1`. Nothing else in the provider setup changed: audio responses, input and output transcription, context-window compression (25,000 / 8,000), session resumption, NON_BLOCKING tools, the exact guide instruction and declarations. No Live 1 call was made from this session (no Google key here), so the model is **unverified live**.

Merging this does not change production by itself: the hosted bridge sets `SOPHIA_LIVE_MODEL=gemini-3.8-live` explicitly (S1-05A CC-0008/CC-0010). The switch is that env value, and rolling back is setting it back.

## Evidence

- `node --test "apps/media-bridge/src/**/!(*.db|*.live).test.ts"` on Node 24.21.0: 529 pass, 0 fail. The setup-frame test (T19, T21) now asserts the model `gemini-live-1` and still the unchanged media configuration, NON_BLOCKING declarations and the two declaration digests.
- `apps/media-bridge` typecheck clean; Prettier and type-aware oxlint clean on the changed files. The full `pnpm check` (dsh integration gate) was not run: nothing outside the bridge's model string changed.
- `gemini-live-1` fits A45's receipt `model` pattern `^[a-z0-9][a-z0-9._-]{0,63}$`, so qualification receipts are not refused.
- Public sources read 18 Dec 2026: Google's launch post and model card (`gemini-live-1`, GA, 70+ languages, narration during multi-step tool calls, implicit caching at 95% off); a developer brief stating Live 1 is served on both the Live Interactions API and the classic BidiGenerateContent WebSocket, that proactive audio is always on (setting it false errors) and that history seeding was removed on BidiGenerateContent. The bridge never seeds history and never sets proactivity, so neither affects it. None of these sources says whether compression, resumption or NON_BLOCKING scheduling behave as on 3.8: the qualification session below checks them.
- A third-party report (hermes-whatsapp-voice issue 43, 17 Dec 2026) says that on BidiGenerateContent Live 1 can ignore caller audio after a **text** turn (`realtimeInput.text` or `clientContent`), while 3.8 Live does not. The bridge sends exactly such text for typed chat in the room (`room-session.ts`, typed turn) and for spoken background results (`sayNotice`). This is the main risk to check.

## Review findings applied (attempt 1, second push)

From the independent check on PR 658: the voice can now be pinned (`SOPHIA_LIVE_VOICE`, unset keeps today's setup byte for byte), the script has a voice step and a two-direct-questions step, and `qualification-reserve.ts` notes that Live 1's video costs about 7x 3.8 Live's per minute (the reserve's 258 tokens per frame already match) and that thinking tokens are not counted (none at the default `minimal` level). So "no extra cost" holds for voice; screen sharing costs about $0.90 more per hour.

## Decisions and changes

Davide, 18 Dec 2026: replace the live model with Live 1 now, at no extra per-minute cost; Duplex only later, in an explicit opt-in cooperation mode. Moving the bridge to the Live Interactions API is a later, separate change. The historical packs under `docs/pack/` and `docs/execution/` keep naming 3.8 Live as history.

## Remaining obligations

- A test deploy of the bridge with `SOPHIA_LIVE_MODEL=gemini-live-1`, then Davide's qualification session. A production env change needs Davide's go-ahead.

## Owner qualification session (Live 1)

One session on the test deploy, about 15 minutes, in a project with some state and one background task possible. Watch the bridge log.

0. **She sounds like Sophia.** Neither model's default voice is documented, and Google may change it. First, on 3.8 Live, note her voice; then switch and listen. Pass: the voice is the same. If not, set `SOPHIA_LIVE_VOICE` to the prebuilt voice closest to the Sophia people know (you choose it by ear), and use that value on both models from then on.
1. **Guide loads.** Logs show `guide.loaded` with the expected identities, then `bridge.start` naming `gemini-live-1` and the voice, then `provider.setup` with no setup error. Pass: no close right after setup.
2. **First voice turn.** Ask "what's the state of this project?". Pass: an audio reply that comes from a `project_status` call answered `ok`, and both captions (yours and Sophia's) appear.
3. **Narration while a tool runs.** Ask for something that starts background work (a short research). Pass: Sophia says it started, keeps talking naturally, does not invent a result, and the tool result arrives later.
4. **Voice after text (the known risk).** Type a message in the room chat, let Sophia answer, then speak. Pass: your spoken turn is transcribed and answered. Repeat once after Sophia announces a finished background result.
5. **Italian.** Switch to Italian mid-session. Pass: Sophia follows in Italian with tools still working.
6. **Two direct questions.** Live 1 always runs proactive audio, so it may decide not to answer. As floor holder, ask Sophia two direct questions in a row, then type one in the room chat. Pass: she answers all three. If not, the guide needs a line that she always answers the floor holder. Also say something not meant for her (to someone else in the room): if she holds it back, the log shows `reply.held_back` about 8 s later, and a typed message right after is accepted, not refused with "Wait for the current reply".
7. **Barge-in.** Interrupt Sophia mid-sentence. Pass: she stops promptly and answers the interruption, with no stale tail of the old reply.
8. **Long session.** Keep the session going past about 10 minutes, or drop and rejoin. Pass: `provider.setup` on the reconnect carries a resumption handle and Sophia keeps the thread of conversation.

If step 4 fails, keep 3.8 Live in production and record the failure here; a Live Interactions migration or a workaround (no realtime text for notices) is the next change.

## Next bounded action

Deploy `voice/live-1`'s bridge (or only the env value) to a test bridge, run the session above with Davide, record results here, then ask Davide before changing production's `SOPHIA_LIVE_MODEL`.
