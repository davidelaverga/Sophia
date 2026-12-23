# Opt-in meeting notes with gemini-transcribe-1

Status: **proposed, not wired.** The bridge has the building blocks (`apps/media-bridge/src/meeting-notes.ts`); no session records, keeps or sends any audio for notes. Turning it on needs Davide's decisions below and a live check with a paid-tier key.

## What it is

A room can choose to keep notes of a call. While notes are on, each consenting member's speech is transcribed with Google's `gemini-transcribe-1` and becomes a speaker-attributed transcript, which feeds one governed session summary (the "who writes the session summary" record from the Live 1 assessment, module 4). Today nothing said in a call is kept: captions are passed on and forgotten (CX-0023). Notes change that, so they stay **opt-in, per call, visible to everyone in the room, and off by default**.

## How it works (built)

- **Who spoke comes from the track, not from Google.** LiveKit already gives the bridge each member's microphone as its own track, under the member's signed identity. Each member's audio is cut into segments and transcribed separately. Google's diarization is not used, so there is no 8-speaker or 15-minute limit, and a wrong guess can never put words in the wrong member's mouth.
- **Segments.** A member's segment starts at their first audible sound and ends after a 1.2 s pause or at 60 s (`SegmentCutter`). Silence is never sent. Audio is held in memory only, one segment per member, and dropped at once if that member withdraws consent (`discard`).
- **Request.** One Interactions API call per segment (`POST v1beta/interactions`, model `gemini-transcribe-1`), the segment inline as a 16 kHz mono WAV, verbatim mode, word timestamps, language detected (93 languages; Italian and English mixed is fine). The key goes in a header, never a URL or a log; a failure logs only its status.
- **Merge.** Each segment's words are placed on the bridge's clock (`segment start + first word offset`) and ordered across members (`mergeLines`). Overlapping talk keeps each member's own line.

Cost: about $0.0032 per minute of speech actually sent (silence is not sent). A one-hour four-person call where each person talks a quarter of the time is about $0.19.

## What is not built yet, and needs decisions

1. **Consent.** Proposed: any member can start notes from the dock ("Keep notes"); every member present sees a persistent "Notes on" mark and is asked once; a member who declines (or doesn't answer) is never transcribed, while others are. Anyone can turn notes off for everyone. A member joining later is asked on arrival. A guest in the room pauses notes, as it pauses Sophia.
2. **What is kept, and for how long.** Decided by Davide, 23 Dec 2026: the transcript stays until the notes are confirmed, and seven days at most; after that only the sentences a memory quotes stay. Audio is never stored anywhere. A private sentence is sealed so that only the person it is about can open it, with a key on their own device (or the person who said it, if the other is not in Sophia); nobody else can, Sophia included. Sealing runs between `transcribeSegment` and `mergeLines`, before anything is saved (technical design, section "Sealed transcripts"), so no transcript is stored until that check exists.
3. **Who writes the summary.** Proposed: a governed record written by a background task after the call, shown to the members who were present for review before it joins project memory. Members can remove their own lines before it is confirmed.
4. **Where it lives.** An API record per exchange (`meeting_notes`, members-only read, delete on request), not the room chat and not the bridge's logs.
5. **Key tier.** Google may use free-tier content to improve its products, so notes must run on a paid-tier key only. The bridge should refuse to start notes on a free-tier key.
6. **Live check.** The request shape for inline audio (`input[].data` with `mime_type`) follows Google's REST pattern but was not tried against the API from here (no key in this environment). The first test deploy must confirm it, and the word-offset format (`"0.100s"`).

## Next bounded step

Once the decisions above are made: an API migration for the notes record and consent events, the bridge wiring (consented members' tracks into `SegmentCutter`, a small queue to `transcribeSegment`, results to the API), and the Studio consent prompt and "Notes on" mark. Each is its own reviewable change.
