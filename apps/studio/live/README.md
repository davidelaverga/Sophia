# The live letter

The person's own space (`src/next/self/`) with the real Sophia in place of the simulated evening: you talk or write with her, and she writes a
letter, a message or a card with your own words. It is a test on one's own computer. Nothing of it is part of the Studio's build, of its API or of
the required checks.

## Start it

```bash
cd apps/studio
pnpm exec vite build --config vite.live.config.ts   # puts the page into live/page
OPENAI_API_KEY=... node live/server.mjs             # then open http://127.0.0.1:4762
```

On a Mac, `start.command` asks for the key in a hidden window and opens the page. The key stays in the running program.

- `LIMIT` is what it may spend each time it is started, in dollars (3 if nothing is said).
- What was said and written is kept as text in `live/runs/` after a talk, with no sound. The folder is not committed.

## Try

- "I want to write to my sister. We haven't really talked since August." Tell her two or three things, and say yes when she offers.
- What is in your own words is marked. A thought of hers is marked as her idea, and she asks whether it may stay.
- "Put the apology at the end", "make it a bit warmer", "I liked it better before". Or press a line and change it by hand.
- Cut in while she speaks, mute yourself, or press "That's not what I said" and correct the words.
- Ask for something that isn't here yet, such as a train. She says so.

## What does what

| File                                                        | What it does                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `server.mjs`                                                | Serves the page to this computer only, holds the key, counts what is spent                       |
| `ask.mjs`                                                   | Every question to a model: what was meant, the letter, a change, an answer in writing, the voice |
| `words.mjs`                                                 | Checks whose words are whose, so that nothing is marked as said that wasn't                      |
| `../fixtures/live-self.ts`                                  | Who speaks, what is done for what is meant, what is said when something fails                    |
| `../fixtures/live-voice.ts`, `live-lines.ts`                | The talk itself, and its words as they grow                                                      |
| `../fixtures/live-letter.ts`                                | The letter: written, changed a part at a time, put back                                          |
| `test/words.test.mjs`                                       | `node --test test/words.test.mjs`                                                                |
| `test/sentences.live.mjs` (needs a key, less than one cent) | Natural sentences, and what should be understood by each                                         |

The talk works with OpenAI's live voice here. Which models the product uses is not decided by this test.
