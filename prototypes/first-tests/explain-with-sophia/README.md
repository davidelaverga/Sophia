# Sophia explains

A small test page for your own computer. You ask about something, Sophia writes a page, checks each part of it, and talks you through it while she moves its controls. You can interrupt her and ask for changes. It is not part of the product.

## Start it

You need Node 22 or later, Chrome, a microphone, and an OpenAI key. Nothing has to be installed.

1. Open a terminal in this folder.
2. Put your key in `OPENAI_API_KEY` for this terminal.
3. Run `node server.mjs`.
4. Open http://localhost:4752 in Chrome and press **Start talking**.

Spending stops at $2.80 each time it is started. For another limit, run `LIMIT=1 node server.mjs`. The running total shows in the terminal.

## Things to try

- "Why does the moon change shape?" Then: "Why is there no eclipse every month?"
- "What makes a building Art Nouveau?" This one needs real photos.
- "Why does sourdough rise?"
- "What does saving 200 a month become?" Then: "And 300?" or "What does inflation do to it?"
- "Explain the architecture of the Omi repository in technical detail, with a diagram." Then: "What do Plaud and Omi look like?"
- "How does the heart pump blood?" When she offers to go deeper: "yes", or "yes, but the valves first".
- Interrupt her in the middle of a line. Say "wait", and later "go on".

You can type instead of talking.

## How it works

- The page is written in the language of Open Intelligent UI, with its own instructions and building blocks. Sophia's lines are written between the parts.
- Each part with a drawing, a chart or photos is looked at once it is written. What is faulty is repaired, up to twice, and looked at again. If it is still faulty, Sophia is told so before she speaks about it.
- For each photo, up to eight are found on Wikipedia and Wikimedia Commons, then on the open web, and one is chosen by looking at them. If none fits, an everyday scene is drawn and marked "Drawn by Sophia". A real place, person or work is never drawn; its place is left out.
- Sophia sees only the part of the page that is on your screen, with your pointer. Never your screen or camera. **What Sophia sees** shows it.

When a call ends, the words, the times and the page are saved in `sessions/` in this folder. The sound is not saved. Photos and drawings are kept in `pictures/`.

## Which model does what

| Job | Model |
|---|---|
| Writes the page and Sophia's lines | GPT-6.3 Astra |
| Reads the sources, looks at each part, repairs it, judges photos | GPT-6.2 Sol |
| Finds photos on the web | GPT-6.1 Terra |
| Works out what the person wants | GPT-6 Luna through OpenAI's Decisions |
| Speaks and listens | GPT-Live 1.2 |
| Draws everyday scenes | GPT Image 2.6 Flare |

## How it answers

- The first answer is an overview of the whole topic. Then Sophia offers to go deeper and names the part she would start with. Each yes adds one part, on a page of its own with the same mix of words and visuals, and ends with the next offer. The person can pick another part, name one of their own, ask something in between, or say no.
- The parts stand under the overview in the list on the left; those not explained yet are pale and can be pressed. Nothing is written before the yes, so a part nobody wants costs nothing.
- Every explanation stays. A new subject is added below, small wishes change the one they belong to, and the list on the left goes back to any of them.
- Words and visuals take turns: a short text, a diagram, a short text, an interactive figure, a short text. At most one diagram for each answer, and one or two figures the person can play with. Everyday questions start with the figure.
- For products, projects and recent things the sources are read first and listed under the explanation. The diagram rules follow [diagram-design](https://github.com/cathrynlavery/diagram-design) (MIT).
- Photos that Wikimedia does not have are searched on the open web, looked at in the same way and shown with their source.
- A part is only checked once everything it uses has been written, and a repair changes only the wrong pieces.

## Tested so far

With the real models and typed words: the Omi architecture, Raft, moon, savings, heart, violin and sky questions, with follow-ups and a change; going deeper on the heart and on Omi. Understanding what is wanted: 79 written requests, ten of them from a real call, 24 of them about the offer to go deeper. With a stand-in: pausing, interrupting, going on, a change while she writes, several explanations, going back. Not tested yet: this version with the real voice, and showing photos from the web.

## Built from

`page.js`, `page.css` and `repo-prompt.txt` are built with `build.mjs` from `src/` and [thesysdev/open-intelligent-ui](https://github.com/thesysdev/open-intelligent-ui) at 068982d, with modern-screenshot 4.7.0. Both keep their own licences.
