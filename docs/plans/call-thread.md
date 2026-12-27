# Nothing that goes on disappears

Luis, 2026-12-24, mandate 10: «se siente todo un flujo… si una persona decide presentar pantalla debería verse en el board de atrás… un modo
tradicional como Meet o Zoom… recuerda siempre los estados dinámicos». The words of it are in `evaluacion-2026-12-10/unido/mandato-10.md`.

Pilot only. Today's room is as it was: its stage, its dock and its tiles are the ones without `VITE_SOPHIA_MAP`.

## The idea

The room is one. Going from one section to another, or from one way of looking to another, changes where one looks from, and never what is going
on. Before this, one camera undid the table for everybody, a shared screen covered the board and left it empty, and going to another section
lost the screen without a word.

## The foot (`map/call/CallNow.tsx`, `voice/Ledge.tsx`)

- **The same three things everywhere, in the same order**: who is heard, what is shown to everyone, and what waits on this person; then their own
  microphone and Leave. In the room itself, in every section, and out of the project (`CallFoot`), which had none on the pilot's Home.
- **One thing is said at a time** (`now.ts`): who is heard; else who asks for a turn; else who came, left or stopped sharing; else how many there are.
- **It has a place of one size.** What comes and goes in it does so at its far end, so neither the microphone nor Leave moves under a hand
  because someone else spoke.
- **It is there in every frame of the way.** A section's chunk is here before one goes to it, and is drawn at once (`studio/at-once.tsx`): as a Suspense
  its foot was empty for a third of a second the first time. What the foot had already doesn't come in again (`data-goes-on`, and `last` in
  `CallNow.tsx`): only what changed does.
- **Who speaks is said where they can't be seen**: before the board, and among the faces, it comes out of the foot (`Out` in `CallNow.tsx`) where that has no
  room for it on its line; and with a window opened, whose that is and whether Sophia sees it, for the board's own words are under it.
- **The way back is always in the same place**: from any section, after who is heard, it is «See it» beside whose screen is shown, or «Back to the room».
- **Whether she hears anyone is said in every section** (`HerHere.tsx`), beside her light at the head of it, as under her light in the room.
- **On one line at every width** (`foot-fit.ts`): what is said twice gives way first, a step at a time, and the first step that fits is taken before
  anything is drawn. On a phone it is two lines.
- **What comes up while one is elsewhere** comes out of the foot, once: somebody begins to share, or asks for this person. That somebody asks
  is only known from a message that names them, or from their name in the captions, which there only are while Sophia hears someone. Nothing is
  guessed from a voice.

## What is shared (`map/call/OnTheWall.tsx`, `hang.ts`, `shown.ts`)

- **It goes from the seat of whoever shares it to the board**, and back to them when they stop. It is the call's own `<video>`, laid on the wall by its
  own transform: the room isn't drawn again for a frame of it, and it is as sharp as the browser has it.
- **Three ways of looking, each person's own** (`looks.ts`): from before the board; opened, with all of the window but the bar, the foot and a side for
  Sophia; or beside the board, while that says something else. The picture at the foot goes through the same three.
- **What the board had waits under it**, in a line that goes on being true, and has the board again when the screen ends (`Asks`, `set/look.ts`). What
  is being written isn't taken from under a hand: then the screen goes beside the board.
- **Two at once**: one has the board and the other hangs beside it; a press changes them.
- **Pointing** (`voice/point-signal.ts`): opened, a press on it points there for everyone, with an arrow whose tip is the place and whose it is off it, for nine seconds. It is a place on the picture
  and never what is there. Whoever shares sees it in the small window over their own (`PointsOver.tsx`).
- **Sophia is beside it, and her light is on it only while she sees it.** The board says which.
- **Leave for her to look outlives the screen** it was given for: it is for a person and a source, and nothing takes it back when they stop. So with
  nothing shown the foot says that she will see the next one, and how to take it back (`lookingText`). Whether it should end by itself is the owner's.
- **On a phone** the board has it alone, with whoever is in the call in a row under it; opened it turns a quarter and has the whole window.
- **A report shown to everyone** hangs there too.

## Cameras, and the faces

- **Whoever turns a camera on stays in their seat** (`SeatCamera.tsx`): the picture is where their figure was, and as large. Until there is one their
  figure stays; if no new picture comes for four seconds, it says that it stopped.
- **More people than seats** (`use-seated.ts`): whoever is heard takes the seat of who has been quiet for longest, and never this person's own. How many more
  there are is by the table, and a press sees everyone.
- **Faces** is the third stop of «Office, Clear» (`ModeSwitch.tsx`), in the call alone. Each person chooses it for themselves, it says that only their view
  changes, it is kept on their device, and it never comes by itself. As many as the stage has room for, each as large as they can be
  (`gridFor`). Everyone goes from their seat to their tile, and back (`faces-way.ts`).

## How each state is told

| | Where | What it says |
|---|---|---|
| Choosing what to share | out of the foot | Choose what to share. The others see only that |
| On its way | on the board | Marco’s window is on its way |
| Live | beside it | Marco is presenting · Sophia can’t see it |
| One's own, live | beside it | You’re presenting · Everyone here sees what you picked, and nothing else of yours |
| A weak connection | beside it, and the picture is paler | Marco’s connection is weak. This may be an older picture |
| Over | it goes back to them | Marco stopped sharing |
| The browser asks for the camera | out of the foot | Your browser is asking for your camera. Allow it, and the others see you |
| It comes on | by their name | a camera that breathes; read aloud, «camera coming on» |
| It stopped | on the picture | Picture stopped |
| Refused, or stopped by an admin | out of the foot | today's words (`room-view.ts`) |

## What it takes from a modest machine

The room is still while nobody moves in it, and a shared screen or a camera doesn't have it drawn again. With faces the room isn't drawn at all. A
video is never made smaller to save the room: LiveKit's adaptive stream asks for what each one is shown at, as it does today.

## What it asks of the backend

Nothing new is stored and no permission changes. Two packets go on the call's data channel, from members only, as a hand does: BACKEND_REQUESTS.md,
request 15.

## Copy

Approved by Luis, 2026-12-24: every word named in this note, with those of «Pointing», «Leave for her to look» and «How each state is told».
