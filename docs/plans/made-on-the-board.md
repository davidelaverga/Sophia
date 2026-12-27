# Made on the board

Luis, 2026-12-24, mandate 9: «me gustaría integrar el build en la pizarra… que los artifacts generados se carguen ahí, y ahí también el
brief… el usuario siempre debe saber qué está pasando… ver cómo se forma, que sepa que está listo, y qué pasa si falló y poder volver a
hacerlo… Sophia interactuar, modificarlo, editarlo… los avatars también deberían interactuar, todo interactivo e inmersivo». The words of
it are in `evaluacion-2026-12-10/pizarra/mandato-9.md`.

Pilot only, behind `VITE_SOPHIA_MAKINGS`, which only the fixture page sets: the routes are proposed (BACKEND_REQUESTS.md, request 14).

## The idea

What was asked and what Sophia makes are one thing at two moments. It is on the board, in the room, before whoever is there.

1. **She goes to the board.** Whoever opens it comes before the board, and Sophia gets up from the table and works beside it. Her light
   is on the sheet and on the step she is at: she is seen to work, and nobody has to be told.
2. **The lines become the thing.** Each line that was asked goes to the part that answers it, and the part grows round it. What it looks
   like comes up in those parts once there is a picture of it. Nothing is drawn that nobody has told.
3. **Four steps, and none of them fills.** Brief, Design, Check, Ready. The one it is at has her light going over it. There is no part of the way in any
   record, so none is drawn: the time it has taken is said, and how long the last one took.
4. **Every end has its own words.** Failed says where, why, what is kept and what trying again takes. No answer isn't a failure, and offers no
   second try: it could be made, and paid for, twice. Stopped and replaced are said as what they are.
5. **It is used there.** Opened, one comes up to the board and it is the page itself, on the place of its picture (`Opened.tsx`): isolated on
   the content origin, with nothing allowed in it.
6. **A change is asked at a part of it.** The part is pointed at, the words go with it, its number stays on it until a version has it, and her light
   goes to that part alone. «See what changed» has the one before under the hand.
7. **The brief is written there.** Until it is made a line is pressed to change it, one more can be said, and one can go.
8. **Approving it is going through what was asked.** «Approve it» has each line back at the part that answers it, with a ring to be ticked as it is seen there. In
   a report a tick goes on to the page of the next. With all of them ticked it can be approved, with those lines as its criteria, and a copy of it goes
   from the board to «Knowledge» in the bar; it stands on the shelf there, and a press on it comes back to the board, where it is used as what it is. A
   line no part is marked for is said to be so, and is the person's to judge. Whoever may not approve it asks who may, in the chat.
9. **People are at it too.** Whoever points at a part has their name on it, and their figure points once: only what their own page says they do.

## Each is made, and used, as what it is

The four steps are the same for all. What one sees between them, and what one does with it after, is of each kind. Nothing of it is a
decoration: each thing that moves is something a record says, or is asked of one in request 14.

| | A page | A report | A prototype |
|---|---|---|---|
| Its lines go to | the part that answers each | the page that answers each | the screen that answers each |
| While she is at it | its parts, then its picture | what she reads comes in, one after another; written, each goes to the page that cites it | the way from each screen to the next is drawn, and they come up one at a time |
| Once it is whole | it is the page | its pages are gathered into a book | its screens stand in a row, named |
| Used | «Open it»: the page, live | «Read it»: two pages open, turned leaf by leaf | «Try it»: one screen live, the others beside it; what it presses goes on to the next |
| The second step | Design | Write | Design |

- **A leaf** is one side of a thing (`Leaf`): a page has one, a report has its pages, a prototype its screens. A part is on a leaf, so
  pointing, asking, comparing and her light are one thing for all three (`laid.ts`, `on-sheet.ts`, `over-sheet.ts`).
- **A leaf of paper** is drawn in strips, each a little behind the one before (`set/folding.ts`), so it bends. Opened to be read it is the
  page's own, in perspective (`Book.tsx`).
- **What leads from one screen to the next is the Studio's own press**, over the place where the screen has it (`Way`). So a screen needs no
  permission to run anything, and the board knows which one the person is at.
