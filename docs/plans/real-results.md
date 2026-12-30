# One way to draw what Sophia makes

30 December 2026. What the real models make was drawn by one set of code (`fixtures/live-*`), and what a story makes by another, the finished sheets of
`next/self/things/`. Davide asked to keep the finished ones and to bring real results to them. This does it for options and for prototypes that work.

## What was there

| | The story's sheet | The real one's |
| --- | --- | --- |
| Options | a picture, a name, the same few answers | more is known: where each is from, what of it isn't as they wanted, what wasn't found. And it was said twice: a button, two links, two descriptions |
| A prototype | a drawing, and its controls under it | a whole page of its own, with its controls in it, in a locked frame |

## What is there now

**One sheet for each, and a record in between.** `next/self/things/record.ts` is what a service keeps of something she made: plain data, each version with what it was, who left it
so, and whether it was checked. `from-record.ts` lays it on the table, and says what was done with it by hand or by her.

- **Options** (`options.ts`) say what the real ones know, in the way of the story's. More than three are lines, so that all are seen at once. Each has its own source, once. What wasn't found is said to be «not found», and what isn't as they
  wanted is said by its name. The whole of one is pressed to take it. Where answers are long each stands under its question, and all of them on the same line.
- **A page that works** (`works-page.ts`) is a page she built, as it runs. Its controls are in it, so there are none under it. Under it stands whether everything in it was tried.
- **What a page says of itself** (`in-page.ts`) is the board's own protocol (`prototypes/board/kit.mjs`): how it can be used and how it stands, and what came of what was asked of it. The
  live space takes it from here as well (`fixtures/live-board-card.ts`).

## The record

Each version has its own page and its own check, for a new version isn't as well tried as the one before it. `at` is a date and a time with its offset.

| Kind | What a version is |
| --- | --- |
| `options` | `title`, `asks`, `options` (`id`, `name`, `says`, where an answer that wasn't found is null, `best`, `but`, `picture`, `source`), `from`, `taken` |
| `works` | `page` (its address, its sha256, and the size it was laid out for, null where it goes along with any width) and `shot`, how it looked where it was tried |

`check` is null where nothing was tried, or `running`, `passed`, `partial` or `failed`, with what was tried and what is left.

- **A record that isn't as it has to be is not laid on the table.** What is wrong is named by where it is: `versions[0].is.asks: a list`.
- **Only pages of the origin it is given are run**, in a frame that reaches nothing of the page around it. The sha256 says which page is meant; whether it is that one is for the
  origin to see to, for the browser may not read another origin's page.
- **The same id is the same thing.** A record with one version more, or whose check is over, changes what lies there.

## What is told

One event for all of them, `Touched`: which thing, on which version, by whom, what was done, and how it stands after that. A slider is told where it comes to rest, and not at every step.
What one takes, and which version one goes back to, is seen at once; the next record has the last word, and where it says otherwise it is as that says.

## Seen with real results

Three searches and four prototypes, all by the real models, on a computer and on a phone, by day and by night. A search was asked for, waited for and answered in the live program, from the first word to
the one that was taken. Three of the four prototypes had been laid out for 1280 by 800 and nothing else: on a phone they are seen by their height, and are moved sideways.

## What it doesn't do

- What a prototype is before there is a page (its plan, the painting, how it comes to life) is still the live space's, and goes along with P3.
- A button pressed within a page is told by what it changed. The page itself would have to say which one it was.
- Explanations, reports and the package follow in the same way.
