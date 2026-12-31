# One way to draw what Sophia makes

30 December 2026. What the real models make was drawn by one set of code (`fixtures/live-*`), and what a story makes by another, the finished sheets of
`next/self/things/`. Davide asked to keep the finished ones and to bring real results to them. This does it for all that is kept: options, prototypes that work, what is
explained, reports, and the package another one can go on from.

## What was there

| | The story's sheet | The real one's |
| --- | --- | --- |
| Options | a picture, a name, the same few answers | more is known: where each is from, what of it isn't as they wanted, what wasn't found. And it was said twice: a button, two links, two descriptions |
| A prototype | a drawing, and its controls under it | a whole page of its own, with its controls in it, in a locked frame |
| What is explained | a page, and all the parts of the subject in one line under it | a page of its own; the parts at its very end, in three blocks |
| A report | the answer first and large, three points, what was read | four or five parts of a page each, with tables, all of it at once |
| A package | what one cuts, what to get, the folder | nine things to do and nine to check, written out; the folder at the end |

## What is there now

**One sheet for each, and a record in between.** `next/self/things/record.ts` is what a service keeps of something she made: plain data, each version with what it was, who left it
so, and whether it was checked. `from-record.ts` lays it on the table, and says what was done with it by hand or by her.

- **Options** (`options.ts`) say what the real ones know, in the way of the story's. More than three are lines, so that all are seen at once. Each has its own source, once. What wasn't found is said to be «not found», and what isn't as they
  wanted is said by its name. The whole of one is pressed to take it. Where answers are long each stands under its question, and all of them on the same line.
- **A page that works** (`works-page.ts`) is a page she built, as it runs. Its controls are in it, so there are none under it. Under it stands whether everything in it was tried.
- **What is explained** is such a page too, with all there is of the subject in one line under it (`parts.ts`): what was gone through, what is there, what is to come.
- **A report** (`read-report.ts`, `report.ts`) comes as the Markdown it is, and is taken apart here: its first sentence is the answer, and each heading is a line with the first sentence of what it says. The
  rest opens in its place (`fold.ts`). It is read by the product's own parser, which gives no HTML.
- **Slides** (`deck.ts`) have one of them large and all of them under it. What is another since the version before says so, and that is where one begins. The file is taken along as it is.
- **A lesson** (`learning.ts`) is one thing with a few steps, and what comes of each is seen large as it is set. It is drawn from plain data, with no frame.
- **Ways it could look** (`ways.ts`) are a painting of each. One that is still being painted has its canvas there, one that couldn't be says why, and only what is painted can be taken.
- **A package** (`ready.ts`) has its pictures in one row, its lists as lines that open, and the folder beside them, where it can be taken from the first screen.
- **What a page says of itself** (`in-page.ts`) is the board's own protocol (`prototypes/board/kit.mjs`): how it can be used and how it stands, and what came of what was asked of it. The
  live space takes it from here as well (`fixtures/live-board-card.ts`).

## The record

Each version has its own page and its own check, for a new version isn't as well tried as the one before it. `at` is a date and a time with its offset.

| Kind | What a version is |
| --- | --- |
| `options` | `title`, `asks`, `options` (`id`, `name`, `says`, where an answer that wasn't found is null, `best`, `but`, `picture`, `source`), `from`, `taken` |
| `works` | `page` (its address, its sha256, and the size it was laid out for, null where it goes along with any width) and `shot`, how it looked where it was tried |
| `explains` | as `works`, and `parts` (`id`, `name`), `part`, the one that is on that page, and `from`, what it rests on |
| `report` | `asked`, `text` in Markdown, `sources` (`id`, by which the text cites it, `name`, `url`, null for what is no page of the web, `at`), and `file`, the same laid out to be printed |
| `ready` | `title`, `goal`, `pictures`, `lists` (`name`, `items`), and `folder` (`name`, `files`, `url`) |
| `deck` | `title`, `slides` (`id`, the same from one version to the next, `title`, `says`, `picture` with its sha256), and `file` |
| `ways` | `ways` (`id`, `name`, `says`, `picture` with its sha256, and `failed`, why there is none), and `taken` |
| `learning` | `title`, `parts` (a `control` with its steps, a `visual`, a `lesson`), `state` (`step`, `visual`, `sequence`), and `sources` |

`ref` says exactly which one a version is, with the fields an artifact has in SC1-GOAL/1. The page reads nothing out of it, and gives it back with all that is done with that version.

`check` is null where nothing was tried, or `running`, `passed`, `partial` or `failed`, with what was tried and what is left.

- **A record that isn't as it has to be is not laid on the table.** What is wrong is named by where it is: `versions[0].is.asks: a list`.
- **Only pages of the origin it is given are run**, in a frame that reaches nothing of the page around it. The sha256 says which page is meant; whether it is that one is for the
  origin to see to, for the browser may not read another origin's page.
- **Nothing the page tells is an authority.** `by` is whose hand it looked to be. Who may do what, and whether something was verified, is for the service to know.
- **The same id is the same thing.** A record with one version more, or whose check is over, changes what lies there.

## What is told

One event for all of them, `Touched`: which thing, on which version, by whom, what was done, and how it stands after that. A slider is told where it comes to rest, and not at every step.
What one takes, and which version one goes back to, is seen at once; the next record has the last word, and where it says otherwise it is as that says.

## Seen with real results

Three searches, four prototypes, three reports, a package and three explanations, all by the real models, on a computer and on a phone, by day and by night. A search was asked for, waited for and answered in the live program, from the first word to
the one that was taken. Three of the four prototypes had been laid out for 1280 by 800 and nothing else: on a phone they are seen by their height, and are moved sideways.

**Whether it was checked** stands under each of them, for the version one looks at (`check.ts`). Of what is used it says that it works; of what is read it names what was looked at first.

## What she is at

`next/self/goals.ts` says one line for each thing that was asked, by her name, from the events of SC1-GOAL/1. `goalsAre(goals, events)` in `follow-goals.ts` is given them each time any is another.

| Events | Said |
| --- | --- |
| `accepted`, and another it depends on isn't over | waits for “the other” |
| `steer.received`, until `steer.incorporated` | your change goes in next |
| `steer.incorporated` | with your change |
| `partial` | some of it is there |
| `submitted`, `verified`, `invalidated` | being checked |
| `paused` | on hold |
| `complete`, `stopped`, `failed`, `rejected`, `lost` | the line goes, and how it ended is noted |

That it goes on is no sign that a change is in it: only its own event is. What was spent, looked at or remembered is no news here.

How a record gets to the page from a service, and what one did gets back, is [here](results-from-a-service.md).

## What it doesn't do

- A report without any heading has no parts to tell apart: it is seen as how it begins, and the rest of it.
- A slide is a picture here. It is changed in its file, or by asking her for it.
- What a prototype is before there is a page (its plan, the painting, how it comes to life) is still the live space's, and goes along with P3.
- A button that is pressed by hand within a page is told only where the page says so (`pressed`), and the board's pages don't yet.
- What the real models explain is drawn on the page by the board's own program, and not in a frame. The record is for a page that is served, as Davide's will be.
- Something that is only tried has no kind of its own. It is a `learning` where it is data, and a `works` where it is a page.
