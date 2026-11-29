# Handoff: the room's chat in one order, attempt 1

Goal and attempt: CHAT-ONE-TIMELINE (`docs/plans/chat-one-timeline.md`; Luis 2026-11-29, «Yes, fix both»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/chat-one-timeline` from `origin/main`
`616f02d81`.
Changed files:
- `chat-days.ts` and its test;
- `chat-view.ts` and its test;
- `Conversation.tsx`;
- `useProjectRoom.ts` (`arrivedAt`);
- `theme.css`;
- `chat-times.spec.ts`, `voice-chat.spec.ts`;
- the note and this record.

Studio only.

## Outcome

The room's chat is one list in time: the call's lines with Sophia stand among the room's messages where they were
said, instead of always under them. A turn is placed by its send time, a card or caption by its arrival's clock.

## Evidence

- Fixture, dark and light at 1280 × 800 and dark at 390 × 844: yesterday's messages, then «Today» and the turn, then
  the room's message sent after it. Gaps are 6 · 18 · 18 px, with no overflow.
- Unit tests pass: `chat-days` 9/9 and `chat-view` 18/18. Each new rule was seen failing under its mutant.
- Format, types and lint are clean.

## Remaining obligations

- CI is the record for the specs (the Playwright guard refuses while Opera is open). The room's list loses its second
  name, «Conversation with Sophia». Personal's list keeps that name.
