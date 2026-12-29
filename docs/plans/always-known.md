# One always knows what happens

Luis, 28 December 2026: the person should always see what is happening and how, and if something failed, why and how to solve it. Sophia as one whole.

## What was found

Every important action was pressed with a server that was slow, that failed, and with no connection. The same failure was told in five different ways, and none said why. With no connection, answering the main question left the person before “Do not choose again yet”, with no way out. A slow server had 90 seconds with nothing new said.

## One place knows

Every request goes through one door (`src/api/renew.ts`). There `src/api/going.ts` knows what was pressed, that it is on its way, that it takes long, and how it ended. Whoever adds a button gets all of this without doing anything.

- **What was pressed says it itself** (`next/room-look/goes.ts`, `goes.css`). A light goes along it while it is on its way. A ring goes out as it gets there. It shakes its head when it doesn't.
- **With no connection it waits, and goes by itself.** It was never sent, so nothing is sent twice. Its time begins as it goes, and not before.
- **The foot of the page says what is of more than one press** (`Goes.tsx`): that one is offline and how many things wait, that nobody answers, that something takes longer than usual, and that it is over. In another tab, the page's own name says it.
- **Sophia takes part** (`features/map/world/answers.ts`). She breathes faster while something is on its way. A ring of her light crosses the room as it gets there. There is less of her for a moment where it was lost.
- **An answer that wasn't confirmed can just be pressed again.** The words say so now. It always was so: the same choice goes as the same answer (`answers.ts`).

Without the pilot nothing of this happens: today's app is as it was.

## Small things for whoever finds them

- The moon in the windows of the room is the one there is that night (`scene/moon.ts`).
- At night a star falls now and then, and one falls for whoever presses the sky.
- As the year begins there are fireworks over the town. “Fireworks” among the commands (`Ctrl+K`) shows them on any day.
- Sophia gives way under a finger, and after a few she is glad of the company. In a section she answers with a ring over the room.
- “Good night” puts the light out in all of the app, and “good morning” puts it on: said to her on the real page, or typed among the commands.
