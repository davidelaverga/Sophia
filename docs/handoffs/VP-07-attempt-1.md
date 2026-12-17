# VP-07, attempt 1: Room entry

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/all`. Status: built and independently reviewed (eight findings, six fixed, two
small ones left: the mark's size of 24 and a second Home tab); the live (local) evidence and Davide's approval are open.

## What exists

- The entrance itself (`home/RoomEntrance.tsx`, `room-entrance-view.ts`) was built with Home in VP-06: the pill names the
  leading card's project, a short menu lists the others, and a press only opens the project. It joins no call.
- New here, `src/next/room-entry/carry-draft.ts`: the words in Home's composer go with the person into the room.
  They are handed to the tab's own draft store for that room (`app/held-in-tab.ts`) with no recipient, which today's
  Room already treats as a recovered draft: it shows them in its composer, says "Choose who receives this recovered
  draft", and Send does nothing until the person chooses. So the move sends nothing, and words typed "private to you"
  need a second, explicit press to reach anyone.
- The room's chat opens on the carried words (`?panel=chat`, written in place into the address the Studio reads as it
  mounts). With nothing typed the room opens exactly as it does today.
- Home lets go of the words only after the tab reads them back for the room. They stay on Home when the room already
  holds unsent words, while a call is live (its project stays mounted and would not read the tab), while a private send
  is still on its way (its words come back beside them if it fails), when they are longer than the tab keeps, or when
  storage refuses.
- While entering would carry the words, the entrance says: "Your words come with you. Entering sends nothing."
- A trade-off to know: on Home the words are kept on the device; in the room they are kept in the tab, as every room
  draft is today. Closing the tab while in the room lets them go.

The Room is today's Room, unchanged. Nothing outside `src/next/` changed.

## Checks run (cloud session, simulated evidence only)

Unit tests for the plan and the address; `e2e-next/room-entry.spec.ts` (six tests): the note, the carry with no write
made, Send disabled until a recipient is chosen, no microphone asked and no call joined, a room's own draft never
written over, and an empty entry unchanged.

## Not done here

- Live (local) evidence, and two real people in one room: this session has no Docker.
- The goal's checks on sending inside the room (one message, a visible acknowledgment, a failed send keeping its text,
  the "can you send me the brief?" regression, `joinStands`) are today's Room's own behaviours with their own tests in
  `e2e/`; the pilot adds no second path for them, and none was re-proved here from the pilot's entry.
- The entrance on the pilot's Studio waits for VP-08, where that Studio is built.
- The Room's words for the carried draft are its own ("recovered draft"); changing them is a change to today's Room.
