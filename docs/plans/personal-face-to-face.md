# Personal, face to face

> 2026-12-25 · Luis · «el área personal con Sophia… 1 on 1… dinámico, fluido, interactivo, clean. No utilices el office room… el usuario siempre
> debe saber qué está sucediendo y si no sucedió por qué» · chosen over a prototype of three ways, and asked for «1 to 1 al prototipo» · pilot only, local

One is with Sophia, and one thing at a time. What was said before is behind it, whole, a press away. All of it is one canvas: the same pieces go from
one place to another, and nothing is cut.

## What it is

1. **Now.** Her light, what she is doing by her name, what was said last and what it answers. Nothing else is there but the field and what is put away
   behind it.
2. **Something is open.** It takes the middle; she and what is said stand at its left, and what can be done with it at its right: its versions, who left each
   and what changed, copy, save, close. On a phone it is above, and all of that under it.
3. **Everything we've said.** A press, or the wheel up: the same pieces in one page, in the order they came, with what was made where it was made. Down past its
   end, or «Back to now», and they come back. Find is here, and goes to what it finds. From four days on, the days are gone to by their name.
4. **What she is doing is beside her name**, with for how long; and where something couldn't be done, why, and the ways on. Her name pressed says what has
   happened. A written reply that failed is said once, in its own row.
5. **Notes are a paper behind the field.** Open, it is the notes themselves.
6. **From Home it is one take**: her light goes from where it was there to the middle, and the rest of Home makes way. Back, it goes to where Home has it.
7. **With less motion** each piece is where it goes at once.

## What is real, and what is simulated

| | In the app | On the fixture page |
| --- | --- | --- |
| The written talk, her replies, failures, Ask again, Find, earlier days, drafts, offline | the API's, as everywhere | simulated answers (`fx=map,self`, with `slow`, `fails`, `long`, `notes`, `new`) |
| Notes: keep, forget, carry | the API's | the same writes, kept by the page |
| Her voice: Talk, Mute me, End talk, Cut in | not there: no button | `fx=map,self=tonight` or `self=first` |
| What she makes: the letter, the weekend, the picture, the card, the list | not there: nothing hints at it | the same |

What they need is asked in `BACKEND_REQUESTS.md`, 17 and 18. The app has a place for whoever tells it of them (`next/self/director.ts`), and nobody is
in it.

## How

- `features/personal/PersonalSpace.tsx` has the reads, the writes, the field and the notes, as before, and hands them to be seen (`face/self-props.ts`).
  `face/use-face.ts` reads the pilot's page by itself; where that can't be read, the talk is seen as it is without the pilot.
- `next/self/SelfSpace.tsx`: what there is. `views.ts`: where each piece stands, measured and not moved. `stage.ts`: one frame that moves all of them on springs,
  her light too (`orb.ts`). `use-stage.ts` joins the two.
- `next/self/store.ts` and `acts.ts`: what goes on besides what is served. It is of one person and one epoch: emptied, or with another person, nothing of it is left.
- `next/self/things/`: what she makes, each drawing itself and keeping its versions (`types.ts`).
- `next/self/self.css`, `things/things.css`, `next/theme/self.css` (values), `next/room-look/face.css` (the frame round it).
- Leaving the place ends the talk: she hears nobody who isn't there.
- Without the pilot, Personal is as it was: every way in asks `VITE_SOPHIA_MAP === '1' && NEXT`.

## Checked

`e2e-next/personal-face.spec.ts` (what is served) and `e2e-next/personal-evening.spec.ts` (the evening), at 1440, 1280, 1024 and 390; unit tests beside each
pure file; the four things compared with the prototype's own, picture by picture. Not checked: a real phone, a screen reader, a modest graphics card, a real voice.
