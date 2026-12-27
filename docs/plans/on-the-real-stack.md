# The pilot on the real stack

Until 26 December 2026 the pilot had been seen on its fixture page only. It was then walked on the repository's own API, worker, media bridge and Studio, with PostgreSQL and LiveKit, on one machine. Synthetic
people, `--voice rehearse`: no key and no provider was called.

## What was walked, and works

Home full, empty and on a first project; a task marked done; a decision answered where it stands; Map, Goals, Tasks, Knowledge, Updates and Projects; Personal in writing; and a call of two people, with Sophia
let in, hearing one of them, answering, stopped, and asked in again. Both read the same of her at the same time: «hears only you» and «hears Luis, not you». Nothing was refused and nothing was an error on the page.

In the call, by two people: their figures, and one changed while the other looks; a reaction, a raised hand and a note, each seen on whose it is; a camera in its seat; a window shared on the wall; Faces; and the office
furnished otherwise. What the fixture page does there, this does.

## What only a real day showed

| What was seen | Why | Now |
| --- | --- | --- |
| Map, Goals, Tasks, Knowledge and the Studio with no room: names over an empty ground | `public/entry.js` paints a ground for the way in, and only the way in took it away. With the local identities there is none, nor where its file can't be fetched. It is over the canvas | Whoever has no way in takes it away (`leaveFirstGround`, `app/way.ts`) |
| In a call, people beside the plants, with a dark name on the night | The seats at the table waited for somebody to have made a figure. On a real first day nobody has | The table is for everyone. Who has no figure is their own light from Home, with their name on its card (`figure/Gathered.tsx`) |
| «No meetings planned», with two more that day | The list gives one meeting for each project | All of a project's are read from its snapshot, which has them |
| In a call each saw their own figure, and everyone else as a light | It was kept in one's own browser, and the fixture page made the others' up | Each page tells its own to whoever is in the call (`figure/told.ts`) |
| On Personal, when a meeting begins, in 10 px of dark orange on dark | Today's rule for the light theme won over the evening's ink | The page's own hand and ink |

They are held by `e2e-next/day-one.spec.ts`. Each was seen failing without its fix.

## What a second walk showed

The app as it is built for production, with its page's policy enforced, on a desk and on a phone, by day and in the evening, with things refused, slow and offline, as an admin, an editor, a viewer, a guest and
someone with a long name and fourteen projects.

| What was seen | Now |
| --- | --- |
| **A guest who asked to come in was never told that they were waiting.** Their knock signs them in, and the page read the link again as theirs and began anew. It is so on `main` too | The visit that has begun goes on (`JoinFlow.tsx`) |
| A guest was in a room of their own, with no table | They are where everyone else is (`map/GuestStage.tsx`), and aren't offered what would reach nobody: to point |
| What one account had under way was there for the next in the same tab; a camera asked for in one room was on in another; a task marked as done was lost with the tab | `app/own-things.ts`, `voice/camera-next.ts`, `keepalive` |
| In the evening, a menu, a sheet or a tip over Home or Personal was dark on dark, or white on white | They are of the evening (`theme/board.css`) |
| On Home no palette, no index of keys and no padlock | `next/home/HomeCommands.tsx` |
| A plan that is only proposed was nowhere in the room | It is there, and waits for its answer |
| A question on the map went to a path that isn't served | To the room's chat, to Sophia |
| With a report open the foot of a section was under the window; on a phone one goal's name went out of it; a new project's name had 16 px to be written in | Each has its room |
| Said by voice in the demo, a task marked or a project opened couldn't be asked for in the app | It can, in writing, or aloud where the browser hears on the device (`next/home/talk/does.ts`, `Mic.tsx`) |
| zod wrote code as it read, against the page's policy | `next/surface/no-eval.ts` |

`e2e-next/day-one.spec.ts` and `e2e-next/home-written.spec.ts` hold them, and the units beside each.

Two more are the backend's: requests 24 and 25 in `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`.

## Without Docker

`scripts/dev-stack.ts` runs its database and room server in containers. On a machine with little memory left both can run by themselves, in about 200 MB:

1. PostgreSQL 16, unpacked (EDB's Windows binaries), on a port of 127.0.0.1. `SOPHIA_DISPOSABLE_DATABASE_URL` points `apps/api/scripts/dev-db.ts --json` at it, which answers with all the rest needs.
2. `livekit-server` 1.13.7, `--dev --bind 127.0.0.1 --node-ip 127.0.0.1`, with `scripts/lib/livekit.ts`'s own development key.
3. `apps/api/src/server.ts` with `SOPHIA_COMPANION=rehearse`, `apps/worker/src/server.ts`, and `apps/media-bridge/src/server.ts` with `SOPHIA_LIVE_MODE=rehearse`.
4. The Studio's Vite, with the pilot's flags: `VITE_SOPHIA_NEXT`, `MAP`, `ATTENTION`, `TASKS`, `MENTIONS`, `MESSAGE_ACTS` and `SEARCH`, each `1`. Open it once with `?next=on`.

A decision needs what an operator turns on (`set_research_grant`, `set_coordination_grant`) and a runtime that says it is ready; then `POST /api/v1/projects/{id}/plans/source-review` proposes one.

## Not seen yet

The dsh runtime (Linux only: it needs its container), so no research runs from end to end. A real voice. A sign-in on the real Auth service: the way in was walked with one made up on this machine. A real phone. A modest graphics card.
