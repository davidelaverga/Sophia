# Design studio, first step

A small test page for your own computer. You bring what you like: a picture, a PDF, a link. Sophia writes down what makes each one special and builds real screens in code in that spirit. It is not part of the product, and there is no voice in it yet.

## Start it

You need Node 22 or later, Chrome, and an OpenAI key. Nothing has to be installed.

- On a Mac, run `bash start.command` in this folder. A window asks for the key; what you type is hidden, stays in the running program and is not saved. The page opens by itself.
- Anywhere else, put the key in `OPENAI_API_KEY`, run `node server.mjs` and open http://localhost:4755.

Spending stops at $3.00 each time it is started, so a restart begins at zero again. For another limit, run `LIMIT=1.50 bash start.command`. The running total shows in the terminal. One round of eight screens costs about $1.40, and most of that is GPT-6.3 Astra. The most a running screen can cost is kept back until it is done, so near the limit the last screens wait for the others.

## What to try

1. Drop a picture and a PDF on the page and paste a link. After about ten seconds each one is a card that says what Sophia takes from it: look, layout or facts. Press a switch to change that, and press a fact to leave it out.
2. Say what the screens are for. The look they will share is shown on real buttons and lists before a single screen is written.
3. Press **Make the screens**. Three directions are written at the same time by GPT-6.2 Sol and GPT-6.3 Astra, and one more by each model without our instructions.
4. Change the accent, the corners, the density or the text size. Every screen follows at once, without a model. The two without our instructions cannot.
5. Open a screen. It works: press its buttons. On the right, point at a part or a fact to see where it is, or hide a part.

## How it works

- **A picture** is measured first, colour by colour. Then GPT-6.2 Sol looks at it, chooses among the measured colours and picks the closest of 50 free typefaces.
- **A link** is opened in a separate, empty Chrome on this computer, without your sign-ins. Only public addresses are opened and nothing is downloaded. What lies over the page, such as a question about cookies or a newsletter window, is hidden for the picture and never answered. A link straight to a picture works like a picture. Sophia gets pictures of the page and a list of its real sizes, colours and spacing.
- **A PDF** is read as a whole up to 20 pages, and by its text when it is longer. Every fact comes with a quote, and the page looks for this quote in the document again. What is not found stays out.
- **The look** becomes a small set of values: colours, type, corners, density. Text that could not be read is corrected by rule. All screens use these values, so one change reaches all of them. `DESIGN.md` holds the look in the format that other design tools read.
- **Three directions** are planned while you are still reading. They differ in how people get around, in what leads the screen, and in one large visual idea that does real work.
- **The check** opens every finished screen in Chrome and measures it, without a model: words that are cut, covered, too pale or outside, parts without room, buttons without a name, names borrowed from the reference, numbers that differ from the document. Then Sol looks at the picture and repairs what is wrong with a few exact edits. A repair that makes it worse is not kept.
- **Every screen** runs in a locked frame. It cannot reach this page, your files or the web.

Each round is kept in `runs/`: every screen as a file that opens by itself, the look as `DESIGN.md`, your references and all details. Nothing else is saved.

## Who does what

| Job | Model |
|---|---|
| Reads pictures, links and documents, joins looks, plans, looks at the screens and repairs them | GPT-6.2 Sol |
| Writes the screens | GPT-6.2 Sol and GPT-6.3 Astra, side by side |
| Checks the screens, changes the look | no model |

The first screen of Sol takes OpenAI's fast lane, which costs twice as much and saves about ten seconds.

## What it cannot do yet

- No talking and no canvas; both belong to the next step. A screen cannot be changed by words yet.
- Pictures inside the screens are drawn in code or left as calm areas. No photos are made or fetched.
- A page behind a sign-in cannot be opened. Take a picture of it and bring that.
- A drawing can come close to what the reference shows. Our rule asks for other things drawn in the same manner, but nothing measures that.

## Tests

`node --test tests/*.mjs` runs all of them without paying anything: every rule of the check finds its planted fault, a sound screen passes, and the server refuses other websites and stops at its limit.

## Borrowed, with thanks

- The way Chrome is driven, and how a page is scrolled and measured: `measure.mjs` of [ibelick/skills](https://github.com/ibelick/skills), MIT.
- Ideas for the rules of working screens and for typical signs of generated pages: [Impeccable](https://github.com/pbakaus/impeccable), Apache 2.0, in our own words.
- Typefaces from Fontsource under their own licences, icons from Lucide (ISC), PDF reading by PDF.js (Apache 2.0). All licence texts are in `licences/`.

`build-fonts.mjs` shows how `fonts/`, `public/icons.json` and the PDF.js files were made from the npm packages.
