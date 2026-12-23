# The room says what it knows

The board of the Studio said «The room is ready». The app knew more than that: what waits on whoever comes in, what is held up,
what is new since they were here and what is under way. Now the board says it, in that order (Luis, 2026-12-23: «if the app
knows something, it says it, and it can adapt to everything»). `features/map/set/knows.ts` works it out from the records of the
project. No model is asked, and nothing is said that isn't in them.

| When | What the board has |
| --- | --- |
| Before a call | What matters most, in words, and a line for each thing; when they meet next, and how many things are new |
| In a call | How the room is, what was asked, and what the room knows beside it. What is being talked of comes first |
| A decision is pressed | Its question and its choices, answered there; what was chosen stays as done |
| After it | «What came of it»: what was asked, what was decided there and what was done meanwhile |

- What is talked of is found by the words that were written or said in the last minute and a half (`app/about.ts`, as on Home).
- A line that stays goes to its new place (`ink.ts`, `between`). What is pointed at is so at once.
- The ink is part of the room (`inking.ts`), so what is pressed on it is found by the way from the eye (`pressing.ts`). The page
  has the same lines and presses for the keyboard and a screen reader; without a board to write on, on a phone, they are seen.
- An answer goes by the Work view's own rules and store (`features/work/planning/answers.ts`).

## The room

- **The table gives back** the board and who sits at it, as well as Sophia. An empty chair is in to the table, and comes out for
  whoever comes. The two beside one's own seat are gone from there: they were only in the way.
- **The wall** has pictures of its own, three times as fine (`tools/room-set/solid.py … wall`): some 65 KB more for each room.
- **It is walked into.** From Home its picture grows and the eye goes on from where that was taken. By itself the eye goes a
  little with the pointer, so the room is felt to be deep.
- **From one section to the next** by the edges: near one, the section that is that way in the bar says its name (`WayRound.tsx`).
- How it is furnished and the clear view are two marks at the corner (`RoomTools.tsx`), across from the panels.

Drawing it costs what it did: 0.057 ms against 0.061 at 1440 × 900 on an RTX 5090, one after the other in the same page.

## Not here

- What someone else decides in the call isn't said to be decided there: the records don't say when it was.
- What is talked of is found by its words. «The second one» finds nothing.
- It was not measured on a modest machine, nor seen on a real phone.
