# Chat with Sophia says it joins the room

> 2026-11-28 · Luis: «Chat with Sophia», then «A, with those words». The rest of P1-2 of the independent evaluation
> (`evaluacion-2026-11-22/evaluacion-independiente.md`), with P2-5. Studio only; no API change. New words, Luis's.

## Seen (fixtures, on main 0d5a85222)

- Out of the call, the chat's way in said «Chat with Sophia». Pressing it joins the room in text mode: the others see
  this person in the call, and nothing said so before the press.
- A typed chat with Sophia can't happen outside the call: her words travel on the room's data channel, and the API
  has no route for them. The project's conversations are behind the vision flag. So the words change, not the act.
- «Write to Sophia», the first step's press on a new project's stage, opens the chat; its bar writes to the room
  until Sophia's conversation is open (P2-5).

## Change

Of three directions drawn over the chat's foot (say it on the button; ask first; tell after joining), Luis chose the
first, with its words:

- **Out of the call** (not live, not reconnecting): the button says «Join in text to chat with Sophia», and a line under
  it, read with it (`aria-describedby`), «Others see you in the room. Your microphone stays off.»
- **In the call**: nothing to join. It keeps «Chat with Sophia», with no line.
- While it starts: «Connecting to Sophia…», the line kept out of the call.
- The words are one pure function, `chatStartWords` (`chat-view.ts`), with tests.
- «Write to Sophia» keeps its name and its act: it opens the chat, where the button and its line now say what comes.

The line is true with #572 too: a text join leaves the microphone off, and since #572 it isn't opened to listen
either.

## Measured (fixtures, after)

| Theme | Size       | Button       | Line                       | Line contrast |
| ----- | ---------- | ------------ | -------------------------- | ------------- |
| Dark  | 1280 × 800 | 347 × 48, fits | 343 × 16, one line, 6 px under | 4.97 : 1  |
| Dark  | 390 × 844  | 358 × 52, fits | 354 × 16, one line         | 4.97 : 1      |
| Light | 1280 × 800 | 347 × 48, fits | 343 × 16, one line         | 5.06 : 1      |
| Light | 390 × 844  | 358 × 52, fits | 354 × 16, one line         | 5.06 : 1      |

The message bar stays in view in all four. In the call (`?call=on`): «Chat with Sophia», no line, no description.

## Checks

- `chat-view.test.ts`: the words out of the call, in it, and while starting.
- `first-step.spec.ts`: Write to Sophia → «Join in text to chat with Sophia», described by its line.
- `room-discussion.spec.ts`: in the call, «Chat with Sophia» exactly, and no line.
- Specs that pressed the way in from rest or after a lost call name its new words (`room.spec.ts`,
  `room-discussion.spec.ts`). CI is the record (the Playwright guard refuses while Opera is open).
