# The live letter

The person's own space (`src/next/self/`) with the real Sophia in place of the simulated evening: you talk or write with her, and she writes a
letter, a message or a card with your own words, paints a picture that goes on its other side, plans a weekend with you, puts your week together,
and shows you the way on the map and real photos of a place. All of it lies on one table: name any of it, from anywhere, and it opens. It is a test
on one's own computer. Nothing of it is part of the Studio's build, of its API or of the required checks.

## Start it

```bash
cd apps/studio
pnpm exec vite build --config vite.live.config.ts   # puts the page into live/page
OPENAI_API_KEY=... node live/server.mjs             # then open http://localhost:4762
```

On a Mac, `start.command` asks for the key in a hidden window and opens the page. The key stays in the running program.

- `RESEND_API_KEY` is only needed to send a real email; on a Mac a second window asks for it, and "Without email" goes on without. From
  Resend's own test address a mail reaches only the address of that Resend account. With a domain of your own there, set
  `MAIL_FROM=sophia@your-domain`. Without a key the finished mail is made as a file in `live/runs/mail/`, and nothing is sent.
- `GOOGLE_MAPS_API_KEY` is for a day away with real facts: driving times with traffic, trains, the sky by the hour, Google's map with the route
  in the page, and Google's card of a place with its photos. On a Mac a
  third window asks for it, tries it right away, and says what Google refuses; "Without Google" goes on without. The Google project needs
  billing, and these enabled: Routes API, Places API (New), Weather API, Maps JavaScript API, Maps Embed API, Places UI Kit. The key goes to Google, and to the page on this
  computer, which draws the map with it. Without it the way is OpenStreetMap's, the sky Open-Meteo's (which has the snow in either case), the
  way is drawn, and no train is known.
- `GOOGLE_CLIENT_ID` is for the person's own Google Calendar: the public id of a web client in Google Cloud whose allowed origins are
  `http://localhost` and `http://localhost:4762`, with the Google Calendar API enabled and each tester on the list. It is no secret. Google's own window asks
  for the sign-in, once for looking and for writing, and opens only when a button is pressed: that is a rule of the browser. What it gives stays in the page's memory
  for about an hour, and is not saved; for that long a spoken yes is enough. Without it nothing of Google Calendar is offered.
- `LIMIT` is what it may spend each time it is started, in dollars (2 if nothing is said). A painted picture is about 5 cents, a planned weekend 15 to 30, most of it for the searches; a week a few cents, with an outing to look up about 10.
- What was said and written is kept as text in `live/runs/` after a talk, with no sound. The folder is not committed.

## Try

- "I want to write to my sister. We haven't really talked since August." Tell her two or three things, and say yes when she offers.
- What is in your own words is marked. A thought of hers is marked as her idea, and she asks whether it may stay.
- "Put the apology at the end", "make it a bit warmer", "I liked it better before". Or press a line and change it by hand.
- "Can we make it a postcard?" She paints a picture for your letter while you go on talking, looks at it herself, and puts it on the other side.
  Then: "turn it over", "more snow in the picture", "take it off", or drag it onto the letter yourself.
- "Write Merry Christmas on it, in red", "add some gold stars around the text", "put it at the bottom", "take the text off". The words are a
  layer of their own: the painting under them stays exactly as it is.
- "Show me both sides next to each other."
- "Plan a weekend by the sea for Inés and me, in the middle of January. She loves fish." She asks only for what is missing, looks up places, opening
  hours, the way there and the weather (about half a minute, talk on meanwhile), and lays the plan. Press a part to see where it is from.
- "Move the dinner to Saturday", "the train is at ten thirty", "no museum", "somewhere quieter for lunch", "could we stay until Monday?". Or drag a part,
  or pull its lower edge. The rest makes room; where it can't, she says why. Nothing goes where a place is known to be closed.
- "On Saturday evening we have dinner at Ada's in Ancona at seven, by car from Genoa." She asks at most two things that would change the plan, such as when you
  want to be there and whether you stay the night, and plans that dinner and the way: no lunch, no walk, nothing else. "Half an hour before, with a stop of 45
  minutes", "we stay over and drive back on Sunday at ten", "I don't want to leave in the morning". What she understood stands above the plan, and what nobody said is left open.
  An hour you said stays that hour, whatever she says of the plan. Once it is planned she asks how you get home, if you haven't said it. "Put the party in the plan": it stands
  there by itself, at its own hour.
- "Will it rain there between midnight and five?" The forecast is Google's, for any place and any hour of the next ten days, and she says so. Where Google has none it is
  Open-Meteo's (up to fifteen days), and only then the web.
- "Help me organize my week. I work Monday to Friday from nine to six." A calendar from Monday to Sunday, which fills while you talk.
  What has its time is where you said. "I want four workouts, only between six and eight": she finds room, outlined, and says what has none.
- "Plan a day in Turin on Saturday, by train from Genoa, and be back by eight." The trains Google knows, one under another, the sky by the hour, and the day step
  by step (about half a minute). "One train later in the morning." Or press one of the other trains.
