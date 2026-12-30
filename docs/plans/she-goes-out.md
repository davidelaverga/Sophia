# A browser inside Sophia, which she uses too

Asked for by Davide on 2026-12-29: Sophia is to use a computer little by little, and first a browser, to roll and press through pages for hotels and the like. This is how it is
seen and used, from the front to the back: what is on the page here says what the back has to give. It is a browser as a person has one, and Sophia uses the same one:
**nothing is made of what she finds**.

## Where it is

It is kept in the middle of the bar at the top, on **every page**: Home, Personal and Projects. Put away it is a small mark; with pages open it shows their marks, and while Sophia is
at it her light and what she is doing. One goes from Home to Personal and it goes along, as it was. It is a layer of the app (`apps/studio/src/next/browser/`), and no artifact.

- Pressed, the bar is drawn out into where the address is.
- «Where to?» is written large, with the pages one was at, as they looked then. As one writes the ones that aren't meant leave. The one that is pressed **grows to be the page**.
- What is written may be an address, a name, or something for Sophia to look for («Let Sophia look»).

## Two ways to use it

| | What is there |
|---|---|
| **Alone** | the page has all the room, and her light waits in the bar |
| **With Sophia** | the page makes room at its left for her: what she does, what was said last, what she learned of each page, and where one talks or writes |

Its press in the bar goes from one to the other, at any moment, on the same page.

## What any browser has

All of it comes out of the bar, one thing at a time (`under.ts`). Nothing is put over the page by itself.

- Back, on, load it again or stop; an address one can write over, with what is meant under it.
- Pressing the mark of the page: who can read what is written there, what it uses, Find, Keep, Save as PDF, Copy the address, and its size.
- What comes down closes a ring in the bar, and is opened from there.
- A page that wants something of the person's (where they are, the camera, to send notices) asks in the bar: «Not now», «Only this time». Nothing is given until it is answered.
- A page that isn't there says why where it would be. Offline, it opens by itself when one is back.
- A page that is heard shows it in its tab, and is hushed there.
- The keys are those of any browser: `Ctrl+F`, `Ctrl+L`, `Alt+←/→`, `Ctrl+=/-/0`, `Esc`.
- What the person marks on a page is what they ask about: it is beside where one writes to her.

## With many pages

- The ones that were seen last keep their names in the bar, those before are their marks, and the others are in «All pages», which says how many there are.
- **All pages** sets them out by what they are for («Évora», «The new flat»), under a line that says what there is: «11 pages open, 4 asleep. They use 170 MB.» If one uses most of it, it is named.
- **They sleep by themselves** (`rest.ts`): after 10 minutes unseen, or the longest unseen when more than 6 are awake. A page that sleeps is a screen that was put out; it uses nothing, and comes on as one goes to it.
- **One stays awake** if it is seen, something was written in it, it is playing, loading, or asked something. It is said which, and why.
- **Nothing is closed by itself.** Asked to, she closes some at once; one with something written in it stays open; and all of them can be brought back.
- By voice, or written to her (`said.ts`): «go back to the map», «put the others to sleep», «close everything except the hotel», «bring them back», «the two side by side», «what's open?», «find breakfast on this page», «make it larger», «save this page».

## How she is seen in it

| | What is seen |
|---|---|
| Where she is | her light, on the page: under what she reads, by what she presses |
| What she reads | it is lit as she goes along it, and stays lit |
| What she presses | it gives way under her, as water does |
| What she is doing | one line by her name: «is saying no to cookies» |
| What she learned of a page | in its tab for a moment, and beside the page for as long as it is open |
| How some compare | the pages themselves side by side, each where she read what counts |

She says no to cookies that aren't needed, by herself.

## Who has the page

- **She has it** while her light is on it.
- **The person has it as soon as they touch it.** She steps back, and «Go on» gives it back.
- **A page that wants a person** (a check, a sign-in, a payment, the press that books): she says so and waits. She never does these, and isn't told what is written there.

One may ask for more while she is at it («and with breakfast»): she goes on with that.

## What the back gives, moment by moment

The app holds no page. It says what the person wants, and shows what it is told; both are plain words and numbers, so that they can come from another computer. The types are
`next/browser/driver.ts`, and `fixtures/web/live.ts` is the whole of it working with a real Chromium beside the app. The times are those of the film of 2026-12-30.

| In the film | The app says | The back answers |
|---|---|---|
| 0:03 «Where to?» | `offers(text)` | where one was: title, address, mark, a picture of it, whether it was kept |
| 0:05 the page opens | `goes(address)` | a page: `id`, title, address, mark; `loads`, and its pictures as they change |
| 0:07 one rolls and presses | `press`, `roll`, `key`, at a place of the page; `size` when its room is another | the next pictures |
| 0:10 Keep, Save as PDF | `keep`, `save` | `isKept`; a file with its name, its size and how much of it is here |
| 0:14 Find | `find` with the text, and which way | `found`: which one, and of how many |
| 0:18 With Sophia | what was said or written | what she does (`works`), and what she says |
| 0:24 she reads | | `along`: the lines of the page she goes along |
| 0:30 she opens two | | `opens` behind the one that is seen, and `note`: what she learned |
| 0:34 cookies | | where she goes (`to`) and where she presses (`gives`) |
| 0:42 one touches the page | `touched` | `yours`: she steps back, with what gives it back |
| 0:46 one goes elsewhere | | she goes on: what she does is still told |
| 0:52 the two side by side | `size` for each | `stands`: which ones; each sets itself out for its room |
| 1:05 the nights | | `isWritten`: something was written there |
| 1:14 «The next press is yours» | | `yours`: she stops before what can't be undone |
| 1:21 the map asks | `answer`: only this time, or not now | `asks`: what it would like |
| 1:42 eleven pages | | `about`: what each is for; `uses`: how much, in megabytes |
| 1:45 «put them to sleep» | `sleep` | `asleep`: the page is frozen, and uses nothing |
| 1:52 «back to the guide» | `sleep`, off | it wakes as it was |

What the voice may call are the same acts: go, side by side, sleep, close, bring back, find, size, keep, save, load again, new page, back.

In a real Chromium each has something that does it: `Page.startScreencast`, `Input.dispatchMouseEvent`, `Page.setWebLifecycleState` (`frozen`), `Runtime.getHeapUsage`,
`Page.printToPDF`, `Browser.setPermission`. The film was made with those. Three things were learned: the picture of the last time stays until the page is whole; only the pages that are seen should send pictures (three at once took the app to 10 a second), and a page's size is changed once its room stops moving, not while it does.

## What there is

- `src/next/browser/`: `browser.ts` (the pages, and where each stands), `bar.ts` and `chip.ts`, `under.ts`, `start.ts`, `all.ts`, `beside.ts`, `her.ts` (her light), `rest.ts` (what sleeps), `said.ts` and `hears.ts` (what is asked of the pages), `places.ts` and `moves.ts`.
- `fixtures/web/`: a small web that is made up, for the demo and its tests (`e2e-next/browser.spec.ts`). `/home?…&fx=map,map=many,map=at-11,knows,figures,self,self=table`.
- With nobody to drive it there is no browser: today's app is as it was.

## Left to decide, by whoever makes it real

- Where the browser runs, and whether the person's own sign-ins are ever in it. Here it has none.
- What of a visit is kept, and for how long: the pages one was at are seen again with a picture.
- Who says what a page is for (`about`): Sophia, from what it was opened for, is what is drawn here.
- Some sites don't serve a browser that is driven (one hotel's own booking page didn't): she says so and gives the page to the person. It isn't to be got round.
