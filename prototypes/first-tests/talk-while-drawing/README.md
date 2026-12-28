# Talk with Sophia while she draws

A small test page for your own computer. You speak, Sophia answers, and pictures are drawn while you both talk. It is not part of the product.

## Start it

You need Node 22 or later, a microphone, and an OpenAI key.

1. Open a terminal in this folder.
2. Put your key in `OPENAI_API_KEY` for this terminal.
3. Run `node server.mjs`.
4. Open http://localhost:4747 in Chrome and press **Start talking**.

Spending stops at $2. For another limit, run `LIMIT=1 node server.mjs`. The running total shows in the terminal.

## Things to try

- "This page needs a picture. Something calm." While she draws: "And please, no beach."
- Pick a draft, then say "make this part warmer" with nothing selected. She should ask which part.
- Tap a part and ask again. Keep talking while it changes.
- "Keep it."

You can type instead of talking.

## What to notice

- Does she keep talking naturally while the pictures are drawn?
- Does she ever say something is ready before it is?
- Does she interrupt you when a picture finishes?

"What happened, and when" at the foot of the page lists the times. When a call ends, the words and times are saved in `sessions/` in this folder. The sound is not saved.

## What is not tested yet

The spoken part. OpenAI accepted the voice session, but the machine this was built on could not carry the sound. Everything else was run with typed words.