- "A trip in the snow on Sunday, by car from Genoa." Places are compared by how far they are and how much snow there is, and one is chosen by rule.
  "One hour at most", "the second one", "somewhere by the sea instead", "home by six", "by train instead". Where nothing has all of it, she says so and asks.
  In your week it is found while you go on telling, and your week follows when that day changes.
- "Move the Wednesday workout to Thursday at seven in the morning", "the meeting on Saturday is cancelled", "how does my Thursday look?". Or drag it.
  What you moved stays there. Two things at once: she asks first. Nothing is in your week that you did not ask for.
- From anywhere: "show me my week", "back to the trip", "where are the photos?", "the week next to the trip". She says that something is open only once it is,
  and where two things could be meant, or it isn't there, she asks one short question.
- "Open the route", or press the map. It opens on Google's map in the page: "by train", "without the motorway", "with a stop in Ceva", "where could we stop for
  a coffee?", "how long does it take?". Press a step of the day at its left for that way, or "Open in Google Maps" for the same way there. The trip itself stays as planned.
- "Can we stop for lunch on the way?" She looks for places on the way for that hour, open on that day, and puts two to four of them next to each other: what is
  special about each, when you would be there, the detour, what there is, the price. Say "the second one" or press it. The lunch then stands in the day, in the week, on the
  way and, after your yes, in your Google Calendar as a part of the trip: drive, lunch, drive on. If you leave earlier for it, she says so. What no page says is "not found".
- "Show me two or three hotels there", "which headphones for running? Let me compare some." The same, for places and for things to buy. What you take is noted; nothing is booked or bought.
- While she works, the orb is brighter and moves differently until it is done, also while she talks, and a line says what she is at. "Are you doing something?" is answered
  from what really runs. If she says that she'll check something, she does.
- "What does it look like there?", "show me the restaurant". What really exists comes as real photos, each with who took it; what you imagine is painted.
  Nobody has to say "photo" or "painting". Where no photo is found, she says so and paints none in its place.
- "Do they have a website?" The link is there to press. So is every page she got something from, under "Pages I found".
- "What do we need to pack?" A list next to the plan. "Is the museum open on Sunday?" She looks it up and says where it is from.
- Move something the letter speaks of: she asks whether the letter should follow.
- "Add it to the calendar": the day stands in the week that lies here, at the hours it was planned for. If you connected your Google Calendar, she shows what would
  go in there too, and it does once you say yes; the first time you press the button for it. If it didn't work, the button is still there. When the day changes, she asks
  whether Google's should change too.
- "Connect my Google Calendar", or press it under your week. Your appointments stand in the week, marked as Google's, and what she plans goes round them. She can't
  move or delete them. "Put my workouts in there too", then press. What she put there follows when your week changes, after another yes: what you move here moves there, and what you take out here is taken out there.
  The names and hours of the days shown go to the models with your talk; they are not kept in `live/runs/`.
- "Put it in the calendar on my phone": a file that every calendar opens. "Package everything in one email": the letter, the plan and that file.
- For some days away trains are looked up as well; a time that was not looked up says "simulated". What she could not check says so too. She books and pays nothing.
- "Let's send it", or "package it in one email". It is made of the letter you are at; if a picture is there and not on it, you are asked first.
  The card, the subject and who it goes to are before you to look over, with the names she only heard, to be put right.
  An address is only taken if you said or typed it, and nothing goes before you press Send.
- Take your time in a sentence. The part you mean is lit while you speak, and nothing is changed before you have finished.
- Ask for something else while she writes or paints: it is done as soon as that is. "Stop" stops it.
- Cut in while she speaks, mute yourself, or press "That's not what I said" and correct the words.
- Ask for something that isn't here yet, such as a booking. She says so.

## What does what

