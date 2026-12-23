# Home is a board that knows what time it is

Home is what a person sees as they open the app: their day, what waits on them, who is meeting, their projects and their own
space with Sophia. It is not a room. The office is where one meets, and it is come into from here (Luis, 2026-12-23).

## What leads

`features/home/moment.ts` works it out from the clock and the records. No model is asked, and nothing is used that the person
can't see on the page.

| When | What comes first |
| --- | --- |
| Something waits | The first of it, in the order Home already had, answered where it stands |
| A meeting begins in 10 minutes or less, or is on | The meeting: who is there, the way in, and up to two things of that project to settle before |
| Something is over before that meeting begins | That, and then the meeting |
| Something is written to Sophia | Whatever has most of those words. The rest steps back, and comes again as the words go |
| Nothing waits | It says so, and the last one said with Sophia comes to the middle |

- What a person chose, or what they are at with the pointer, is not changed under their hand. The next comes once they let go.
- A meeting that comes first is said to a screen reader, and is not said again in the day.
- Words are looked for on the page itself (`use-about.ts`). What is written leaves the page only when it is sent.
- A project, a meeting or a task under the pointer or with the focus brings forward all there is of its project.

## Where each piece stands

`columnsOf` has three shapes: four columns, two, and one. The one of a phone is in the order of what can be done: who is
meeting, what waits, the day, the projects, the space, the notes. Pieces go from the one place to the other (`moves.ts`), and
the focus goes on to what took the place of what was pressed.

## In the evening

From 19:00 to 6:00 the page goes down with the hour, and only what comes first is lit: it is still paper, and warm. Both sets
of values are in `next/theme/board.css`; `board.css` and `board-page.css` hold none (`guards.test.ts`).

## Not here

- The meeting's rule goes by the project's next session, as the projects list has it. One that isn't scheduled isn't known.
- A meeting doesn't say who is asked to it, so one of any project of the person's comes first.
- Words are matched as they are written, in one language: «date» doesn't find «when».
- It was not seen on a real phone, nor with its keyboard open.
