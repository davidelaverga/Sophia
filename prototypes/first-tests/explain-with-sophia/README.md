# Sophia explains

A small test page for your own computer. You ask about something, Sophia writes a page, checks each part of it, and talks you through it while she moves its controls. You can interrupt her and ask for changes. It is not part of the product.

## Start it

You need Node 22 or later, Chrome, a microphone, and an OpenAI key. Nothing has to be installed.

1. Open a terminal in this folder.
2. Put your key in `OPENAI_API_KEY` for this terminal.
3. Run `node server.mjs`.
4. Open http://localhost:4752 in Chrome and press **Start talking**.

Spending stops at $4 each time it is started. For another limit, run `LIMIT=1 node server.mjs`. The running total shows in the terminal.

## Things to try

- "Why does the moon change shape?" Then: "Why is there no eclipse every month?"
- "What makes a building Art Nouveau?" This one needs real photos.
- "Why does sourdough rise?"
- "What does saving 200 a month become?" Then: "And 300?" or "What does inflation do to it?"
- Interrupt her in the middle of a line. Say "wait", and later "go on".

You can type instead of talking.

## How it works

- The page is written in the language of Open Intelligent UI, with its own instructions and building blocks. Sophia's lines are written between the parts.
- Each part with a drawing, a chart or photos is looked at once it is written. What is faulty is repaired once and looked at again. If it is still faulty, Sophia is told so before she speaks about it.
- For each photo, up to eight are found on Wikipedia and Wikimedia Commons, and one is chosen by looking at them. If none fits, an everyday scene is drawn and marked "Drawn by Sophia". A real place, person or work is never drawn; its place is left out.
- Sophia sees only the part of the page that is on your screen, with your pointer. Never your screen or camera. **What Sophia sees** shows it.

When a call ends, the words, the times and the page are saved in `sessions/` in this folder. The sound is not saved. Photos and drawings are kept in `pictures/`.

## Tested so far

The six questions and three follow-ups with typed words and the real model; the walk-through, interruption, pause and going on with a stand-in voice. Not tested yet: the real voice, and the photo search from a home connection.

## Built from

`page.js`, `page.css` and `repo-prompt.txt` are built with `build.mjs` from `src/` and [thesysdev/open-intelligent-ui](https://github.com/thesysdev/open-intelligent-ui) at 068982d, with modern-screenshot 4.7.0. Both keep their own licences.
