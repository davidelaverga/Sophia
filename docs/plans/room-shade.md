# The room has shade

The room's light is worked out beforehand under a whole sky, which gives hardly any shade, and whoever sits there isn't in it. So people floated over their chairs, and
chairs, pots and the table over the floor.

`unshaded()` in `map/scene/hall-shader.ts` says how much of the light is left at each place, from what stands there now:

| What gives it | On what | How |
|---|---|---|
| Whoever sits there | their chair, and the table by them | darkest right by them |
| Whoever sits there, before the board and the garden | the table before them | long and soft; less at night |
| A chair, and a pot of the garden | the floor | dark at its foot, and soft where the window doesn't reach |
| The table | the floor, and what of the chairs is under it | wide and soft |
| The board | the wall | under it and a little to its right |

By day the light is the window's, over the left shoulder; at night, the lamps' over the table. The table gives back less right by whoever sits there, too: what it gave back
of the board hid the shade. It moves with the chairs, and goes with the furniture where the room is seen from above.

What is written on a light table is darker for it (`--vn-color-chalk`): each name is read at 5 or more on what is under it, by day, in the garden.

On the card it is some 0.05 ms more a picture, 0.54 to 0.59 at 1920 by 1080 in High: only the chairs near a place are asked about it. Time it with the card kept awake by
something else, or its own rest is what is timed: that gave from 0.5 to 2.8 ms for the same picture.

## An edge without steps

A card that is slow has each person drawn once for each dot, and their edge had steps. A way that goes by them without touching them is now the more of them the nearer it
went (`figure/shaders.ts`). It takes the card as long as before to be ready the first time (7 s on the computer it was tried on).
