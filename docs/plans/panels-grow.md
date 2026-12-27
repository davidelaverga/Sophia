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
   as the paper reaches (`panel/surface.ts`). At rest there is no paper and nothing runs. Whatever interrupts it goes on from where it is. With
   less motion asked for it is there at once.
4. **It is modal as before.** The focus goes in and back, Tab stays in it, Escape closes it, a call's switches are under its head
   (`useDialog.ts`, `call-in-reach.tsx`): none of that changed. It is over the whole page wherever it was opened: a goal's was under the bar.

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
the page, less motion, the phone, and that each is read by day and in the evening. `panel/place.test.ts`, `panel/way-back.test.ts`.

## Not in it yet

The report's viewer, chat, people and the brief, the public pages, notices and tips, the palette, and the full views. They come after, in that
order of what is most seen.
