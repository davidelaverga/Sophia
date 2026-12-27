# Learn without breaks

A local test in Luis's room: talk, look things up, learn a subject part by part, try a part yourself in 3D, design, try a prototype and prepare it for building, in one conversation and one project. It runs only on this computer.
The room, the people and the project in it are simulated. The pictures of the room are drawn after Luis's videos, which are still in progress.

## Start
1. Double-click `start.command`. If the Mac refuses, run `bash start.command` in the Terminal.
2. Type the OpenAI key in the hidden window. It stays in the running program and is not saved.
3. Chrome opens http://localhost:4761. Press **Talk with Sophia** and allow the microphone.

Node 22 or later and Google Chrome are needed. Spending stops at $4. For another limit: `LIMIT=2 bash start.command`.

## Try it
Talk as you would with a colleague, in any order. Nothing has to be pressed first. For example:
- "What do you think about agents that use a browser?" You only talk. Nothing appears on the board.
- "Who has the best one at the moment?" She looks it up on the web and answers.
- "Explain how agents use a computer." She leads through an overview. Under it stands the program: the parts that are still to come.
- "What if two people use it at once?" That becomes a new part of the same program. "Switch to my repository" begins a subject with its own program.
- "Compare the two." One drawing with both, and one case played through in both.
- "Continue with the lesson." She goes straight on with the next part, also while something else is being built.
- "Show me a more interactive model of how it works inside." While you learn something, that is a small 3D model. "Build me a prototype" is a prototype.
- "Let me try that myself." She builds a small 3D model, which takes three to four minutes. Meanwhile she asks what you think will happen. Then you watch it, hear why, and solve a new case. "Just show me" skips the guess, "just explain it" skips the lesson.
- "Show me one design direction for a shared browser." Or three. If you do not say how many, she asks.
- "Build me a prototype of that." It is built directly, from the painted design you like if there is one.
- "Show me how it works." She operates it in front of you and tells you what happens.
- "Double the range and run it again." She does it in the prototype, in about a second. Nothing is built for it.
- "Make the dial bigger." That changes the design and makes a new version.
- "Look at this repository" with a link, then: "Remake the prototype with these learnings."
- "Start again." Every prototype can go back to its start, at any point.
- "What changed from before?"
- "I would like a thorough report on how others solve this, while we go on here."
- "I like it. Prepare it for Claude Code."

Links, documents, pictures and code go into **Bring something**, into the line at the bottom, or are dropped on the page.

## How it works
- **Who does it** is decided from every sentence: only talk, a quick look on the web, work on the board, a specialist in the background, or a package for a coding tool. When it is unclear, she asks one short question. When she is unsure between talking and making, she talks.
- **Designs** are paintings (about 30 seconds): one, or as many as you ask for. They are for exploring. A prototype does not need one.
- **Prototypes** begin with a plan, which is on the board in under a minute. Where something is understood by trying, it becomes a small working model: everything is computed from its controls, and any order works. Where it is about screens and steps, it becomes a flow. Then the page is written and tried: every control, every experiment, every way. What does not work is repaired, and what is still wrong is told.
- **Nothing gets lost.** Every version stays in the row above the prototype: being built, checked, not checked yet, or not working yet. A check that does not answer is repeated by itself. If something fails, she says so at once and offers to do it again.
- **Lessons** have a plan too: the rules with their numbers, one question with three answers, a reason for each, and a new case. The check answers it as a person would: right, wrong in both ways, and skipped. It also solves the new case.
- **From the design.** The painted place stays behind the prototype. The things that move are cut out of the painting as pictures of their own, so the prototype looks like the design.
- **Using it by voice.** A small glass orb flies to the control and moves it. You can use the same controls by hand at any time. Only what is really on the screen can be operated.
- **Changes** are compared with the moment before, picture by picture. If nothing looks different, she says so. "Remake it" makes a new version of the same prototype, and the version before stays.
- **The memory of the project** (its goal, what you decided, what was learned, what you still want to look at) goes into every next step. A learning only counts as built in after it was looked for on the page.
- **Project** at the bottom right shows everything: designs, prototypes with their versions, explanations, reports, packages, conversations and sources. A line of a conversation opens what it made.
- **The specialist** is a stand-in here, a model with web search. This page is not connected to the real ones.
- **The package** is a folder in `packages/` with the task, the prototype, its flow, pictures of every state and the look. Nothing is sent anywhere.
- **Explanations** begin with an overview and go deeper part by part. Each subject has its own program, which changes when you bring something new into it. Under each page stands what was really read.

| Job | Model |
| --- | --- |
| Voice, and seeing the board | GPT-Live 1.2 |
| What is meant | GPT-6 Luna through the Decisions API |
| Painted directions, changes in them, and the things cut out of them | GPT Image 2.6 Sunburst |
| Writing prototypes, lessons, pages and explanations | GPT-6.3 Astra |
| Brief, plan, program, memory, reading, reports, packages, changes and repairs | GPT-6.2 Sol |
| Checking the brief, choosing what to open | GPT-6 Luna |

- **While she waits for a page**, she leads over to it and gives you its question to wonder about. What finished meanwhile is told between two parts, in one sentence. A small flaw in the looks is repaired and not brought up.

## Known limits
- Lessons in 3D need a wide window and a computer with a normal graphics card. They are simplified models with invented numbers, made to show one idea.
- The place behind a page is one still picture. People in it do not move, a thing that was cut out is seen from one side only, and there is no phone version.
- Sophia operates by the words you say. When two controls could be meant, she takes the likelier one and says which.
- Pages do not keep anything: a sign-in or a sent message is played out.
- Only the last project is kept, in `runs/last.json`. After a reload, press **Go on where you stopped**.
- What a prototype does with the world outside, such as a browser that Sophia uses, is played out.
- Private repositories and pages behind a sign-in cannot be opened. Attach the files instead.

## Check
`npm` is not needed. `OPENAI_API_KEY=x node --test tests/*.mjs` runs all tests with stand-in models and costs nothing.

## Built with
Explanations use Open Intelligent UI by Thesys (MIT, see `LICENSE-open-intelligent-ui`), React (MIT) and modern-screenshot (MIT). `public/tell.js` and `public/tell.css` are built from `src/` with `build.mjs`, which needs a copy of that repository; the ready files are included. The 3D parts are built on the stage of Visualize by Aaryan (MIT, see `LICENSE-visualize`) and three.js (MIT, see `LICENSE-three`), with `build3d.mjs`.
