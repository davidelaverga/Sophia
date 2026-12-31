# From the frontend to the backend

What each screen of the pilot reads and writes, which of it is served today, and where the rest is to be connected. The requests are in
[BACKEND_REQUESTS.md](BACKEND_REQUESTS.md); a number here is a request there.

`tests/unit/studio-paths.test.mjs` reads the code and holds the second table to it: a path the Studio builds and the API doesn't serve has to be in it,
and one that is served by now has to leave it.

## At a glance

| | What | How many |
| --- | --- | --- |
| **Connected** | The Studio calls it and the API serves it | everything not named below |
| **Path ready, not served** | The Studio calls it, checks what comes back, and only the fixture page answers | 14 of the pilot, 9 older ones |
| **No path yet** | Drawn and working on the fixture page, with one place in the code to plug it in | her voice, what she makes for one person, what is on the table, what she knows of Home and of a project, the browser, a person's taste, a notice with the page closed |
| **Only on this device** | Works, and isn't on another of theirs | the figure (seen by everyone in a call), the room's look, pins on a design |

## Connected today

| Screen | Reads and writes | In the code |
| --- | --- | --- |
| Sign-in, invitations, the door | `/join/*`, `/me/invitations`, `/invitations/*`, `/lobby/*` | `api/access.ts` |
| Home | `/projects`, `/me/needs`, `/projects/{id}/tasks`, `/projects/{id}/tasks/{id}/done`, `/projects/{id}/decisions/{id}/answer`, `/projects/{id}/mission`, `/projects/{id}/sessions`, `/personal` | `next/home`, `features/home` |
| Personal, in writing | `/personal`, `/personal/turns`, `/personal/notes`, `/personal/erasure`, `/personal/export` | `next/self`, `features/personal` |
| The room and the call | `/projects/{id}/room-token`, `/rooms/{id}/exchanges`, `/exchanges/{id}/*`, `/rooms/{id}/input-floor` | `features/voice`, `features/map/set` |
| Map, Goals, Tasks, Knowledge, Updates | `/projects/{id}/snapshot`, `/projects/{id}/plans`, `/projects/{id}/tasks`, `/projects/{id}/since`, `/artifacts/{id}/versions/*` | `features/map` |
| A design's versions and comments | `/projects/{id}/explore/sessions/{id}` and its versions, `feedback`, `approvals` | `next/studio` |
| Handing over a Build | `/projects/{id}/explore/sessions/{id}/handoff/{id}/*` | `next/build`, `api/explore-build-handoff.ts` |

All of them begin with `/api/v1`.

## Path ready, not served

The Studio already sends this and reads the answer with a parser that refuses any other shape. To connect one: serve the path, or tell us the shape you
would rather have; then set its flag. Nothing else has to change on the screen.

### Of the pilot

| Path | What it is for | Request | Shape, in the code | Flag |
| --- | --- | --- | --- | --- |
| `GET /api/v1/projects/{id}/makings` | What Sophia makes on the room's board, step by step | 14 | `api/makings.ts` | `VITE_SOPHIA_MAKINGS` |
| `POST /api/v1/projects/{id}/makings/{id}/start` | Have it made, or made again | 14 | the same | the same |
| `POST /api/v1/projects/{id}/makings/{id}/stop` | Stop it | 14 | the same | the same |
| `POST /api/v1/projects/{id}/makings/{id}/lines` | Change what is asked, before it is made | 14 | the same | the same |
| `POST /api/v1/projects/{id}/makings/{id}/notes` | Ask for a change at one part, or comment on it | 14 | the same | the same |
| `POST /api/v1/projects/{id}/makings/{id}/approve` | Approve one version | 14 | the same | the same |
| `POST /api/v1/projects/{id}/research` | A question asked from the map begins a research. Without it the question goes to the room's chat, to Sophia, which is served | 13 | `api/map-ask.ts` | `VITE_SOPHIA_MAP_ASK` |
| `GET /api/v1/projects/{id}/native-tasks/{id}/steps` | Each search and page as she opens it | 12 | `api/research-steps.ts` | `VITE_SOPHIA_LIVE_SOURCES` |
| `GET /api/v1/projects/{id}/explore/sessions/{id}/versions/{id}/elements` | Where each element of a design is, to pin a comment to it | 1 | `next/studio/elements.ts` | none: without it nothing can be pinned |
| `POST /api/v1/projects/{id}/explore/sessions/{id}/versions/{id}/pinned-revisions` | A new version from the pinned comments | 3 | `next/studio/source.ts` | none: without it the button says so |
| `GET /api/v1/projects/{id}/explore/sessions/{id}/cooperation` | Working live with Sophia on a design | 4 to 6 | `next/studio/coop/source.ts` | none: without it the page says that it isn't served |
| `GET /api/v1/projects/{id}/explore/sessions/{id}/cooperation/edit` | The version made meanwhile | 7 | the same | the same |
| `GET /api/v1/projects/{id}/explore/sessions/{id}/handoff/{id}/events` | The run of a Build, as it happens | 9 | `next/build/source.ts` | none: without it there is no run to show |
| `GET /api/v1/projects/{id}/explore/sessions/{id}/build-resource` | Who builds an approved version | 11 | the same | none: without it that isn't said |

### Older, and off

From before the pilot, behind `VITE_SOPHIA_VISION`, which no deployment sets. The pilot doesn't need them; they are here so that nobody takes them for new.
All in `api/vision.ts`.

