# How much of the room is drawn

The room in 3D, Sophia's light and what the table gives back cost a device something. Whoever has a strong one can have all of it; on a weak one, or on
battery, it has to go smoothly first. So there is less or more of it, and the app sees to that by itself unless someone chose.

| | Low | Medium | High |
| --- | --- | --- | --- |
| The table gives back | nothing | who sits there, the board and her light, softly | the same clearly, and that something is written on the board |
| Dots while something moves | half of them | all of them, fewer if the card can't keep up | as if the screen had at least two for each |
| Dots at rest | all of them | all of them | the same, at least two |
| Her light | every other frame | every frame | every frame |
| Light on what stands on the table | worked out more coarsely, and every fourth frame while it moves | in full | in full |

What is written is as sharp in each of them once nothing moves. Only a card that was slow with the very first drawings has fewer dots at rest too.

## Left to it (Automatic)

- It begins with what the device can take: the first few drawings are timed (`scene/painter.ts`). Nothing is said of that.
- While something moves it is watched how long a frame takes, for a good while and twice running, not for one hitch (`scene/watch.ts`). When that is too
  long there is one step less. If less made no difference it isn't the drawing that is slow: it is put back, and left.
- After it went well for long enough there is one step more, and what was too much twice isn't tried again.
- With the battery under 20 % and not on the wire there is less until it charges, where the browser says so (Chromium does; Safari and Firefox don't).
- Each time it says so in one line where every notice is, with **Undo** beside it. Undo keeps what there was from then on.

## Chosen

What someone chose is never changed for them. If it is slow, less is offered, once. The choice is in Settings and is only for this browser
(`sophia.graphics.v1`). The room is seen behind the panel as one chooses.

## How it changes

What the table gives back goes out from her light over the wood, or back to her, in a second and a half (`givenAt` in `scene/hall-shader.ts`). With less
motion asked for it is there at once.

## Where

`app/graphics-mind.ts` decides and is pure; `app/graphics.ts` keeps it; `app/graphics-said.ts` says it; `scene/finish.ts` is what each comes to.
On a device with two cards the strong one is asked for only with High chosen, and from the next time the page is opened.

The test pages have the same on any machine (`holdGraphics`). With `fx=graphics` they are told how it goes by an event.

# The room's upper edge and its board

The page's bar is written on the room, with nothing under it. By day light comes in from over the page and falls on whatever of the room is there
(`skylight` in `scene/hall-shader.ts`): what is dark takes more of it, so one ink reads on any wall, and each wall keeps its colour. By night that part of the
room is dark, and the words are light.

The board is one sheet with soft corners. What waits on whoever looks is at one side, what else goes on in the project at the other, and her light is
between them. Under a head that says they wait on one, no line says it again.

## Whoever sits there is in the room

The window falls on one side of each of them and her light on the side they have to her, they are darker down by the table, and they are between the light and
the wood before them (`SEAT_FRAGMENT` and `shades` in `scene/hall-shader.ts`). It costs next to nothing, so it is so in every mode. Two others were tried and
left out: depth of focus, which was hardly seen, and her orb giving back the room as glass does, which made her a thing instead of a light.

## Tried as on other devices

A weaker card is played by drawing each thing of the room so many times as that card is slower than this one, and a slower processor by the browser's own
throttling. It is an estimate: neither memory nor heat nor a phone's own browser are in it. Automatic began in Low on an old laptop and on a middling Android,
and went to less by itself, saying so, on a laptop with integrated graphics. Going from one section to another still catches on all of them, in every mode: that is the
page being styled anew a dozen times running, not the drawing.
