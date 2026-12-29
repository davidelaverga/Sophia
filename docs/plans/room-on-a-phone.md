# The room on a phone, and the names on the table

> 2026-12-29 · Luis: «No me gusta como se ve la reunión en móvil. Las letras de mic on, cam off etc, los iconos deberían ser descriptivos. Igual debería caber todo en
> una barra. Lo otro ya en general son esos bordes blancos para los nombres y lo de Sophia, no se me hace estético». And before that, of the bar: «No lo subas la altura
> que ocupa en base a los participantes que se quieren unir».

## What was wrong

At 390 px in the call the bar was three lines and 176 px high: how the room looks with the panels, whoever waited at the door, and the call's switches with a word under
each. Every name was on a white card over the room, and what is said of Sophia on another, over the middle of the table.

## What it is now

**The bar is one line, 52 px, whatever is on it.** Before the call, in it, from another section and with anybody at the door.

| | |
| --- | --- |
| **In the call** | the microphone, the camera, the screen where a browser can share it, a reaction, that Sophia hears one, Leave; each as its mark, with its name for who listens to the page |
| **More** (`voice/FootMore.tsx`) | in the same line and at the same height, the rest: the chat, who is in it, the brief, and how the room looks, as marks too. Something new there is a dot on it |
| **From another section** | who is in the call, as their faces, is in the place of how the room looks; a press goes back to them |
| **Someone at the door** (`access/DoorInLine.tsx`) | «1 waiting» takes the place of something. Pressed, the line is the question: who, Decline, Let in. Several are asked one at a time («1 of 3»), or answered together. In the call one's own microphone stays at hand |
| **A talk with Sophia** | is the one thing that has two lines, as before; that someone waits is on its second |

**What is said in the room is written on it.** A name is on the table right before whoever sits there, straight on the wood: in chalk where that is dark, with its own shade,
and in ink where it is light or the room is without its decor. So is whether Sophia listens, under her, without her name, for she is right there; whether she takes notes is a
mark beside it. With everyone as a face, each name is on their own picture. Nothing white is put over the room for any of it.

Where a name goes is the room's own geometry (`map/set/place.ts`, `writtenAt`): before the person as the eye has them, never past the side of the table, clear of her light, and it
goes with the table as one looks around. The colours are tokens (`map/map-tokens.css`, `next/theme/night.css`).

On a phone the eye is a little nearer, so that the table has the room the bar left.

## Checked

`e2e-next/room-on-a-phone.spec.ts`: at 390 and 360 px the bar's place and height are the same in nine moments and all of it can be pressed; the door one at a time, together, taken
back and put away; and at 1440, 1024, 390 and 360 px that each name is in sight, clear of the others and of what is said of her, with nothing behind it. Contrast was measured on
pictures of the three offices, with and without decor, by day and by night: on average 4.9 to 1 or more round every word; the least is Tomás and Inés beside her on dark wood by day,
where her light falls. Not checked: a real phone, a screen reader.

## Not done

At a desk the door is as it was. How it could be there was drawn and is for Luis to say (the small notice beside Join, that grows only if nobody answers).
