# The padlock says why

> 2026-11-29 · Luis: From the end-to-end walk (`evaluacion-2026-11-29/recorrido-e2e.md`, points 1 to 3; Luis 2026-11-29, «Yes, 1–3 first»). The three words were chosen in the app's question: «Add the reason», «Reason + link»,
> «Label + line + Unlock». Studio only; no API change. New words, Luis's.

## Seen (local stack, real API)

- **The padlock was never explained.** A join, text only included, shut it. The only words were «Your personal space
  locked when you joined.» (an 8 s toast) and, on Home, «Locked when you joined a room». Nothing said:
  - why it locks (a screen may be shared there, `lock.ts`);
  - that opening it asks you to confirm it's you;
  - that «Needs you» leaves with it.

  The Unlock sheet didn't say it either. «How privacy works», which does name the padlock, sits behind the «Only you»
  chip.
- **With the padlock shut, Home's «Needs you» left without a word.** A guest waited 25 s at a project's door. Home showed:
  - no section;
  - a title with no count;
  - «Just you» on the project's row.

  The read is shut on purpose (`needs-api.md`, P1: it carries Sophia's replies).

## Change

- **The join's toast** (`NOTICE.lockedOnJoin`): «Your personal space locked, so nothing private shows if you share your
  screen.»
- **The Unlock sheet** says why it is shut, above the way to confirm:
  - shut by a call (`UNLOCK.why.room`): «It locked when you joined a room, so nothing private shows on a shared screen.»
  - shut by the person (`UNLOCK.why.you`): «You locked it.»

  At its foot, «How privacy works» opens the existing privacy sheet in its place (one sheet at a time). It is a detour,
  not a cancel: the unlock waits, with what it was opened for, and comes back when the privacy sheet closes (Codex P2 on
  #594; `CONTRIBUTING.md`'s sheet handoff). Not seen live: the local stack had stopped. Type-checked and linted.
- **Home** keeps Needs you's place while the padlock is shut, where the section is shown at all (the vision or the
  attention flag, `NEEDS_SHOWN`):
  - its label, «Needs you»;
  - a quiet line, «Locked with your personal space.» (`NEEDS_LOCKED`);
  - an «Unlock» text button, which opens the Unlock sheet.

  Nothing more is read: the padlock still shuts the read.

## Checks

- `e2e/lock-notice-on-join.spec.ts`: the new words.
- `e2e/home-needs.spec.ts`, «needs you behind a shut padlock»:
  - nothing is read;
  - the section says «Locked with your personal space.»;
  - Unlock presses unlock.
- `places-view.test.ts`: `UNLOCK.why`.
- `attention.test.ts`: the flag's reader line in `useNeeds.ts` is now `export const NEEDS_SHOWN` (CI on 5e7d712e8).

## Live (local stack, real API)

- **A join in text:** the toast says the new words.
- **After leaving:**
  - Home shows «Needs you · Locked with your personal space. Unlock»;
  - Unlock opens the sheet with «It locked when you joined a room, so nothing private shows on a shared screen.»;
  - «How privacy works» opens the privacy sheet.
- **Locked with `L`:** the sheet says «You locked it.»

## Measured

Text against its own background, with CSS transitions finished first.

| Size     | Theme | Home line | Sheet, lowest | Toast   | Overflow |
| -------- | ----- | --------- | ------------- | ------- | -------- |
| 1280×800 | dark  | 4.95 : 1  | 7.46 : 1      | n/a     | 0        |
| 1280×800 | light | 5.01 : 1  | 7.11 : 1      | n/a     | 0        |
| 390×844  | dark  | 4.95 : 1  | 7.46 : 1      | 15.83 : 1 | 0      |
| 390×844  | light | 5.01 : 1  | 7.11 : 1      | 17.04 : 1 | 0      |

- At 390 px the toast is two lines, from 16 to 374 px (inside the gutter), and clear of the dock.
- Home's Unlock button is 41×24 px.

## Left

- **A guest at the door while the padlock is shut** still shows only inside the project. The fix is a read of
  the needs without Sophia's replies, which is the API's (Davide), or a count from each project's lobby.
- **Whether the padlock opens by itself when the call ends** is Luis's decision (`lock-notice-on-join.md`).
