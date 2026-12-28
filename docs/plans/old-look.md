# What was still of the app before the pilot

Luis, 2026-12-27: «es como si tuvieramos 2 apps juntas», and then «Procede con los arreglos» for the three that were left after the panels ([panels-grow.md](panels-grow.md)) and the one canvas
([one-canvas.md](one-canvas.md)). Only with the pilot on: with it off each is what it was. No word on the page is new; a screen reader has a name for the sheet («Tasks, full view») and for its press («Close the full view»).

## All of a section

What was wrong: «Full view» left the room for another page, with the project's old model behind it. In Tasks its goals' names were read between the cards, the title was over Sophia, and whoever waited at the door was over the search.

It is **one large sheet of paper over the room it is of** (`features/studio/FullView.tsx`, `room-look/full.css`). It comes out of «Full view» at the foot and goes back into it, as every panel does.

1. The canvas stays behind it, says nothing and can't be pressed; the foot stays where it is. Pressing the room beside it, Esc, Close and «Full view» again each put it away.
2. What it holds is the section's own page, with all it did: the filters, the search and its key, what one adds, a report's history and description. Nothing in it is a card: a task, a goal and a report are each a line.
3. It is as high as what it holds. A filter that leaves three tasks leaves a short sheet.
4. It isn't a panel. What is opened from it is over it, and it is blank paper meanwhile; a report stands beside it, and it goes aside for that. Esc is always the last one's.
5. Whoever waits at the door is beside it: over it on a desk, and between it and the foot on a phone.
6. Where the room can't be drawn there is no canvas to be over, and it is the page it was.

## What is said for a moment

A notice is a drop of that same paper (`app/Toast.tsx`, `room-look/notice.css`). It comes out of what was pressed. In a project it was already one with the foot. The line that ran along under it is gone: how long it is there is told by its own press,
which empties, and waits while it is pointed at. That there is a newer Sophia is said on the same paper.

## The pages before anyone is in

An invitation, its lobby, how a visit ended, a closed door, a load that failed: they were a light in the middle of a violet page. They are **the one piece the sign-in is**, on Home's ground, with Sophia at its corner
(`next/way-in/Standing.tsx`; `app/SignIn.tsx`'s `Centered` chooses, so every page that used it has it).

- From the invitation to the wait to being let in it is the same piece in the same place, and takes the size of what it says now.
- As one is let in it stays over the room until the room has Sophia, who goes from there to her place at the table.
- The terms and the privacy notice are a paper to read on that ground (`next/way-in/Paper.tsx`).
- The ground is there from the first frame (`public/entry.js`), as it is for the sign-in.

## Checked

`e2e-next/old-look.spec.ts`, by day and at 390 px, and with the pilot off. Seen in the evening too.
