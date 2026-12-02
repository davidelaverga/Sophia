# Handoff: the chat timeline's follow-ups, attempt 1

Goal and attempt: CHAT-TIMELINE-FOLLOW-UPS (`docs/plans/chat-one-timeline.md`, «Follow-ups»; Luis 2026-11-29, «Yes, fix
them»: Codex's two P2s on #585), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `ui/chat-timeline-follow-ups` from
`origin/main` `cecab0670`.
Changed files:
- `chat-days.ts` and its test (`slotDays`; `turnSlots` without Today);
- `Conversation.tsx` (`callLines`, one key scope);
- `chat-times.spec.ts`;
- the note and this record.

Studio only.

## Outcome

- A call line stays the same element when a room message lands after it.
- The day lines come from each line's own time, so a page left open past midnight labels yesterday's call lines as
  yesterday's.

## Evidence

- Fixture, dark at 1280 × 800: the marked turn element is the same after a room message (`sameNode: true`); before
  this change it was drawn anew.
- Days read «Yesterday, Today», with gaps of 6 · 18 · 18 px. No CSS changed.
- `chat-days.test.ts` passes 11/11:
  - the midnight case from Codex's comment;
  - the first-line rule;
  - Today after another day.
  - The first-line rule and the own-time rule were seen failing under their mutants.
- Format, types and lint are clean.

## Remaining obligations

- CI is the record for `chat-times.spec.ts`'s new identity check (the Playwright guard refuses while Opera is open).
