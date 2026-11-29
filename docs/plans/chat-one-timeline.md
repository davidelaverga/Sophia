# The room's chat in one order

> 2026-11-29 · Luis: «Yes, fix both», after the local walk with every feature on (`sophia-all-on`). Studio only; no
> API change, no new words.

## Seen

- On the local stack, Luis asked Sophia «What should we test first?» at 23:42, then sent the room «Can you review the
  brief before Friday?» at 23:43. The chat drew the 23:43 message above the 23:42 exchange.
- `Conversation.tsx` drew the room's discussion (`Discussion`, «Recent discussion») and then, under it, the call's lines
  with Sophia (`Timeline`, «Conversation with Sophia»: typed turns, results' cards, what was said aloud). That order
  holds while the discussion is older than the call. A message sent during the call broke it.
- The call's lines carry `at`, their place in arrival order and «not a time». Only a typed turn kept its clock time
  (`sentAt`).

## Change

- One list, «Recent discussion». The call's lines stand among the room's messages at the time they came.
  - The rule is `turnSlots` (`chat-days.ts`): before each message, the call's lines said before it; after the last, the
    rest. At the same moment, the message comes first.
  - A typed turn is placed by `sentAt`. A result's card or a caption is placed by its arrival's clock: `Arrivals` now
    stamps each count (`timeOf`), and the room hands it on as `arrivedAt`.
  - Without that clock, the call's lines go after the rest, as before.
- «Today» opens the call's first lines when the message before them is of another day. That message's own day line
  then isn't drawn twice. With no message before them, nothing is above them to tell apart, as before.
- A message right after one of the call's lines starts again (its name and time shown) rather than running on.
- Spacing is kept: a card has 18 px before and after it (`.call-line`), and messages have 6 px between them.
- The message's line is its own component (`Contribution`), so `Discussion` stays within the size limits.

## Measured (fixture: yesterday's two messages, then a turn to Sophia, then a message to the room)

| Theme | Size       | Order                                                             | Gaps        | Overflow |
| ----- | ---------- | ----------------------------------------------------------------- | ----------- | -------- |
| Dark  | 1280 × 800 | Yesterday ×2 · «Today», the turn · the room's message             | 6 · 18 · 18 | none     |
| Light | 1280 × 800 | same                                                              | 6 · 18 · 18 | none     |
| Dark  | 390 × 844  | same (list 358 px)                                                | —           | none     |

Before the change, the turn was drawn first, above yesterday's messages, once ordered by `at` (an arrival count).
On `main`, it was drawn below everything said in the room, however much later that was.

## Checks

- `chat-days.test.ts`: `turnSlots` puts a turn before the message said after it and the rest after the last, puts
  the message first at the same moment, takes none before a time that isn't one, and opens on Today only after another
  day. The tie rule and the Today rule were seen failing under their mutants.
- `chat-view.test.ts`: `arrivals` stamps each count, and reads a place between two as the one after it. `entryAt`
  places a turn by `sentAt` and a card or caption by its arrival.
- `chat-times.spec.ts`:
  - new: a turn to Sophia, then a message to the room, are drawn in that order;
  - the Today line now opens the turns inside the list.
- `voice-chat.spec.ts` reads the one list.
- CI is the record (the Playwright guard refuses while Opera is open).

## Follow-ups (Codex P2s on #585; Luis 2026-11-29, «Yes, fix them»)

- **A call line keeps its place in React as a message lands after it.**
  - Runs of call lines were wrapped (`CallRun`), and the list had two child arrays, the messages' and the trailing
    lines'. Each array is its own key scope, so a line moving from the trailing run to before the new message was
    drawn anew. A focused card lost its focus, and a download's answer reached an unmounted card.
  - Now every item is in one array, keyed by its own line (`callLines`).
  - Fixture: the turn's element was marked, then a room message sent. Before: a new element, without the mark. After:
    the same element (`sameNode: true`).
- **Day lines from each line's own time** (`slotDays`, `chat-days.ts`).
  - The day breaks are read over the merged order, by each message's and each call line's time, instead of assuming
    the first call run is today's.
  - A call line from 23:55 yesterday stays yesterday's, and a message at 00:03 opens «Today».
  - The list's very first line, if it is one of the call's, still says no day (nothing above it to tell apart).
  - `turnSlots` no longer decides «Today».
