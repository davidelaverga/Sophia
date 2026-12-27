# Design studio, step 1, version 3

A small test page for your own computer. You bring what you like, a picture, a PDF or a link, and say in your own words what should be made of it. Sophia first shows what she understood, then paints three directions. You pick one, and she builds it as a real screen in code on top of the painted place. It is not part of the product, and there is no voice in it yet.

## Start it

You need Node 22 or later, Chrome, and an OpenAI key. Nothing has to be installed.

- On a Mac, run `bash start.command` in this folder. A window asks for the key; what you type is hidden, stays in the running program and is not saved. The page opens by itself.
- Anywhere else, put the key in `OPENAI_API_KEY`, run `node server.mjs` and open http://localhost:4755.

Spending stops at $2.50 each time it is started, so a restart begins at zero again. For another limit, run `LIMIT=1.50 bash start.command`. The running total shows in the terminal. For one page, three painted directions cost about $0.20 and building one of them about $0.25. For two pages it is about $0.50 and $0.45. A typed change costs about $0.04. The most a running step can cost is kept back until it is done, about $0.90 for a build, so near the limit it is refused early.

## What to try

1. Drop your pictures, a PDF or a link on the page. Each one gets a number and becomes a card.
2. Say what Sophia should make, in your own words. One short sentence is enough. You can name several pages, such as home and sign-in, and speak of the references by their number.
3. Read **What I understood**. Every instruction is one line. Correct a line, remove it or add one. The switches on the cards follow your words: look, layout, idea, facts. **Make it new** belongs to an app that should be redesigned: its name, words and functions stay, its look does not. Switch on **It is ours** when a reference is your own product, so that its names may be used.
4. Press **Paint three directions**. After 40 to 70 seconds you see every page of every direction as a picture. Press one to see it large.
5. Press **Build this one**. The interface is taken out of the painting, and GPT-6.3 Astra writes it again on top as real text, buttons and fields. That takes about 80 seconds. Afterwards you can build another direction too.
6. Open the screen, press its buttons, and type a change such as "put my own task first". It takes about ten seconds, and one press takes it back.
7. Change the accent, the corners, the density or the text size. Every screen follows at once, without a model.

## How it works

- **Your words come first**, then the idea of a reference, then our own rules. Where they disagree, your words win.
- **A colour you name** looks like what everybody calls by that name, even if no reference has it.
- **A picture** is measured first, colour by colour. Then GPT-6.2 Sol looks at it, chooses among the measured colours and picks the closest of 50 free typefaces.
- **A link** is opened in a separate, empty Chrome on this computer, without your sign-ins. Only public addresses are opened and nothing is downloaded. What lies over the page, such as a question about cookies or a newsletter window, is hidden for the picture and never answered. A link straight to a picture works like a picture. Sophia gets pictures of the page and a list of its real sizes, colours and spacing.
- **A PDF** is read as a whole up to 20 pages, and by its text when it is longer. Every fact comes with a quote, and the page looks for this quote in the document again. What is not found stays out.
- **The paintings** are made by an image model that sees your pictures. The second page of a direction is painted after the first one, so that both show the same place.
- **Building** starts from the painting you picked. The same picture without its interface stands behind the page, and Astra puts the live interface where the painting has it. Then Sol compares the two and repairs what is off.
- **The look** becomes a small set of values: colours, type, corners, density. Text that could not be read is corrected by rule. All screens use these values, so one change reaches all of them. `DESIGN.md` holds the look in the format that other design tools read.
- **Three directions** are planned while you are still reading. They differ in the place, in how people get around and in what leads the screen. With **Skip the paintings**, Astra writes all three at once without a painting, as in version 2.
- **The check** opens every finished screen in Chrome and measures it, without a model: words that are cut, covered, too pale or outside, parts without room, buttons without a name, names borrowed from the reference, numbers that differ from the document. Then Sol looks at the picture and repairs what is wrong with a few exact edits. A repair that makes it worse is not kept.
- **Every screen** runs in a locked frame. It cannot reach this page, your files or the web.

Each round is kept in `runs/`: every screen as a file that opens by itself, the look as `DESIGN.md`, your references and all details. Nothing else is saved.

## Who does what

| Job | Model |
|---|---|
| Paints the directions and clears the picked one | GPT Image 2.6 Sunburst |
| Writes the working screens | GPT-6.3 Astra, and no other model |
| Reads pictures, links and your words, joins looks, plans the directions, looks at each screen and repairs it, makes typed changes | GPT-6.2 Sol |
| Checks which instructions a screen keeps, finds facts in documents | GPT-6 Luna |
| Measures the screens, changes the look | no model |

Sol costs a quarter of Astra and Luna an eightieth. Luna was compared with Sol on the same material: it was as good at the check and the facts, but it chose dull colours when it read a picture and did not notice that a link was the app to be redesigned, so Sol does both.

## What it cannot do yet

- No talking and no canvas; both belong to the next step. Typed changes work on one screen at a time.
- The place behind a built screen is one picture. People and things in it do not move, and a glow that was painted on somebody stays there.
- A built screen has the size it was painted in, for a computer or for a phone. It does not rearrange itself for another size.
- A page behind a sign-in cannot be opened. Take a picture of it and bring that.
- A painting can come close to what the reference shows. Nothing measures how close.

## Tests

`node --test tests/*.mjs` runs all of them without paying anything: every rule of the check finds its planted fault, a sound screen passes, and the server refuses other websites and stops at its limit.

## Borrowed, with thanks

- The way Chrome is driven, and how a page is scrolled and measured: `measure.mjs` of [ibelick/skills](https://github.com/ibelick/skills), MIT.
- Ideas for the rules of working screens and for typical signs of generated pages: [Impeccable](https://github.com/pbakaus/impeccable), Apache 2.0, in our own words.
- Typefaces from Fontsource under their own licences, icons from Lucide (ISC), PDF reading by PDF.js (Apache 2.0). All licence texts are in `licences/`.

`build-fonts.mjs` shows how `fonts/`, `public/icons.json` and the PDF.js files were made from the npm packages.
