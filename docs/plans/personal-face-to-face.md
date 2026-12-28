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
| The written talk, her replies, failures, Ask again, what goes by itself once back, Find, earlier days, drafts, offline | the API's, as everywhere | simulated answers (`fx=map,self`, with `slow`, `fails`, `long`, `notes`, `new`) |
| Notes: keep, forget, carry | the API's | the same writes, kept by the page |
| Her voice: Talk, Mute me, Hang up, Cut in | not there: no button | `fx=map,self=tonight` or `self=first` |
| What she makes: the letter, the weekend, the picture, the card, the list | not there: nothing hints at it | the same |

What they need is asked in `BACKEND_REQUESTS.md`, 17 and 18. The app has a place for whoever tells it of them (`next/self/director.ts`), and nobody is
in it.

## What can happen

One always knows three things without looking for them: whose turn it is, whether what was said got to her, and, where something is wrong, on whose side. It is
seen first, said in a few words, and heard in a talk aloud. Nothing is put on the page for it: it is told by what is there already, her light, one's own words
and one's microphone (a line drawn between the two was tried, and took from the page what it is good for).

- **Where it is wrong is where it is seen.** What is the person's (a microphone, a session that ended): she is as well as ever, and it is their end that changes.
  Between the two: she is far, small and pale, and comes nearer each time the page really tries again. Hers: she is here, and pale.
- **One's words say whether she has them.** On their way they are half the way up, with the arrow they were sent with; with her they are by her, and it is a tick;
  not sent, they are back in the box, which is marked.
- **A sentence of eight words at most**, six more only where without them one would doubt, and one button, where one is needed. Where there is nothing to press, it
  says what comes next. «Why?» has the rest, for whoever asks, and whoever hears the page has all of it.

`features/personal/face/told.ts` is that one rule. Its tests fail if two moments that ask for different things look the same, if one says too much, or if
one leaves out why.

| What happens | What is seen | What is said | What can be done |
| --- | --- | --- | --- |
| It is on its way | the words half the way up, ↑ | Sending to Sophia; from 10 s, that she hasn't got it yet | Stop sending |
| She has it | the words by her, ✓ | is thinking; from 20 s, still thinking | Notify me when she answers |
| It was refused | the words back in the box; she is pale | didn't get your message | Send it again |
| The connection broke | the same | may not have got it; she'll only get it once | Send it again |
| Changed after that | the same | that she may get both, for it is another message | the field's own Send |
| It got there, and its answer was lost | it is in the talk, once, and the box is free | nothing | |
| The session ended | the words in the box, and she is as ever | Not sent: you've been signed out | Copy my words and sign in; once in, the field asks for them |
| The server goes while she answers | she is far; the words by her, ✓ | Connection lost, but Sophia has your message | Reconnect now; it is tried every 5 s |
| No connection | she is far | You're offline, and that she has it where she does | Send it when I'm back: once, by itself, only those very words, while the page is open |
| The talk can't be opened | she is far | Couldn't open your conversation. Nothing is lost. | Try now; it is tried every 10 s |
| She can't answer here | she is pale, and the field shut | can't answer right now | Check again |
| She couldn't answer one | said under it, as everywhere | | Ask again |

A talk aloud, simulated. She says it herself where she can, for one may not be looking; and where she can't, a soft low note does, far under her voice (`next/self/sounds.ts`): joined,
gone, muted, unplugged, broken off.

| What happens | What is seen | What is heard | What can be done |
| --- | --- | --- | --- |
| One speaks; she does | the microphone swells, and the sound goes by in one's colour; in hers | both | Cut in |
| Muted | the microphone is what unmutes, by its name | it is let go | Unmute me |
| The microphone is unplugged | its ring is red, and what was heard stays | it falls; back, «There you are. Go on, I have what you said so far.» | nothing, plugged in again; or another microphone, or write |
| The browser blocks it | where it is allowed, drawn | | Try again, or write |
| Nothing is heard | she listens | «I can't hear you yet. Is it the right microphone?» | another microphone, or write |
| The connection is weak; gone | her light comes and goes; she is far | it breaks; back, «You're back. I have everything you said.», and what was cut is said again | nothing |
| She isn't sure of a word | that word is marked | «Did you say “write”, or “ride”?» | either, by a press |
| She heard wrong | any word of it can be pressed, and changed there | | Done, Cancel |

**What she makes** goes wrong in as many ways, and the same way whatever it is (simulated, `fixtures/self-fails.ts`). What there is of it is never lost, she stands where
it broke off, and there is always a way on.

