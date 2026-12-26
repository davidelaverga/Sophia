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

## What can happen

One always knows three things without looking for them: what goes on, whether what was sent is with her, and what can be done. All of it is said in one place, by
her name, and never that she is here while something isn't as it was asked (`features/personal/face/told.ts`, one rule with its tests).

| What happens | What is said | What is kept | What can be done |
| --- | --- | --- | --- |
| It is on its way | is getting your message, and from 3 s for how long; from 10 s, that she hasn't got it yet | its words, on the device | Stop sending |
| It was refused | didn't get your message | its words, back in the box | Send it again |
| The connection broke | may not have got your message | the same, under the same key: she won't get it twice | Send it again |
| Changed after that | that she may get both, for it is another message | | Send it again |
| It got there, and its answer was lost | nothing: it is seen to be in the talk, once, and the box is free | | |
| The session ended | didn't get your message; one was signed out | its words go along, copied | Copy my words and sign in |
| She takes long (20 s) | is thinking, for how long, and that one needn't wait here | the answer is made all the same | Notify me when she answers |
| The server goes while she answers | has your message; the connection was lost | it is asked again every 5 s | Check now |
| No connection | can't be reached, or has your message where she does | what is written waits in the box | |
| The talk can't be opened | couldn't open your conversation; all of it is safe | it is asked again every 10 s | Try again |
| She can't answer here | can't answer here right now, and that nothing new would be kept | what was said, and the notes | Check again |
| She couldn't answer one | said under it, as everywhere | the message | Ask again |
| Aloud, simulated: no microphone, unplugged, muted, silent, weak connection, heard wrong | each apart; the bar says «Not hearing you» while she doesn't | the last she heard | Keep talking, Write instead, or put right what she heard, where it is |

**Not there when she answers.** Her answer is waited for anywhere in the app (`face/Watch.ts`). Home says she thinks, that she answered, that she couldn't, and what was
left unsent. The tab's name says it came. A notification, to whoever asked for it on that browser, says only that she did, never what. Back in the space, when
she answered is by her name. What was seen last is one number, kept on the device by account (`face/answered.ts`).

**What stays with the server** (`BACKEND_REQUESTS.md`): being told with the browser closed.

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

`e2e-next/personal-face.spec.ts` (what is served), `e2e-next/personal-known.spec.ts` (each way it can fail, provoked) and `e2e-next/personal-evening.spec.ts` (the evening), at 1440, 1280, 1024 and 390; unit tests beside each
pure file; the four things compared with the prototype's own, picture by picture. Not checked: a real phone, a screen reader, a modest graphics card, a real voice.
