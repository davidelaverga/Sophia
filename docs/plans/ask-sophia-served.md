# Ask Sophia in a new conversation, wherever conversations are served

> 2026-11-29 · Luis: «Ok eso es lo que quiero que se vea como el fixture y los que falta», then «The 4 Studio pieces».
> Studio only. One of four pieces the demo shows that the API already serves; the fourth (following a presenter's
> resync) is left: «Show everyone» needs `GET`/`PUT /rooms/{id}/focus`, which no route serves.

## Change

- `useAskSophia()` (`project-go.tsx`) offers the press under `CONVERSATIONS` (saved conversations served; the vision
  flag also sets it) instead of `VISION` alone. It opens Conversations' new-conversation form with the words; Start
  sends `POST /api/v1/projects/{id}/conversations`, as the form always did.
- Offered from Knowledge's and Search's empty answers, as before.
- A project whose conversations are off: the press lands on Conversations, which says «Conversations aren’t turned on
  for this project yet.», as a viewer's press already did. Not hidden beforehand: the setting is known only from the
  conversation list's read.

## Words now shown without the vision flag

Already in the code and the fixtures, never in a build without the flag: «Ask Sophia about “…”» (Knowledge and Search), and the new-conversation form already shown in Conversations. No new words.

## Checks

- `features/studio/ask-sophia-served.test.ts`: the press is gated on `CONVERSATIONS`, which the vision flag also sets.
- The browser checks written with the piece under the flag still hold (the fixture pages set it).

## Live (local stack, real API)

- Knowledge, «regional pricing» (nothing matches): «Ask Sophia about “regional pricing”» showed; pressed, Conversations
  opened its form with the question «regional pricing». Nothing was started.

## Measured

Measured on the local stack (`sophia-all-on`, main plus the three pieces, rehearsal runtime, real API), text against its
own background, CSS transitions finished first (a background tab leaves them halfway: a first light reading at 390 px
said 1.09 : 1 from a colour still on its way).

| Size     | Theme | Lowest (Knowledge's empty answer) | Overflow |
| -------- | ----- | --------------------------------- | -------- |
| 1280×800 | dark  | 4.95 : 1                          | 0        |
| 1280×800 | light | 5.01 : 1                          | 0        |
| 390×844  | dark  | 4.95 : 1                          | 0        |
| 390×844  | light | 5.01 : 1                          | 0        |

## Left

- Production shows it once the Studio is released (issue #588); nothing on the API changes.
