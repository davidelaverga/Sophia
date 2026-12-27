# The board: learn, design and try, in one project

> A prototype, kept here so that it is not lost. It is not wired into the product, nothing imports it, and it is outside the repository's formatting and lint gate. This is the last version, of 26 December 2026. The versions before it are the commits of this folder.

A test page for your own computer: talk, look things up, learn a subject part by part, try a part yourself in 3D, design, try a prototype and prepare it for building, in one conversation and one project.
The room, the people and the project in it are simulated.

## Start

You need Node 22 or later, Google Chrome, a microphone and an OpenAI key. The page is built once first. The work of others in it is fetched and not kept here. The clones and the two folders lie outside this repository:

```sh
git clone https://github.com/thesysdev/open-intelligent-ui <oui>
(cd <oui> && git checkout 068982d && npm ci && npm install --no-save modern-screenshot@4.7.0)
git clone https://github.com/Aaryan1524/Visualize <visualize> && git -C <visualize> checkout 3acbc7f
mkdir <three> && npm install --prefix <three> three@0.187.0

node parts.mjs <empty folder> && node build-fonts.mjs <the same folder>        # fonts and icons
REPO=<oui> node build.mjs                                                      # explanations
REPO=<oui> VISUALIZE=<visualize> TOOLS=<three> node build3d.mjs                # lessons in 3D
```

Then `OPENAI_API_KEY=... node server.mjs`, open http://localhost:4761 and press **Talk with Sophia**. On a Mac, `start.command` asks for the key in a hidden window. The key stays in the running program and is not saved. Spending stops at $4; for another limit: `LIMIT=2`.

**Pictures that are not here.** The first versions used pictures of the app as it looks today, from videos of work in progress. They are not public. The two rooms in `public/house/` are plain drawings in their place. Whoever has the pictures puts them there as `app-home.jpg`, `app-signin.jpg` and `app-map.jpg`, and new designs follow them; without them Sophia has only the description in `public/house.js`.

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
Once it is built, `OPENAI_API_KEY=x node --test tests/*.mjs` runs all 132 tests with stand-in models and costs nothing. Set `CHROME_PATH` if Chrome is in another place than usual.

## Built with
Explanations use Open Intelligent UI by Thesys (MIT, see `LICENSE-open-intelligent-ui`), React (MIT) and modern-screenshot (MIT). `public/tell.js` and `public/tell.css` are built from `src/` with `build.mjs`. The 3D parts are built on the stage of Visualize by Aaryan (MIT, see `LICENSE-visualize`) and three.js (MIT, see `LICENSE-three`), with `build3d.mjs`. The fonts come from Fontsource (each with its own open licence, copied into `licences/`), the icons from Lucide (ISC).
