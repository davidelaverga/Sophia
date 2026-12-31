# The pilot into `main`, in parts

Davide, 30 December 2026 (D3): "Yes, in parts, behind flags. Start from the latest actual Together UI; reconcile each slice with main, prove flags-off behavior. No giant merge or fixture shipping."

## How each part is made

- **A part is a place of the app.** With the pilot on, that place is the pilot's and every other one is today's, whole, until its own part comes.
- **Its files are the branch's, word for word.** They are taken from `violet-pilot/together`, so that `main` goes back into the branch without two versions of anything. The few that are not are listed under each part, with why.
- **Nothing of it is there with the flags off.** The build is made with and without the part and both are compared.
- **What it changes in today's files is only what it needs,** and each of those changes is behind the flag or adds something that nobody calls.
- **As `main` goes back into the branch, the branch's wins** in those few: they are the only ones that clash (tried on 31 December), and each goes away with the part that brings the whole one.
- **No fixtures.** The pilot's own page and its canned services stay on the branch. A part comes with the unit tests of what is in it.

## Turning it on

The build sets `VITE_SOPHIA_NEXT=1` and `VITE_SOPHIA_MAP=1`, both or neither. That alone changes nothing for anyone: each person turns it on in their own browser with `?next=on`, and off with `?next=off`. No deployment sets them.

## The parts

| | Part | What it needs of the API |
| --- | --- | --- |
| 1 | **Home** | Nothing new |
| 2 | Personal, Projects, the account's panels and the way in | Nothing new. Talking aloud alone and what she makes stay hidden until there is a service (requests 17, 18, 26 and 46) |
| 3 | The room and its call | Nothing new |
| 4 | Map, Goals, Tasks, Knowledge and Updates | Nothing new |
| 5 | Studio: a design's versions, comments and Build | Requests 1 to 11, each hidden until it is served |

The browser (request 45) is in none of them: it is a study of its own (D6). The plans that the code cites are on the branch, and come with the last part.

## Part 1: Home

**What comes:** the pilot's Home as a board, its look, her light on it, the search from anywhere, and writing to Sophia from Home.

**Written by hand, and why**

| File | What is different |
| --- | --- |
| `app/PilotHome.tsx`, `app/pilot-home.ts` | New, and only for this part: they put the pilot's Home where today's was |
| `app/SignedIn.tsx` | Today's, with that one place around `Places` |
| `next/room-look/RoomLook.tsx` | The branch's without the browser |
| `features/personal/usePersonal.ts` | Today's, with the two reads that Home shows a line of (`useSpaceGlance`, `useLatestEpoch`) |
| `app/route.ts`, `features/search/found.ts` | Today's sections: there is no Map to go to yet |
| `features/personal/places-view.ts`, `vite-env.d.ts` | Today's, with one word exported and the two flags declared |
| `attention`, `css-motion`, `elevation` and `guards` tests | They name what later parts bring |

**While only this part is there**

- During a call Home is today's, which has the way back to the room. So it is while Personal is locked or a screen is shared, for that is where it is opened again.
- Your data and Privacy, from the account's menu, open over today's Home.
- Personal, Projects and every project look as today's.