| What happens | What is said | What can be done |
| --- | --- | --- |
| She can't begin it | couldn't start it; nothing you told her is lost | Try again, Not now; nothing is left behind |
| It breaks off halfway | couldn't finish it; what's written is kept | Go on from there, Leave it for now |
| And again | couldn't finish it this time either | Finish it later: she does it by herself, and says when it is there. Try once more |
| It takes long (7 s) | is still at it; you can do something else meanwhile | Stop |
| It is stopped | stopped: you asked her to | Go on, or leave it |
| It can't be changed, or joined to another | it's just as it was; both are | Try again, Leave it |
| It can't be saved | it's only on this page for now | Save it again; until then it isn't shown as one that is kept |
| No more today | can't make more today; you can go on talking to her | |
| It is thrown away | that it was | Bring it back |
| One comes back to one that was left | Unfinished, Being finished or Not saved, by its name | Go on with it, Throw it away, Save it again |
| One is at Home meanwhile | what she is at, that it's ready, or that she couldn't | its own piece, which leads there |

**What she feels** is seen in her light (`next/self/feels.ts`): thirteen feelings, each with its colours, its breath and, where something happens to her, a gesture. They are made in one
space of colour (OKLCH), so none is louder than another, and what runs through her is near what she is. Each comes over her from where it happens: red from
below, where the person is, when a microphone is lost; and with no connection her colour leaves her from the edge in. The page's own light has her colour too. It is never
the only thing that says it.

**What is by her name turns into what comes next** (`next/self/turns.ts`): a word that is still there goes to its new place, one that isn't goes out where it was, and a new one comes
once there is room for it. What is pressed as an answer goes from the button to where it is what one said.

## Their taste

How the person likes what is made for them: on what paper, in what writing (`next/self/taste.ts`). Simulated, and kept no longer than the page (`fx=map,self=taste`,
`fixtures/self-taste.ts`). It is where she starts from, and never a rule.

- **They choose, and don't explain.** The first time she makes something she shows it two ways, with their own words in both, and asks which to use from now on. «Either is fine» is an
  answer, and keeps nothing.
- **What comes next is so from its first moment**, and the page takes some of its paper, as it does of any artifact (one-table.md).
- **Any one thing can be another way**, from beside it. Once they are done with it she asks, once, whether it is just for this one or for new things too. What is kept is what is seen as the
  answer is pressed. What was made already stays as it is.
- **It is seen.** «Your taste» is a paper among theirs, made as they like: what is known, from where, to change or to forget, and to have back. With nothing known there is no such paper.
- **She adds nothing by herself**, and says who sees it.
- **Not here:** a brand, which is a team's and not a person's, and belongs to its projects; a picture, a logo or a page given as an example; and how things are worded.

**Not there when she answers.** Her answer is waited for anywhere in the app (`face/Watch.ts`). Home says she thinks, that she answered, that she couldn't, and what was
left unsent. The tab's name says it came. A notification, to whoever asked for it on that browser, says only that she did, never what. Back in the space, when
she answered is by her name. What was seen last is one number, kept on the device by account (`face/answered.ts`).

**What stays with the server** (`BACKEND_REQUESTS.md`): being told with the browser closed.

## Whatever the window, the words and the moment

What is out of the ordinary has the same rules as what isn't: nothing lies on anything, nothing is out of reach, and there is always a way on (`e2e-next/personal-edges.spec.ts`).

- **A low window** (a phone on its side, a page seen twice as large) gives its room to what is said and asked. What one said oneself isn't repeated over its answer, two ways to have one thing stand beside
  the question and not under it, and what can be done with what is open rolls where it is.
- **What is said has the room there is.** Of what one said, the first lines, and all of it a press away; what she says rolls where it is. A word that never ends is broken, and what is written from the
  right is told in its own order.
- **What is put away can be more than there is room for.** Those that are read are seen, and «7 more» has all of them come out over the canvas, to press one.
- **What is spoken of comes up.** A paper whose name is said, or is being written, is a little higher than the others, and is among those that are seen (`next/self/named.ts`). It is by the words
  themselves, on this device: nothing is asked of a model for it.
- **What can be pressed can be said.** «Peach, please» is an answer, as its button is; «yes» isn't one to «which?».
- **Left in the middle**, by another request, another place or no connection, what she asked is there on coming back or is put away as it was. Nothing is left hanging.
- **On the way Home she is there all along.** Home takes a moment to have its pieces: until then she stays where she was, on the same ground, and they come out of her light (`features/personal/face/from-home.ts`).
  Only where Home was asked for: nothing of Personal stays over another place, a closed padlock or a sign-out.
- **By the keyboard alone**, what she asks is the next key after what she said, what is put away takes no keys behind the field, and the focus isn't lost with a button that goes.
- **Six sizes and three weights** of letter, and what she says large by the window, in `theme/self.css`.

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

`e2e-next/personal-face.spec.ts` (what is served), `e2e-next/personal-known.spec.ts` (each way a message can fail, provoked), `e2e-next/personal-making.spec.ts` (each way what she makes can), `e2e-next/personal-taste.spec.ts` (how they like it) and `e2e-next/personal-evening.spec.ts` (the evening), at 1440, 1280, 1024 and 390; unit tests beside each
pure file; the four things compared with the prototype's own, picture by picture. Not checked: a real phone, a screen reader, a modest graphics card, a real voice.
