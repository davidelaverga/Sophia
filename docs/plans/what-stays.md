# What stays of what one says to Sophia

Luis, 2026-12-24, mandate 7: «en cualquier momento sé qué guarda Sophia de mí, quién lo ve y cómo lo borro». It came from the readers
of the mandate before (`room-says.md`): all five of the last ones asked whether what she hears is recorded, and no screen said.

Pilot only. What is kept, and who reads it, is as it was: only what is said of it changes, and when it is asked.

## What is true (read in the code, 2026-12-24)

- **Neither the sound nor a transcript is kept by us.** Captions pass and are forgotten (`apps/media-bridge/src/captions.ts`), no words
  reach a log or the API (`room-session.ts`, its head), and nothing in the repository starts a recording.
- **Google holds some of it for a time.** Every session with her asks for resumption (`live-session.ts`, `sessionResumption`), for which
  Google's documentation says it keeps the session's state, sound and pictures too, for up to 24 hours. Its paid API logs prompts and
  answers for 55 days to look for abuse. Which of its plans production is on isn't in the repository.
- **She may keep notes, in her words,** only where the project lets her **and** the person said she may; nobody has until they say so
  (`db/migrations/0018`, `0019`). Every member reads them. Whoever said it, or an admin, can forget one, and its text goes for everyone.
- What one asks her to do stays as the task it is, and can be stopped and not deleted. A message can be withdrawn, and its words go.

## What it does

1. **Before.** The first time in a project that a press would let her hear someone, she asks there whether she may take notes from it.
   It is the question that was over the chat's bar, asked where it matters. Either answer lets her hear them; to leave it does nothing.
2. **While she hears.** Beside her name, «Notes on», «Notes off», or how many she took; and the board says that she took some.
3. **After.** The board says how many notes she took from what one said, or that she took none.
4. **At any time.** The same press beside her name opens what stays: the notes from this call, each with the way to forget it; whether she
   takes any, changed there; and that no sound stays.

5. **When she is passed to somebody.** Whoever she hears, or an admin, can pass her on to another member, who isn't asked
   (`transfer_input_floor`, 0013): she hears that one from then on. It is said to them under her name as it happens, with their microphone
   at hand. Nothing else is changed of it: whether they should be asked first is for Davide.

## Tried on who doesn't know

Six readers who were told nothing: two with the room as it was, two with this, and two more after what those stumbled on. They are models
playing a reader, and not people.

| They could say | Before (2) | After (4) |
|---|---|---|
| Whether what they say is recorded | 0 | 4 |
| What is left after the call, and who reads it | 0 | 4 |
| That another company gets what she hears | 0 | 4 |
| How to erase it | 0 | 4 |
| What would be kept, before letting her hear them | 0 | 4 |

What changed for it: the words of a note were on the board, and two of two were frightened by that; «Forget» was asked twice whether it
erases, and is «Erase» on the pilot; «Let Sophia hear…» was there while she heard them already, and says «someone else».

## Decided

- The notes counted are the ones from the conversations in which she heard this person, in this call or the one just over: by the
  conversation's id, and not by any clock.
- With the choice not recorded she doesn't hear them: the card stays, and says so.
- Until the brief was read nothing is said of the notes, and a press lets her hear them as it did: with nothing said she takes none.
- The words of a note are never on the board: whoever read them there couldn't tell who else did.
- With video her name is at the top of the stage. The word «floor» was still on the tiles, the chat and the refusals: it is gone there
  too (`voice/floor-words.ts`).

## Left as it is

- How long Google holds it is said as «for a time», since the plan isn't known here. That is for Davide, with the rest of what isn't in
  the code: LiveKit's own settings, how long backups hold what was erased, and whether a file or a task should be deletable.
- A note from what somebody else says of a person isn't among theirs, and only whoever said it, or an admin, can erase it. All four of the
  last readers asked for that.
- Who «everyone in this project» is isn't said there: it is one press away, in People.
- The privacy notice isn't touched. It says that who joined a call is kept, and nothing found here keeps that of members; and it doesn't say
  that Google may hold what she hears, nor that files can't be deleted.
