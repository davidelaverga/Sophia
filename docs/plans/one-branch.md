# One branch for all of it

Luis, 2026-12-27: until now the pilot was on three branches, and none had everything. `violet-pilot/together` has it all and is where work goes on from.

## What is in it

| From | What |
| --- | --- |
| `main` at `defb6abbc` (#687) | Everything Davide has merged, up to 27 December |
| `violet-pilot/luis-on-main` | Luis's pilot: Home, the room and its sections, Personal, the panels, one canvas |
| `prototype/live-weekend` at `dad0a303c` (#683, #685) | Davide's live Sophia: the letter, the week, a day away, Google Calendar, the forecast, some to choose from, stops on the way |

`luis-one-voice` (#680), `luis-on-main` and `luis-with-live` are inside it. They stay as they are until both have seen this one, and nothing new goes to them.

Not in it, for each says that it waits: #676 and #688 (prototypes kept for reference), #677 (forgetting a note's words, to be reviewed first), #658, #659 and #660 (other models).

## Where both had changed the same thing

- Where the pilot and the live Sophia had the same line, what each does is kept. How it looks, is said and moves is the pilot's.
- **That she is at work is seen in the lights round her.** The light that ran along under her name is left out: nothing is drawn between things in Personal. What she is at, what else runs and for how long is told as before,
  and `data-works` is still there for the talks that are run again.
- **A drive with a stop is in ink**, as the drive home beside it and the train of the weekend are; the stop is in its colour.
- The new cards have the pilot's six sizes of type, and `Connect Google` is a quieter press than those of the talk.
- On a phone, that Google isn't connected has a line of its own and the page begins under it: it was over the title of whatever was open. The hours of a forecast were written over each other; each has its room now, and the rest is a swipe
  away.
- What one said begins under the lights round her, beside a card: they went over its first word.

## How it is run

- The demo page: `pnpm --filter ./apps/studio exec vite -c vite.next.config.ts`, then `http://127.0.0.1:5194`.
- The live Sophia, with one's own key on one's own computer: `apps/studio/live/README.md`.
- The real API, worker, bridge and database, with nobody called: [on-the-real-stack.md](on-the-real-stack.md).
- With the pilot off (`VITE_SOPHIA_NEXT` unset) the app is the one `main` has.

## What was checked

On Windows, 27 December 2026, with synthetic people and no key.

- Format, type-aware lint, types, every build, and 4,579 unit tests, the live Sophia's own among them. Two fail on Windows only, as on `main` (`attention`, `browser-imports`).
- The pilot in a browser: Home, Personal, Map, the panels, one canvas, a first day, the call, the Build report, and the app without the pilot, which is `main`'s in every section.
- The real API, worker, bridge, PostgreSQL and LiveKit: Home, Personal, the sections, and one person in a call with the chat open. Nothing was refused and nothing was an error on the page.
- The live Sophia with fixed answers in place of the models, on a desk and on a phone: a week with a trip in it, the forecast, two to choose from. **Not** with a real voice, a key, or Google Calendar.

Two faults of the pilot were found on the way and are held by `e2e-next/personal-edges.spec.ts`: where Home takes long to come from Personal, Sophia was put out and the ground left empty; she is there until Home has her. And that check of
Esc read a picture on its way out as the page.

## What fails, and did before

These are of the pilot's first Home and its first room, which the present ones replaced. They ask for a field, a card or a tab that isn't there any more, and are to be written again or taken out:

- `home.spec.ts` and `review.spec.ts`: the Home of cards. Not every one of them was run.
- `room-entry.spec.ts`: words typed on that Home and carried into the room.
- One in `studio.spec.ts` and one in `studio-coop.spec.ts`, which press the Converse and Build tabs.

Three of `studio-coop.spec.ts` failed before too, and are not of that: a phone's live stage takes longer than 90 seconds in software here, a typed line is measured 2 px taller than it asks (46 for 44), and one stops a
clock that a slow machine has already gone past. In `build.spec.ts` one of 35 presses a button that is off already, and here it is gone before the press gets to it.
