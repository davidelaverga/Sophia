# The night, and what is said for a moment

Luis, 28 December 2026: the dark mode has to be far better, and a notice must not float about: it has to be liquid.

## One night

Until now only Home, Personal and Projects were dark in the evening. The six sections of a project stayed white beside them, and what she explains was a white sheet on a dark page. Nobody could choose it either.

- **One answer.** `src/app/night.ts` says whether it is night, and everything asks it. All of the page turns at the same moment (`data-night` on the root, by `room-look/wear.ts`).
- **By the hour, or as one chose.** Dark from 7 in the evening until 6 in the morning. In Settings one can choose Light, Dark or By the hour, and `Ctrl+Shift+L` changes it. It is kept in this browser under the same name as today's app (`sophia.theme`).
- **From one to the other it is ink** (Luis, 30 December 2026): black over the light page, white over the dark one. It runs from what was pressed, or from Sophia where it was said to her: arms go ahead, drops go before them and are joined, and behind its wet edge it dries into the page that comes, which is where the other was. When only the hour has come, one goes slowly into the other. With reduced motion it changes at once.
  - `src/app/ink.ts` draws it on the graphics card, only where its edge is; `src/app/turn-light.ts` has the page that comes under it (a view transition, whose seam is always under wet ink). It takes 1.7 s, at 119 pictures a second on Luis's computer; the first picture takes 24 to 35 ms. With graphics on Low it is drawn with an eighth of the points.

### How it looks

It isn't the day turned round. It is a room at night with the lamps on.

- The ground is the deepest there is. What lies on it is told by being lighter and by the light along its upper edge, never by a line.
- Colour is only for what is alive: hers, what waits on the person, who is there.
- The colours are in `next/theme/night.css`, but for what only Home's board and Sophia's things have (`board.css`, `self.css`).
- In the 3D room (`features/map/scene`) the day goes out, the lamps light what one is at, the board is dark glass with light words, and there are stars and lit windows outside. The app's bar is read against a dark wall. `u_dark` says how far into the night it is, 0…1.
- What is under way or waits is lit from inside, at its edge and its foot. What is written on it is on the dark of it.
- What she explains was drawn for white, in colours of its own. Its light is turned round and its colours are kept: a green arrow stays green. Photos and what runs are left as they are, and so is a drawing with a ground of its own, such as a sky and a beach (`fixtures/live-scenes.ts`): it is a picture, seen by lamplight. Turned round, its sun was brown.

Checked by measuring every text against the pixels really behind it: at least 4.5:1, or 3:1 for large ones.

## What is said for a moment

One rule: **it comes out of the foot of the place one is in, as a drop, and goes back into it.**

- In a project, out of the foot of the room (`voice/Ledge.tsx`). It begins where the foot begins, so it never sticks out.
- In one's own space, out of the field one writes in. What lies behind the field goes down meanwhile, and comes back.
- Where there is neither, out of the edge of the page, by where one pressed (`room-look/rise.ts`).
- One thing at a time. That there is a newer Sophia, or that Google isn't connected, goes back in while something else is said.

That Google isn't connected was a card in the corner from the first moment, whatever one did. Now it is said once, when a way or a place is made without it. After that the button is on the thing that lacks it.

### The ink in the 3D room, measured on 30 December

On the computer it is made on, with six people in the call, in a window of 1600 by 900. One picture is long as it begins, for the other light of the room is made then.

| | Pictures a second | The longest |
| --- | --- | --- |
| Personal, to dark and back | 101 to 103 | 65 and 31 ms |
| The room, to dark and back | 100 to 101 | 106 and 113 ms |
| Personal, with the processor four times slower | 97 | 106 ms |
| The room, with the processor four times slower | 53 | **1 second, once, as it ends** |

That second is still to be taken out: a weak device would stop in the middle of the change.
