# Map is the room from above

> 2026-12-25 · Luis, on the map as goals drawn on a sheet of paper (2026-12-24): "Se siente muy cheap, convoluted, no se siente parte del todo." And on this one, drawn over the app first: "Sí, haz Map como la sala vista desde arriba. Debe verse clean, dinámica y fluida. Un hilo."

## What was wrong

Every section is a thing of one room: Tasks is its board, Goals its table, Knowledge its shelves. Map was a sheet held before that room, with a diagram of the same goals in another form, and about ten kinds of sign in each of its rows. Readers understood it, and that isn't the same as it being simple, or of the place.

## What it is

**The same room, seen from over it, with its walls cut down.** Projects already has each project as a room seen so; Map is that room, nearer. So there is one take, and one eye, all the way:

Projects → the room → one goal on its table → what it asks → the next one → up again, or down to the board, the table or the shelves.

- **What waits for this person is lit, and nothing else asks.** Their goals are in front on the table with their names; the rest is behind, counted there («4 more goals»), and each says its name and how it stands when it is pointed at. The board has Tasks' own cards, each where Tasks has it, in the colour of how it stands: from there they are told apart and not read.
- **It says one sentence**, beside Sophia's light: «2 goals wait for your answer»; with none, «Nothing waits for you. 3 goals under way».
- **Who is in the call is at the table**, as in every section.
- **Office and Clear are the same**: in Clear all of it is a white model.
- The board, the table and the shelves are the way to Tasks, Goals and Knowledge. In every section the table is Goals now, and not Map.

## What is new

The window Updates is left by is before the room, where the wall is cut down: from over it that is behind the eye, and under the
foot of the page. To have it in sight the table would be smaller, so what is new is said and marked where it is
(`set/afar-news.ts`):

- Under what Sophia says: «6 new since you last looked», or «Nothing new since you last looked». It is the way to the window.
- On the board, in its own ink: «3 new» beside «Tasks», and a dot on each card that is.
- On the shelves: «1 new report». A phone has no shelves in sight, and the count at the head has them too.

To see it on Map isn't to have seen it: how the project stood is kept as it was until Updates is opened. The notice that says the
same as one arrives in a project isn't shown over this one.

New copy, approved by Luis on 2026-12-25: «N new since you last looked», «N new», «N new report(s)», and «See Updates» where what is new
couldn't be read. «Nothing new since you last looked» is Updates' own.

## One goal

A press goes down to its pile, and the pile opens: what is done and under way under it, what is there now lit, and over that, apart, what can't begin before it. So what holds what is told by what lies on what, with no line and no arrow.

- Beside the slab that is there now is one card: the question, large, and its choices; or a command whole, with that it hasn't run, allowed in Tasks as today; or who has it and what was last heard.
- What comes after says its name beside its own slab, as many as the window has room for, and how many more.
- **An answer is given there**, by the rules the Work view has (`set/deciding.ts`). The slab turns to the colour of who has it now, her light goes out over the table once, and the card goes on to the next that waits: «Next: …». What was answered stays where it was on the table.
- What can be done with the goal, its reports and all its tasks are in Goals, one press away: Map doesn't have them a second time. A report that is looked for from Map is opened on the shelves.

`held-up.ts` has the rules of what holds a goal up, as they were; `order-above.ts` where everything lies and from where it is seen, pure and tested; `AboveView.tsx` the few words.

## How it is drawn

- `Hall.above` (`scene/hall.ts`): the walls go down as the eye goes up, in 0.46 s, and come up again only once the eye is in, so they are never before it. It is one room with its own light; the ground round it is plain.
- The table holds eight goals. With more, the head says how many are only in Goals.
- On a phone what is there now is a card at the foot, with the pile over it, and what waits for it is said in the card.
- A pile that comes or goes has no shadow before it is there (`highOf` in `scene/scene.ts`): from near it was a black patch on the wood.

## Checked

`order-above.test.ts`: at five window sizes the board, the table and its names are in sight, every pile is on the table and none on another, and behind an open one there is only the table. `e2e-next/map-above.spec.ts`: at five sizes, with 1, 6 and 20 goals and with a plan of thirty tasks, nothing is on anything else or under the foot of the window, and no letter is under 14 px; a question answered and gone on from, the keyboard, Esc and Back. Ten faults were put in on purpose, and the tests see all of them.

Not checked: a real call, a real phone, a screen reader, a machine with an integrated card.

## The copy

New copy, approved by Luis on 2026-12-25: «1 goal waits for your answer», «N goals wait for your answer», «N more goals», «Nothing waits for you. N goals are held up», «Nothing waits for you. N goals under way», «Nothing has begun yet», «Every goal is done», «N more in Goals». Under a goal's name: «Waits for your answer», «… is on it», «Not started», «Its next task is free», «It has no plan yet», «Every task is done», «Done», and what one that is stuck needs: «Someone else has to review it», «It needs a review, and nobody is named for it», «It has to be changed first», «It is on hold», «It failed», «It was stopped», «It is waiting». From near: «N of N tasks done, N under way», «Can begin after this», «N more after those», «… asks you to allow a command. It hasn’t run», «… is on it. Last heard: …», «Nobody has it yet», «… has it, not begun», «Next: …», «That was the last one», «See in Goals»; on a phone «“…” can begin after this», «“…” and N more can begin after this».

Two readers who knew nothing of the app told at once what is theirs, what they are asked and what they would press. What they couldn't tell was changed: «Waits for your answer» on what comes after read as a second thing asked of them (now «Can begin after this»); «Open the goal» («isn't it open?»); «1 of 4 done» (of what?); and the piles behind, which nothing named. «Clear», heard as erasing, and «Join …», which didn't say what, were changed after: [one-place-two-ways](one-place-two-ways.md), [room-says](room-says.md).

## What went

The map on paper, from afar and from near (`WallView`, `NearView`, `order-wall`, `order-near`), and before it the map on the table and its rows in Clear (`order-round.ts`, `order-clear.ts`, `threads.ts`, `holds.tsx`). Updates says what changed.
