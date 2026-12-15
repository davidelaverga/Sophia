# «Write to Sophia» puts the focus on her way in · attempt 1

Davide's request on #629 (2026-12-08): «Write to Sophia» needs a second press before the composer opens. Plan:
`docs/plans/write-to-sophia-focus.md`. Studio only, with no new words.

## What changed

- `StudioShell.tsx`:
  - `useRoomPanel.write` opens Chat, or keeps it open, and counts the press in `aim`. The stage's «Write to Sophia»
    calls it. Before, it only opened a closed panel: with Chat open it did nothing.
  - The address openings (a message or a task) moved into `useAddressedOpens`, unchanged, to keep `useRoomPanel` under
    lint's 60 lines.
- `SidePanel.tsx`: `useAimFocus` sends the focus to `[data-sophia-way]` after each press, if it can be pressed. It runs
  after `usePanelFocus`, so it wins on the press that opens the panel. Opening the panel by any other way is unchanged:
  the bar or the tab, never Chat with Sophia.
- `Composer.tsx`: `ChatStart` carries `data-sophia-way` and ignores repeated keydowns. A held Enter is not a second
  press.

## Why not one press

Writing to Sophia outside the call joins the room in text mode. Luis chose, on 2026-11-28, to say so on the button
before the press (`chat-start-says-join.md`). He picked this option over a single press that joins from the stage.

## Checked

- Lint (whole repo, type-aware), the Studio's types and Prettier are clean. Studio unit tests: 2788 of 2790; the 2
  failures are the Windows-only pair (the attention flag A15/A34; contracts' server-only root), as on main.
- In the desktop app's pane, on `room.html?fresh=1`:
  - Pointer: «Write to Sophia» focuses «Join in text to chat with Sophia», and the room's bar is not focused. Enter
    there opens «Message Sophia…», focused and empty, with nothing added to the discussion.
  - Keyboard: Enter on «Write to Sophia» → the way in; Space → «Message Sophia…».
  - With `panel=chat`, «Write to Sophia» moves the focus from the page to the way in.
  - The corner Chat toggle still focuses «Message the room…».
  - At 375 × 812 with touch (`pointer: coarse`), a tap opens the panel over the room. The way in is focused and in
    view, and `elementFromPoint` at its centre is the button itself. A tap on it opens «Message Sophia…».
- Not run locally: Playwright, because Opera was open (the machine guard). The five new cases in
  `e2e/first-step.spec.ts` run in this PR's CI, including the held Enter, which the pane can't send as a real repeat.