| File                                                                        | What it does                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server.mjs`                                                                | Serves the page to this computer only, holds the key, counts what is spent                                                                                                                                                                                        |
| `ask.mjs`                                                                   | Every question to a model: what was meant, the letter, a change, an answer in writing, the voice                                                                                                                                                                  |
| `paint.mjs`                                                                 | The picture: thought out from the talk and the letter, painted, and looked at                                                                                                                                                                                     |
| `plan.mjs`, `plan-rules.mjs`                                                | The weekend: what is missing, what there is, the plan, its changes, the list; and what must hold, without a model                                                                                                                                                 |
| `week.mjs`                                                                  | A week: what was told of it, taken apart                                                                                                                                                                                                                          |
| `trip.mjs`, `travel.mjs`                                                    | A day away: places found on the web; and where they are, the way, the trains, the sky and the snow, from who knows it                                                                                                                                             |
| `brief.mjs`                                                                 | What they want of a day away, written down before anything is planned; and the plan of one thing only, without a model                                                                                                                                            |
| `weather.mjs`                                                               | The weather anywhere, at any hour: whose forecast it is, and what it says, without a model                                                                                                                                                                        |
| `mail.mjs`                                                                  | The mail as it goes out, one for each person, or as a file where there is no key                                                                                                                                                                                  |
| `table.mjs`                                                                 | All that lies there, and which of it is meant: for everything else that is decided, it is asked first                                                                                                                                                             |
| `options.mjs`                                                               | Two to four of a kind to choose from: places, restaurants or things to buy, only with what a page says                                                                                                                                                            |
| `word.mjs`                                                                  | What she said she would do: whether it is a promise, and to do what                                                                                                                                                                                               |
| `see.mjs`                                                                   | Real photos, the way on the map, a stop on it, and the page of a place                                                                                                                                                                                            |
| `words.mjs`                                                                 | Checks whose words are whose, so that nothing is marked as said that wasn't                                                                                                                                                                                       |
| `../fixtures/live-self.ts`                                                  | Who speaks, what is done for what is meant, what is said when something fails                                                                                                                                                                                     |
| `../fixtures/live-voice.ts`, `live-lines.ts`                                | The talk itself, and its words as they grow                                                                                                                                                                                                                       |
| `../fixtures/live-letter.ts`                                                | The letter: written, changed a part at a time, put back                                                                                                                                                                                                           |
| `../fixtures/live-picture.ts`, `live-still.ts`                              | The picture: painted while you talk, put on the letter, taken off; and how it looks                                                                                                                                                                               |
| `../fixtures/live-words.ts`, `live-fonts/`                                  | What is written on the picture, in four kinds of lettering (open licence, `live-fonts/OFL.txt`)                                                                                                                                                                   |
| `../fixtures/live-mail.ts`                                                  | Both sides next to each other, and the last look before it is sent                                                                                                                                                                                                |
| `../fixtures/live-plan.ts`, `live-plan-card.ts`                             | The plan as a talk, and as the card you move with your hand                                                                                                                                                                                                       |
| `../fixtures/live-week.ts`, `live-week-card.ts`                             | The week as a talk, and as the card                                                                                                                                                                                                                               |
| `../fixtures/live-week-rules.ts`                                            | Where everything in a week finds room, without a model (`node --test ../fixtures/live-week-rules.test.ts`)                                                                                                                                                        |
| `../fixtures/live-trip.ts`, `live-trip-card.ts`, `live-trip-map.ts`         | The day away as a talk, as the card, and its map                                                                                                                                                                                                                  |
| `../fixtures/live-trip-rules.ts`                                            | Which of the places it is, without a model                                                                                                                                                                                                                        |
| `../fixtures/live-brief.ts`, `live-news.ts`                                 | What is asked before she plans, what she understood; and what she may say of the finished plan                                                                                                                                                                    |
| `../fixtures/live-google.ts`, `live-google-rules.ts`                        | Google Calendar: reads it, and puts there what was pressed; and what of it goes where, without a sign-in                                                                                                                                                          |
| `../fixtures/live-table.ts`                                                 | The table: opens one, puts two next to each other, asks which, and knows what is really open                                                                                                                                                                      |
| `../fixtures/live-options.ts`                                               | Those to choose from, next to each other as a card, and what follows when one is taken                                                                                                                                                                            |
| `../fixtures/live-on-way.ts`, `live-legs.ts`                                | Stops as a part of the day: where on the way they lie, and the drive before and after them                                                                                                                                                                        |
| `../fixtures/live-work.ts`, `live-word.ts`                                  | What runs right now, for the orb and the line under it; and her word, which is kept                                                                                                                                                                               |
| `../fixtures/live-route.ts`, `live-route-card.ts`, `live-route-rules.ts`    | The way as a talk, as the card with the map, and in words and links                                                                                                                                                                                               |
| `../fixtures/live-photos.ts`, `live-pages.ts`                               | Photos of a place, and the pages something is from                                                                                                                                                                                                                |
| `../fixtures/live-weather.ts`                                               | The weather as a talk                                                                                                                                                                                                                                             |
| `../fixtures/live-list.ts`, `live-memory.ts`                                | The list; and what everything here says now, the same for the talk and for the writing                                                                                                                                                                            |
| `../fixtures/live-later.ts`                                                 | What was asked for while she is at something else                                                                                                                                                                                                                 |
| `test/*.test.mjs`                                                           | `node --test test/words.test.mjs test/mail.test.mjs test/plan.test.mjs test/travel.test.mjs test/table.test.mjs test/brief.test.mjs test/week.test.mjs test/weather.test.mjs test/options.test.mjs`                                                               |
| `test/briefs.live.mjs` (needs a key, about a cent)                          | Short talks about a trip, and what has to be written down of each                                                                                                                                                                                                 |
| `test/promises.live.mjs` (needs a key, under a cent)                        | What she said she would do, and whether it is a promise                                                                                                                                                                                                           |
| `test/talks/*.live.mjs` (needs a key and the running server, 5 to 30 cents) | Whole talks with a stand-in for the voice: an evening far away with all that once went wrong in it, a lunch on the way there chosen from several and a promise she keeps, Google Calendar, a visit, a day in the snow, a train; Google Calendar is a stand-in too |
| `test/sentences.live.mjs` (needs a key, about ten cents)                    | Natural sentences, and what should be understood by each                                                                                                                                                                                                          |

The talk works with OpenAI's live voice here. Which models the product uses is not decided by this test.
