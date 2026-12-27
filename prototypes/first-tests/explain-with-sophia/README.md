# Sophia explains

A small test page for your own computer. You ask about something, Sophia writes a page, checks each part of it, and talks you through it while she moves its controls. You can interrupt her and ask for changes. It is not part of the product.

## Start it

You need Node 22 or later, Chrome, a microphone, and an OpenAI key. Nothing has to be installed.

1. Open a terminal in this folder.
2. Put your key in `OPENAI_API_KEY` for this terminal.
3. Run `node server.mjs`.
4. Open http://localhost:4752 in Chrome and press **Start talking**.

Spending stops at $6 each time it is started. For another limit, run `LIMIT=1 node server.mjs`. The running total shows in the terminal.

## Things to try

- "Why does the moon change shape?" Then: "Why is there no eclipse every month?"
- "What makes a building Art Nouveau?" This one needs real photos.
- "Why does sourdough rise?"
- "What does saving 200 a month become?" Then: "And 300?" or "What does inflation do to it?"
- "Explain the architecture of the Omi repository in technical detail, with a diagram." Then: "What do Plaud and Omi look like?"
- Interrupt her in the middle of a line. Say "wait", and later "go on".

You can type instead of talking.

## How it works

- The page is written in the language of Open Intelligent UI, with its own instructions and building blocks. Sophia's lines are written between the parts.
- Each part with a drawing, a chart or photos is looked at once it is written. What is faulty is repaired once and looked at again. If it is still faulty, Sophia is told so before she speaks about it.
- For each photo, up to eight are found on Wikipedia and Wikimedia Commons, then on the open web, and one is chosen by looking at them. If none fits, an everyday scene is drawn and marked "Drawn by Sophia". A real place, person or work is never drawn; its place is left out.
- Sophia sees only the part of the page that is on your screen, with your pointer. Never your screen or camera. **What Sophia sees** shows it.

When a call ends, the words, the times and the page are saved in `sessions/` in this folder. The sound is not saved. Photos and drawings are kept in `pictures/`.

## New in the second version

- Every explanation stays. A new subject is added below, small wishes change the one they belong to, and the list on the left goes back to any of them.
- For products, projects and recent things Sophia first reads two to four pages and lists them under the explanation.
- Technical questions get a deep explanation with one real diagram, drawn after rules taken from [diagram-design](https://github.com/cathrynlavery/diagram-design) (MIT).
- Photos that Wikimedia does not have are searched on the open web, looked at in the same way and shown with their source.
- A part is only checked once everything it uses has been written, and a change waits until the page is finished.

## Tested so far

With the real model and typed words: the Omi architecture question, twice; the earlier six questions with the first version. The photo search found real product photos, but choosing and showing them was not tried. With a stand-in: pausing, interrupting, going on, a change while she writes, several explanations, going back. Not tested yet: this version with the real voice.

## Built from

`page.js`, `page.css` and `repo-prompt.txt` are built with `build.mjs` from `src/` and [thesysdev/open-intelligent-ui](https://github.com/thesysdev/open-intelligent-ui) at 068982d, with modern-screenshot 4.7.0. Both keep their own licences.
