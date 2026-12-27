# A panel grows out of what was pressed

Luis, 2026-12-27: «es como si tuvieramos 2 apps juntas». An inventory found 62 pieces still drawn as the app was before; 21 of them are one
component, the sheet. Two ways were drawn and tried; he chose the first: «Vamos con la A».

Pilot only: with it off a sheet is what it was (`app/panel/worn.ts` asks whether the look is on the page).

## What it is

1. **One surface.** What opens grows out of what was pressed, to as large as it needs, and goes back into it. On a phone it comes up from the
   foot, as high as what it holds. It stands by what was pressed and all of it is in the window; pressed at the foot of the room, it stands on
   the foot and doesn't cover it (`panel/place.ts`).
2. **One goes on and back in it.** A menu is its first page: Settings takes over from the menu, Your data from Settings, and Back gives each
   again, at what one had pressed. A panel says how to come back to it as it gives way (`panel/way-back.ts`), so the pages may belong to any
   part of the app. Close, Escape and a press outside close all of it: nothing opens again behind.
3. **It is there at rest, and nowhere else.** While it moves, a paper under it is what is seen to grow, on springs, and the panel is seen as far
   as the paper reaches (`panel/surface.ts`). At rest nothing runs. Whatever interrupts it goes on from where it is. With less motion asked for
   it is there at once.
4. **It is modal as before.** The focus goes in and back, Tab stays in it, Escape closes it, a call's switches are under its head
   (`useDialog.ts`, `call-in-reach.tsx`): none of that changed. It is over the whole page wherever it was opened: a goal's was under the bar.

## It is one drop, and the page makes way for it

Luis, the same day, with it in the app: «Cuando se abre uno de esos drawers, es más texto encima de muchísimo texto». Filmed picture by picture it
had more: two texts one over the other when a page changed, words with no paper under them for half a second when it closed, nothing that went
from one page to the next, and a page behind that only went grey.

1. **It comes out of what was pressed as a drop does.** Its side that goes first and its side that follows are on springs of their own, so it is
   drawn out, bows with its own speed and lets go of where it was (`panel/drop.ts`, `panel/outline.ts`). What is read is cut by the same edge: no
   word is ever outside its paper. Interrupted, it goes on from where it is, at the speed it had.
2. **What is the same goes from one to the other.** The person's picture goes from the bar to the menu, to Settings, and back to the bar; the
   words pressed become the page's title, and the title goes back to its row (`panel/travels.ts`, `data-travels`).
3. **The page goes quiet and steps aside.** Home's pieces, the room's camera, Sophia in Personal: each keeps its shape and its place among the others,
   loses its words while a panel is read, and leaves it the room it needs. Nothing is put over the page to dim it (`panel/takes.ts`,
   `features/home/makes-way.ts`, `map/set/use-ink.ts`). On a phone the page goes up as the panel comes from the foot.
4. **What it says is shown first.** Your data is what Sophia keeps, as things, and typing «delete» takes them away one by one, and gives them
   back if one goes back. How privacy works is two places, what crosses, and what the padlock does; a sentence pointed at shows its own. The keys
   are keys, and go down with the real ones. The code of a room's link comes out of Sophia, ring by ring.
5. **It stays over the place one is in.** From a project, Your data and How privacy works open there and no longer send one Home.

It costs the page about 3 ms of each picture while it moves, and nothing at rest.

## What is in it

- Nothing has a line round it: what is pressed or written in is filled, and a row that goes on says so with its arrow.
- What is on or off is a switch; one of a few slides to what is chosen; a role opens where it is, with what it is, and with what takes the
  person out. A time is a press, and any other is asked for.
- One voice: no capitals, no monospaced labels.
- Leaving and archiving are one question with two answers.
- The code of a room's link has Sophia in the middle of it. It is made at level Q, she and the clear ring round her cover 5 % of it, and it stays dark on light in the
  evening. Read back with a reader: 24 of 24, at 180 and at 120 px.

## Said differently in it

Settings · «In a call», «Your account». Invite · «To the call», «To the project», «A time», «Copy the link», «Guests say their name and wait
until someone lets them in.», «Or send it to an email», «Everyone in the project sees it on their day.», «Another time». A role · «Everything, and
who is in it», «Works on goals and tasks», «Sees what is there». Your data · «1 day with Sophia, and 2 notes. Nothing carried to work.»,
«No conversations yet.» Leaving · «Leave “X”?», «You lose its room, and it leaves your list. To come back, someone has to invite you.»,
«Stay», «Leave». Archiving · «Archive “X”?».

## What holds it

`e2e-next/panels.spec.ts`: from where it grows and back to where, one goes on and back in the same one, closed from any page it closes, nothing left over
the page, less motion, the phone, and that each is read by day and in the evening; that no word is seen outside the paper while it opens, changes or
closes, that the page behind has no words and gets them back, and that what travels ends where it belongs. `panel/place.test.ts`,
`panel/way-back.test.ts`, `panel/outline.test.ts`, `panel/caps.test.ts`.

## Not in it yet

The public pages, notices and tips, and the full views. The chat, who is in the call, the brief, a report and what is asked by name are, since the same day:
`one-canvas.md`.
