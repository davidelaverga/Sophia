# Implementation-session handoff

Goal and attempt: LIVE-ADDONS (Google Search grounding, transcription and proactive audio on Sophia's live voice), attempt 1  
Human owner / executor resource: Davide / Claude Code (project thread "Add search, transcription and proactive audio")  
Native session: unknown  
Starting worktree/commit: branch `voice/live-1` (PR 658) at `3b17cc1`  
Ending commit/tree and changed files: branch `voice/live-1-addons`; see the PR's file list and this record

## Outcome

- **Proactive audio.** Live 1 always runs it (Google's 3.8 migration notes: permanently enabled; `proactive_audio: false` errors), so nothing is configured. The risk it brings, a held-back reply leaving the bridge waiting forever (typed messages refused, result notices never announced), was fixed in `c3b3124`, which is already in PR 658: after 8 s of holder quiet with no model output for the turn, the bridge stops waiting and logs `reply.held_back`.
- **Search grounding.** `SOPHIA_LIVE_SEARCH=on` adds `{ googleSearch: {} }` to the Live setup. Off by default and never under a voice qualification grant. A grounded turn's pages and queries become one `sources` packet (contracts `room-chat`), sent at the turn's end to whoever got the answer; Studio shows it as a card in the chat. Nothing of it is logged beyond `sources.sent` with a count.
- **Transcription.** Building blocks only, not wired: `meeting-notes.ts` (per-member segments, the `gemini-transcribe-1` Interactions request, reading word annotations, merging by time). The decisions it needs are in `docs/plans/meeting-notes-transcription.md`.

No Google call was made from this session (no key here): search and transcription are **unverified live**.

## Evidence

- Contracts and media-bridge tests on Node 24.21.0 (`node --test` over both packages): all pass, including the new grounding, sources-packet, setup-frame and room-session cases and the transcription pieces.
- Studio: typecheck clean; `chat-view` and voice unit tests pass; `e2e/grounding-sources.spec.ts` passes in Chromium against the fixture room, and its screenshots were checked by eye.
- Prettier and type-aware oxlint clean on every changed package. The full `pnpm check` (dsh integration gate) was not run: nothing outside the bridge, contracts and Studio chat changed.
- Sources read 18 Dec 2026: the Gemini Live 1 model page (search grounding supported, billed per query; URL context and file search not supported), the Live API reference (`groundingMetadata` in server content, `ProactivityConfig.proactiveAudio`), Google's transcription guide (Interactions API, verbatim mode, word timestamps, `word_info` annotations) and third-party guides for `gemini-transcribe-1` (8 h per request, 15 min with diarization, $1.25/M audio tokens).

## Known limits

- **Google's display terms for grounding.** Google asks apps that show grounded answers to show its search suggestions. The card shows each query as a link to Google's own results page, but not Google's rendered `searchEntryPoint` chip. Check the current terms before turning search on in production.
- **What the model searches for.** The query is written by the model, so it may carry words from the conversation to Google Search. The guide says nothing about search yet; a guide version that tells Sophia when to search (current public facts) and never to search project content is a follow-up.
- **Late replies.** A reply that starts after the 8 s release can overlap a typed message or notice admitted in between (noted in PR 658's script).

## Owner qualification additions (with `SOPHIA_LIVE_SEARCH=on` on the test deploy)

9. **A current fact.** Ask "what's the weather in Milan tomorrow?". Pass: Sophia answers from the web, `sources.sent` appears in the log, and a sources card with working links shows in the chat for everyone present.
10. **Project facts stay with tools.** Ask "what's the state of this project?". Pass: she answers from `project_status`, and no sources card appears.

## Next bounded action

Davide decides on the notes questions in the plan, and on turning search on for the test deploy. Then: notes wiring (API record and consent, bridge queue, Studio prompt), and a guide version that covers search.
