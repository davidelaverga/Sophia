# The room says what each thing does

> 2026-12-24 · Luis · mandate and design note · after [where-it-takes-me](where-it-takes-me.md) · the pilot only, local

One comes into the room of a project and knows what each control does without pressing it: above all who hears whom.

## What was found

Every control was listed with what it does. Out of the call there were ten and seven had no words; in it 24, and 20 had none. Two readers
who were told nothing went over them one by one, before anything was changed:

- Neither knew whether **Sophia was listening**. Her light is lit all the same, and the board said «The floor is open».
- Neither knew whether **the microphone or the camera** would be on after «Join the room», nor who would hear them. It was in a tip.
- Nobody knew what «Converse / Build», the chair, the corners, «Take the floor» or, on a phone, a sun and a small figure were.
- The bubble, the microphone, the camera, the screen, the face, the raised hand and the door out were known by their marks alone.

## What it is now

**Sophia has a card with her name, as everyone at the table has theirs** (`HerName.tsx`), and on it whether she hears anyone: «not
listening», «hears only you», «hears Marco, not you». It is true for whoever reads it: only the microphone of whoever has the floor
ever goes to her (`apps/media-bridge/src/exchange-state.ts`, `mayForwardAudio`).

**There is no floor on the pilot.** It was whom Sophia hears, so that is what it is called: «Let Sophia hear you», «Let Sophia hear
Marco». While she isn't in, having her in gives the floor too (migration 0013), so there is one press and not two. «End» is «Stop Sophia
for everyone».

**What a join would turn on is seen before it**, and changed there: «You'll join with», the microphone as it was left and the camera off,
as ever. Join says whom: «Join Lucía, Tomás and 1 more». Nothing else is turned on than before.

**What nobody knew by its mark has its name**, and what everybody knew stays a mark. On a phone, where a tip is never seen, each has its
name under it.

**The two lenses are there only with a design open**, as «Room» and «Design». With none the second one said only that there was none.

| | Before | Now |
|---|---|---|
| Out of the call, controls and those with no words | 10, 7 | 10, 1 |
| In the call, with five others | 24, 20 | 21, 12 |
| Out of the call on a phone | 10, 5 | 10, 2 |
| In the call on a phone | 18, 16 | 15, 7 |

What is left with no words in the call: the five people, the two arrows of the devices, the screen, the face, the hand, the small window
and the way to put the tip away.

## Tried on who doesn't know

Seven readers who were told nothing: two before, three after, and two more after what those three got wrong.

| They could say | Before (2) | After (3) | At last (2) |
|---|---|---|---|
| What would be on if they joined, and who would hear them | 0 | 3 | 2 |
| Whether Sophia was listening | 0 | 3 | 2 |
| Whether she heard them, once somebody else had asked her in | not asked | 0 | 2 |

«Listening to Marco» was read by all three as «maybe to me too»: it says «hears Marco, not you» since. «Mic on» before joining was read
as on already: it has «You'll join with» before it, and not the colour of what is live. They are models playing a reader, and not people.

## Left as it is

- **Nothing says what she keeps.** All five of the last ones asked whether what she hears is recorded or saved. What is true of that is for
  whoever knows it to say, and it isn't guessed here.
- Nothing says who asked her in: the service doesn't give it.
- While she hears somebody else there is no way for one to ask for her: whoever she hears has to pass her on.
- The small window's mark isn't known, and on a phone the board has nothing on it in the call.
- «Your personal space locked…» was read as a mistake by five of seven. They are Luis's words (2026-11-28), and stay until he says so.
- «Map» and «Brief», in the bar, are names nobody could tell the meaning of.
