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
5. **It is used there.** Opened, one comes up to the board and it is the page itself, on the place of its picture (`OpenPage.tsx`): isolated on
   the content origin, with nothing allowed in it.
6. **A change is asked at a part of it.** The part is pointed at, the words go with it, its number stays on it until a version has it, and her light
   goes to that part alone. «See what changed» has the one before under the hand.
7. **People are at it too.** Whoever points at a part has their name on it, and their figure points once: only what their own page says they do.

## Where it is

- `map/make/making.ts`: how one stands and what is said of it, and the records as they are served today (`fromDesign`). Pure.
- `map/make/make-ink.ts`: the page of the board. Pure. `set/ink.ts` has shapes and pictures on a board now, and what they go through.
- `map/make/use-made.ts`: what is done with it; the eye before the board and Sophia beside it are `set/look.ts` (`seeBoard`, `herTo`).
- `map/scene/hall-shader.ts` (`u_makes`): her light over the step and over the sheet. The card draws it; nothing is written again for it.
- `OnPage.tsx`: the same words and presses on the page, for the keyboard, for a screen reader, and seen on a phone.
- `fixtures/next-make.ts`: `fx=make`, simulated. The board says «Simulated».

## Decided

- An eye before the board looks a little down (5.5°): flatter, and what is near isn't drawn. The page that is opened leans with it (`quad.ts`).
- Once it is open Sophia stays by the board until it is closed: over the table she would be before everything.
- One thing at a time has the board. The rest are lines of what the room knows, with how each stands.
