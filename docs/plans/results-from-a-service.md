# Results that come from a service

30 December 2026. What Sophia makes has a record and a sheet ([plan](real-results.md)). This is how a record gets from a service to the table, and what one does with it back to
the service. No service in production has it yet. There is one on one's own computer, that serves what the real models made.

## The idea

**The page has a port, as for a talk by voice.** `next/self/results/port.ts` says what the page hears and what it tells. Whoever has a service writes that one object, or uses
`over-http.ts`, which has it over a stream and one request. With nobody there, nothing of it is on the page.

| The page hears | The page tells |
| --- | --- |
| `all`: every record there is, as it joins and each time it joins again | `tells`: a `Touched`, with a key by which it is kept once |
| `record`: that one is another | `mends`: check it again, or put it right |
| `gone`: that one was thrown away | |
| `goals`: how far each thing that was asked is | |

## What holds

- **Nothing one did is lost while the page is open.** What can't be told waits, in its order, and goes by itself once the service answers. By her name stands which thing has a change that waits,
  after three seconds without an answer or as soon as it fails.
- **What waits isn't undone by what comes.** A record that comes while a change of that same thing waits is laid once the change was told. One that is older than the change isn't laid at
  all: the service counts its changes, each record has the number of its last one, and a change that is kept is answered with the number its record has then.
- **The service has the last word.** Where it refuses a change that is said, with why, and the thing is as its last record has it. Whatever was done on top of that change goes too.
- **That it can't be reached is said,** by her name, once it lasts more than eight seconds. It goes by itself as soon as the service is back.
- **It is one table in every window.** Each follows the same service, so what is taken in one is taken in the other.
- **A record that can't be laid is left out,** and all the others are there. What is wrong with it is in the browser's console.
- **Something new comes to the front only where nothing is open.** Otherwise it waits by its name, and says that it is ready.

## Over HTTP

| | |
| --- | --- |
| `GET …/events` | a stream of `data: {"is": "all", "records": [{"record", "sequence"}], "goals": […], "events": […]}`, then `record`, `gone` and `goals`. `: ping` every ten seconds: after 25 of silence it is begun again |
| `POST …/touched` | a `Touched`, with `idempotency-key`. 200 with `{"sequence"}` once it is kept; 409 with `{"why"}` where it can't be, and `why` is shown. No answer, 5xx, 401, 408, 425 and 429 are tried again under the same key |
| `POST …/mend` | `thing`, `version`, `what`. Only where whoever joins it says `mends: true`: otherwise no button offers it |

The address and the headers are whoever's joins it: the app's own token and epoch go there.

## On one's own computer

`live/results.mjs` is such a service, small enough to be read. It keeps the records in a file, checks each with `record.ts`, and does what a `Touched` asks. `live/board-results.mjs` makes
records of what the board's program made (`prototypes/board`, `runs/last.json`), as soon as it has: designs, prototypes, reports and packages. In the live program `self=results` is that table: ten of the thirteen
things of a real session came to it, a design was taken while the program was stopped and was kept once it was begun again, and something the board finished was there in a quarter of a second
to a second.

## Where it was tried

- `next/self/results/follower.test.ts`: what comes and what one did, in every order in which the two can meet, fail or be refused.
- `live/test/results.test.mjs` and `live/test/board-results.test.mjs`: the service over HTTP by the page's own code, and the board's pieces as records.
- `e2e-next/results-service.spec.ts`: two windows, a service that stops, no connection, a change that is refused, something new, something thrown away, and a record that is wrong. `live/tried-table.mjs` has the service
  of the preview do each of them.
- By hand: the fixture page with `fx=map,self=results`, or `table=<name>` for a table of its own.

## What it doesn't do

- What waits isn't there any more once the page is closed. The browser asks before it goes, for as long as something waits.
- Who may do what isn't looked at on one's own computer. A real service has to, on every request.
- What the board explains is no page by itself, and has no record yet.
