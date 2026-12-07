# Guests in a room, before joining

> 2026-12-07 · Issue #565, with the design Davide chose there on 2026-11-27. Luis: «Yes, start #565». Contract
> amendment A73, the API's project lists, and the Studio's Home, Work, People and Join.

## Measured

Before joining, the project list's room (`ProjectSummary.room`, A10) gave names alone: `people: string[]`. The room
server already tells guests apart (`standingOf` in `apps/api/src/livekit.ts` reads `{ guest: true }` from a
participant's metadata), and the call marks them («Lucía · guest» on a tile, `pip-view.ts`, `VideoStage.tsx`), but
`roomNow` in `routes/projects.ts` dropped the standing. So Home, Work, People and Join read a guest let in through the
door as one more member, and a member and a guest with one name read the same.

## What changes

- **Contract (A73).** A non-null `ProjectSummary.room` gains optional `attendees: { name, guest }[]`, both fields
  required on each entry, at most 100. `people` stays and holds the same names.
- **API.** `roomOf` (`apps/api/src/presence.ts`, pure) builds the attendees once from the room server's list: Sophia
  left out, order and repeated names kept, the cap of 100, «Someone» for an unnamed person, `guest` only for the guest
  standing. `people` is derived from the same entries; `sophia` stays apart. A room nobody opened answers
  `{ people: [], attendees: [], sophia: false }`; an unknown room stays `null`. Both the active and the archived lists
  go through it.
- **Studio.** `attendeesOf` (`places-view.ts`) prefers `attendees` and falls back to `people` as plain names, so an
  API from before A73 never reads anyone as a guest. The room's words name a guest «Lucía (guest)» wherever Home and
  Work say who is in («Lucía and Lucía (guest) are in the room»), and Join's description carries «guest» once per
  guest; its name stays «Join the room». People before joining reads «Lucía · guest», the call's own label. A guest's
  initial on Join and on Work's card keeps its circle with the ring dashed. Once joined, the call's roster wins, as
  before.
- **Older clients.** A Studio built before A73 drops `attendees` (tolerant readers, `validate.ts`), so the API can go
  out first.

## Not in this piece

- The members list and the mention picker («A member» for unnamed accounts) are not rooms; unchanged.
- A guest's own view of the project list: guests have none.

## Checks

- `apps/api/src/presence.test.ts`: two Lucías (member and guest), Sophia apart, unnamed, the cap, empty and
  Sophia-only rooms, and the contract's reading of a new and an older answer.
- `apps/api/src/room-attendees.db.test.ts`: the HTTP answers of `/api/v1/projects` and `/api/v1/projects/archived`
  through the real app, with a fake room server speaking LiveKit's RoomService.
- `room-presence.test.ts`, `places-view.test.ts`: words and faces with a guest, an older API, a failed refresh (no
  stale roster).
- `e2e/room-presence.spec.ts`: People, Join's description and name, and the dashed ring, on the room fixture
  (`inroom=Lucía,Lucía:guest`).
