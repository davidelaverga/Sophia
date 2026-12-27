# One project, from exploring to building

A local test in Luis's room: talk, look things up, explain, design, try a prototype and prepare it for building, in one conversation and one project. It runs only on this computer.
The room, the people and the project in it are simulated. The pictures of the room are drawn after Luis's videos, which are still in progress.

## Start
1. Double-click `start.command`. If the Mac refuses, run `bash start.command` in the Terminal.
2. Type the OpenAI key in the hidden window. It stays in the running program and is not saved.
3. Chrome opens http://localhost:4758. Press **Talk with Sophia** and allow the microphone.

Node 22 or later and Google Chrome are needed. Spending stops at $5. For another limit: `LIMIT=2 bash start.command`.

## Try it
Talk as you would with a colleague, in any order. Nothing has to be pressed first. For example:
- "What do you think about agents that use a browser?" You only talk. Nothing appears on the board.
- "Who has the best one at the moment?" She looks it up on the web and answers.
- "Show me one design direction for a shared browser." Or three. If you do not say how many, she asks.
- "Build me a prototype of that." It is built directly.
- "Look at this repository" with a link, then: "Remake the prototype with these learnings."
- "What changed from before?"
- "I would like a thorough report on how others solve this, while we go on here."
- "I like it. Prepare it for Claude Code."

Links, documents, pictures and code go into **Bring something**, into the line at the bottom, or are dropped on the page.

## How it works
- **Who does it** is decided from every sentence: only talk, a quick look on the web, work on the board, a specialist in the background, or a package for a coding tool. When it is unclear, she asks one short question. When she is unsure between talking and making, she talks.
- **Designs** are paintings (about 30 seconds): one, or as many as you ask for. They are for exploring. A prototype does not need one.
- **Prototypes** begin with their flow, which is on the board in under a minute. Then the page is written, and every way through it is pressed. What does not work is repaired. "Remake it" makes a new version of the same prototype, and the version before stays.
- **The memory of the project** (its goal, what you decided, what was learned, what you still want to look at) goes into every next step. A learning only counts as built in after it was looked for on the page.
- **Project** at the bottom right shows everything: designs, prototypes with their versions, explanations, reports, packages, conversations and sources. A line of a conversation opens what it made.
- **The specialist** is a stand-in here, a model with web search. This page is not connected to the real ones.
- **The package** is a folder in `packages/` with the task, the prototype, its flow, pictures of every state and the look. Nothing is sent anywhere.
- **Explanations** begin with an overview and go deeper part by part. Under each stands what was really read.

| Job | Model |
| --- | --- |
| Voice, and seeing the board | GPT-Live 1.2 |
| What is meant | GPT-6 Luna through the Decisions API |
| Painted directions and changes in them | GPT Image 2.6 Sunburst |
| Writing prototypes, pages and explanations | GPT-6.3 Astra |
| Brief, flow, memory, reading, reports, packages, changes and repairs | GPT-6.2 Sol |
| Checking the brief, choosing what to open | GPT-6 Luna |

## Known limits
- The place behind a page is one still picture. People in it do not move, and there is no phone version.
- Pages do not keep anything: a sign-in or a sent message is played out.
- Only the last project is kept, in `runs/last.json`. After a reload, press **Go on where you stopped**.
- What a prototype does with the world outside, such as a browser that Sophia uses, is played out.
- Private repositories and pages behind a sign-in cannot be opened. Attach the files instead.

## Check
`npm` is not needed. `OPENAI_API_KEY=x node --test tests/*.mjs` runs all tests with stand-in models and costs nothing.

## Built with
Explanations use Open Intelligent UI by Thesys (MIT, see `LICENSE-open-intelligent-ui`), React (MIT) and modern-screenshot (MIT). `public/tell.js` and `public/tell.css` are built from `src/` with `build.mjs`, which needs a copy of that repository; the ready files are included.
