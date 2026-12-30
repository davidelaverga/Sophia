# The room is alive, and nobody looks up for it

People are in a meeting. What stirs in the room has to be felt and not looked at, so all of it keeps to this:

- **At the edges**, never beside a face or over what is written.
- **Small**: two or three pixels, or less than a tenth more or less light.
- **Slow**: five seconds or more for each way, and it comes and goes in some three seconds, so nobody sees it begin.
- **Less when it matters**: half as much while someone talks, and none where one reads (any section but the Studio, or with a panel over it).
- **It rests**: after a minute and a half without anybody doing anything, with less motion asked for, without the decor, and in Low (`graphics.md`).

| | From | What |
| --- | --- | --- |
| The leaves of the garden | Medium | the crowns go with the wind, more the higher they are, and each leaf a little by itself |
| The light of the window | High | a cloud goes over now and then |
| The leaves' shade, in the garden | Medium | where the sun comes in it lies on the wall and the floor, and goes with the leaves; not on the table, where names are written |
| A shared screen | all | the room is lit a little in its colour: the walls by it, the table, and whoever sits there; more at night. A page of text has none |
| The sun | all | what it lights goes on through the day with the real hour |

They are moved by the card and drawn some twenty times a second. Measured in the garden at 1440 × 900 with nobody talking: 21 drawings a second, and 5 % of the
page's own thread where without them it is 2 %. Of the picture only the leaves change.

## A shared screen's colour

The screen that has the board is looked at sixteen dots wide, somewhat more often than once a second (`map/call/tint.ts`, `use-tint.ts`): what has a colour counts for more
than what has none, and what is black for nothing. The room takes it in some two and a half seconds, and only when it is another colour, so a cursor or a line
that is typed never moves it. Nothing of the picture is kept or sent.

## The sun

The room's light is worked out beforehand with the sun in one place. It is now worked out with it in five, from early to late (`tools/room-set/solid.py`, `sun=`,
and `pack.py`, `as=`), and the room has the one of the hour (`map/set/sun.ts`, `solid.ts`). What it lights has an edge, so a mix of two is seen twice: in the
library there were two lamps in the shade all morning. So the light is in one of its places and goes to the next in half an hour, half way between them, a
fifteenth every two minutes: nobody sees it move, and hardly anyone sees it on its way. The first is set before the room is seen. Only the one of the hour is
asked for besides noon's; where it can't be had it is noon's.

| Place | Hour | `sun=` |
|---|---|---|
| early | 7:30 | 222, 1.5 |
| morning | 9:45 | 227.2, 1.66 |
| noon | 12:00 | 232.5, 1.75 (the room's own) |
| afternoon | 14:30 | 237.8, 1.62 |
| late | 17:00 | 243, 1.4 |

A new room needs the four besides its own, each with and without `wall`.