- **Opened, a thing has the middle of the board** and as much of the window as leaves Sophia room beside it: a report is read there, at the size
  it would be read elsewhere. What it is, where in it one is and «Done» come out of the room's foot; the arrows and Esc do the same.
- **Every version** is a tab on the edge of the sheet. A press has that one there as it was, with what was asked of it then, and «Compare with
  version 2» sets it against the one there is, where it is otherwise and there alone.
- **The others wait in sight**: what else she makes for the project is under the sheet, with how each stands, and a press has it there instead.
  A list with room for one line of them says how many more there are («Why new admins get stuck, and 1 more»).
- **Someone at another page** is said under the book («Tomás is on page 4 ›»), and a press goes there.
- **A line goes word by word** to the part that answers it (`together`, `set/ink.ts`): it may have other rows there, and it is all there at every moment.
  `laid.test.ts` holds that none is missing, and that no line is over another.
- **On a phone** the whole board is over one short card; while something is written there is only the field. A screen is tried and a report read off
  the board, on all of the stage.

## Where it is

- `map/make/making.ts`: how one stands and what is said of it, and the records as they are served today (`fromDesign`). Pure.
- `map/make/make-ink.ts`: the page of the board. Pure. `set/ink.ts` has shapes and pictures on a board now, and what they go through.
- `map/make/use-made.ts`: what is done with it; the eye before the board and Sophia beside it are `set/look.ts` (`seeBoard`, `herTo`).
- `map/scene/hall-shader.ts` (`u_makes`): her light over the step and over the sheet. The card draws it; nothing is written again for it.
- `doing.ts`: what a person does with it, and the names of what is pressed. `laid.ts`: where each leaf is. Both pure.
- `Opened.tsx`, `Book.tsx`: it, used. `OnPage.tsx`: the same words and presses on the page, for the keyboard, for a screen reader, and seen on a phone.
- `fixtures/next-make.ts`: `fx=make`, a page; `fx=make,make=many`, the three of them (`next-make-page.ts`, `-report.ts`, `-flow.ts`). Simulated, and
  the board says «Simulated».

## Decided

- An eye before the board looks a little down (5.5°): flatter, and what is near isn't drawn. The page that is opened leans with it (`quad.ts`).
- Once it is open Sophia stays by the board until it is closed: over the table she would be before everything.
- One thing at a time has the board. The rest are lines of what the room knows, with how each stands.
- However little room the board has, what she makes has a line on it: it is reached from there alone (`lines.ts`, `withMade`). Approved, it
  gives that up.
- **To approve is to keep** (it was «Keep it» until 2026-12-24): two presses that both said «this one is good» were one too many, and two readers
  couldn't tell what the first did.
- On a phone the board has the thing alone, and what is said of it is under it. Opened, it is the page as wide as the phone, over the board.

## Not built

- **Two other ways it could have come up**, set aside before building them. Blurred and then sharp: there is no picture until late, so it would
  have shown an empty blur, or one of something that doesn't exist. Drawn stroke by stroke by her light: that draws a part of the way, and no record has
  one. The lines are there from the first moment, and they are the person's own.
- The Design lens is gone from the pilot where what she makes is on the board: every version, comments, changes and the approval are there. What only it had:
  each version by its checksum, any two of them side by side (the board has any against the one there is), and the live session about a design. It is
  still there with `?loop`, and everywhere the makings flag is off.
- What was picked on a screen of a prototype isn't there when one comes back to it: each screen is opened anew, and nothing in it runs.
- A report's pages are pictures with their words beside them for a screen reader. Text on them isn't selected, and a source isn't opened from there: in
  Knowledge both are.
- One word for all of it: «make». «Design» is only the name of a step. Nothing in today's screens was renamed: that is Luis's to approve.

## Copy

Approved by Luis, 2026-12-24: the words of a page, a report and a prototype on the board, of its versions, of commenting and of approving («Approve it» takes the place of «Keep it»), and one word for all of it: Sophia **makes** things. «Design» stays only as the name of the second step.
