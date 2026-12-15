# «Write to Sophia» puts the focus on her way in

> 2026-12-13 · Davide on #629: «Write to Sophia» needs a second press before the composer opens. He asked for a focused
> Studio PR with pointer and keyboard checks, at desktop and narrow widths. Luis chose the direction below (option 1
> of 2). Studio only, with no new words.

## Seen (room fixture, `room.html?fresh=1`, main `b8eaa2c51`)

- On a new project's stage, «Write to Sophia» opens the chat. The opening puts the focus on the room's bar (`To the
  room`, «Message the room…»), because opening a panel always focuses the bar (`focusOnOpen`). Whatever is typed next
  goes to the members, not to Sophia.
- Her way in, «Join in text to chat with Sophia», is a separate button above the bar. Pressing it joins in text mode, and
  once her exchange opens the focus goes to «Message Sophia…» (`useTypeNext`). That press is the second one.
- With the chat already open, «Write to Sophia» did nothing: it only opened a panel that was closed.

## Why two presses stay

Writing to Sophia outside the call joins the room in text mode. On 2026-11-28 (`chat-start-says-join.md`) Luis chose to
say so on the button before the press: «Join in text to chat with Sophia», with the line «Others see you in the room.
Your microphone stays off.» A single press from the stage would join without saying it. So the first press brings the
focus to the button that says it, and Enter (or a tap) there is the second press.

## Change

- **`useRoomPanel.write`** (StudioShell): Chat opens, or stays open, and `aim` counts the press.
- **`useAimFocus`** (SidePanel): after each press, the focus goes to her way in (`[data-sophia-way]`), if it can be
  pressed. It runs after the opening's own focus, so it wins on the press that opens the panel. Where there is no way in
  to press (already in her conversation, or the room not ready), the focus stays where opening put it.
- **Opening the panel alone is unchanged:** the corner toggle, a key, an address or a passage still focuses the bar or
  the tab. Chat with Sophia is still never focused by an opening, so a stray Space can't press it
  (`STUDIO-side-panel-attempt-1.md`). Only a press toward her puts the focus there.
- **A held key is not a second press.** Enter presses a button on keydown and repeats while held, so once the focus
  has moved, a held Enter would join. The way in ignores repeated keydowns.

## Checks, written first (`e2e/first-step.spec.ts`)

- Pointer: «Write to Sophia» → the way in is focused and the room's bar is not; Enter → «Message Sophia…» focused,
  empty, and nothing added to the discussion.
- Keyboard: Enter on «Write to Sophia» → the way in is focused; the same Enter held (a repeat) joins nothing; Space
  joins.
- With the chat already open: «Write to Sophia» still moves the focus to the way in.
- The corner Chat toggle still opens on the room's bar, never on the way in.
- `@phone` (390 × 844, touch): a tap opens the chat over the room, with the way in focused, in sight and uncovered
  (`elementFromPoint`); a tap on it opens «Message Sophia…».

## Limits

- Letters typed while the focus is on the way in still go to the room's bar, under «To the room», by the existing
  typing-sink rule (`shortcuts.ts`). Nothing is sent without Enter in that bar.