| Path | What it is for |
| --- | --- |
| `GET /api/v1/projects/{id}/meetings` | Past meetings |
| `GET /api/v1/projects/{id}/meetings/{id}/recap` | What was said in one |
| `GET /api/v1/projects/{id}/meetings/{id}/so-far` | What was said up to now, for whoever comes late |
| `GET /api/v1/projects/{id}/meetings/{id}/after` | What came of it |
| `POST /api/v1/rooms/{id}/meetings/{id}/close` | Close one |
| `GET /api/v1/rooms/{id}/focus` | What everyone is looking at; `PUT` sets it |
| `GET /api/v1/artifacts/{id}/versions/{id}/reviews` | Reviews of a version; `POST` adds one |
| `GET /api/v1/artifacts/{id}/versions/{id}/source-origins` | Where a source comes from |
| `POST /api/v1/projects/{id}/discussion/replies` | A reply in the discussion |

## No path yet

Each is drawn, works on the fixture page and is off in the app, for nobody is in its place. There is one place to put them in.

| What | Request | Where it is plugged in |
| --- | --- | --- |
| Talking aloud in Personal | 17 | `next/self/director.ts`: whoever is given to `direct()` tells the page what goes on. With nobody there is no Talk. For a talk with nothing made it is written, on Home too: `next/self/talk/port.ts` is all a service has to answer, by one function ([talking-alone.md](../../plans/talking-alone.md)). #683 and #685 are a real one |
| What she makes for one person | 18 | The same director, and `next/self/things/` for the things themselves |
| Talking aloud on Home, what she reads there and what she does | 21 | The same director. `looksAt({ piece, item, by })` in `next/self/elsewhere.ts` says which piece of Home she speaks of, and which line. With no director, what is asked of Home in writing, or said and heard on the device, is done by the page itself (`next/home/talk/does.ts`): a task marked or taken back, a project opened, the day shown. Once there is one, it is hers |
| All that is made and used in one talk: explanations, lessons, designs, prototypes, reports, the package, letters, cards, the mail, the week, trips | 26 to 42 | The same director and `next/self/things/`. With one's own key the local program of `apps/studio/live/` makes them for real (`fixtures/live-*.ts`): it shows what is told to the page, and isn't a service |
| Options, prototypes, explanations, reports, packages, slides, lessons and designs, from a record that is kept; and how far each goal is | 46 | `next/self/things/record.ts` says what a record is, and `from-record.ts` lays it on the finished sheets and tells what was done with it. `next/self/results/` joins a service of them ([how](../../plans/results-from-a-service.md)): what arrives, what one did, what waits and what is refused. Samples: `fixtures/records`, on the fixture page with `self=records`, and over HTTP with `self=results`. |
| Something of one's own, shown in a project's room | 43 | `app/goes-along.ts` takes its picture along, and the board has it as a making (14) |
| Talking with her inside a project | 44 | `features/map/hers.ts`: what she says and which record she is at. In writing the page answers from the records it already has (`next/room/answers.ts`), with no model |
| The browser | 45 | `drives()` in `next/browser/driver.ts`: whoever is given to it has the pages. With nobody there is no browser |
| How a person likes what is made for them | 20 | `taste` in `next/self/store.ts`: while it is null nothing of it is shown |
| A notice with the page closed | 19 | `features/personal/face`: today only an open page tells |
| Pointing at a shared screen | 15 | `features/voice/point-signal.ts`: a third topic on the call, nothing in the API |

## Only on this device

| What | Request | Kept in |
| --- | --- | --- |
| Light or dark, and how much the 3D room draws | none: it is right that each device has its own | `app/theme.ts`, `app/graphics.ts` |
| The figure a person made. In a call everyone sees everyone's (`features/figure/told.ts`); before it, and on another device, they are their light | 22 | `features/figure/kept.ts` |
| How a person furnished a room | 22 | `features/map/set/kept-office.ts` |
| Which element a comment is pinned to | 2 | `next/studio`, by account and project |

## Served, and not enough

| What | Request | Today |
| --- | --- | --- |
| The day on Home | 23 | All of the projects' meetings are there. What a person has in a calendar of theirs isn't |
| Sophia on her way into a call | 24 | `sophia.voice` in the snapshot is `unavailable` until the bridge's first report, so everyone reads that she can't be had, and then she speaks |
| What a decision asks | 25 | `question` is written for whoever runs it («reads 1 source against 1 criterion»), and Home shows it whole |

## What a deployment turns on

| Flag | Without it |
| --- | --- |
| `VITE_SOPHIA_NEXT`, `VITE_SOPHIA_MAP` | There is no pilot. Both, or neither: a `.env` file and the process are read alike |
| `VITE_SOPHIA_ATTENTION` | Home doesn't read what waits, and can't say that nothing does |
| `VITE_SOPHIA_TASKS` | The tasks people give each other are nowhere |
| `VITE_SOPHIA_SEARCH`, `VITE_SOPHIA_MENTIONS`, `VITE_SOPHIA_MESSAGE_ACTS` | A project has no search; nobody can be mentioned; a message can't be corrected or taken back |
| `VITE_SOPHIA_PREVIEW_ORIGIN` | A design is shown where its preview is allowed to be drawn: that origin has to be in `frame-src` too (`public/vercel.json`) |

`VITE_SOPHIA_MAKINGS`, `VITE_SOPHIA_LIVE_SOURCES` and `VITE_SOPHIA_MAP_ASK` stay off until what they ask for is served.

A guest needs anonymous sign-ins allowed in Auth.

## To see any of it

The pilot's fixture page (`vite.next.config.ts`, port 5194) answers all of the second and third part, simulated. The addresses are in #680.
What each fixture answers is what the screen expects: `fixtures/next-make.ts` for makings, `fixtures/next-research.ts` for steps, `fixtures/next-studio.ts`
for a design, `fixtures/next-build.ts` for a Build, `fixtures/self-home.ts` and `self-home-does.ts` for Sophia on Home.
