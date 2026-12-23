# The Studio's room (prototype)

Coming into the Studio was coming to Sophia's light over an empty floor. Luis asked on 2026-12-22 for the entrance to be more impressive and immersive, and for what Blender could add. It is behind the map flag, and nothing of it is served by the API.

**What it is.** A meeting room: a round ash table, ten seats, a fluted wall with a white board, shelves, and three tall windows. It is modelled and lit in Blender (`tools/room-set/solid.py`) and drawn by the one room (`project-map.md`) with that room's own camera, so what lies on its table is on it from wherever one looks.

**A solid room with its light on it.** It has some 25,000 triangles. The light on every one of them was worked out beforehand, each light by itself: the day, the lamps of the evening, and Sophia's. The app adds them up as it draws (`scene/hall-shader.ts`), so it is the person's own hour in it, and Sophia lights the table and the wall: little before one joins, more once in the room, and more still as loud as she speaks. Whoever is heard, or has the floor, has a warm light on the table before them.

**Coming in.** From any other section the room comes up while the project's pieces fly from where they stood and land on the table, and they stay there during the call: they are what the people sit at. Her light wakes last.

**People.** Each figure (`table-figures.md`) has a seat in the room, turned to whoever looks: the table and the chairs hide of someone what they would. The page keeps where each is, with their name before them, which is as large from near as from afar. Nobody moves when someone else sits down. With more than eight people, or none with a figure, they are where they were before.

**What people do is seen on them.** Nothing moves by itself: each is one thing that person did.

| They | In the room |
|---|---|
| speak | their light on the table goes with their voice and sends waves toward the middle, and their name's card is edged in it; the others turn to them; the eye leans a little to them |
| react | the figure does it (`figure/gestures.ts`): nods, sways, laughs, claps in little hops, starts, or jumps, with bits that fall on the table; the emoji comes out of their head |
| write to the room | a note over their head for as long as it takes to read (`figure/said.ts`); a question also tilts the head and lifts the brows |
| ask Sophia in writing | the note goes to her light |
| raise a hand | they stand, with a hand over them until it is lowered |

**Where they look** (`figure/regard.ts`, Luis 2026-12-23). The table above is what a person did. This is not: it is how people sit at a table, the same for all of them, and it says nothing of what the person themself looks at.

- Someone speaks: the others turn to them, head and body, each a moment after the other. Now and then one glances at what lies on the table, or nods.
- Who speaks looks round at the others, and at the table.
- Nobody speaks: they look at what lies on the table, at each other and at Sophia. With nothing on it nobody looks down.
- Before the board they look at what hangs on it, and turn to who speaks.
- With less motion, or on a slow card, they sit still.

Sophia's orb is hers alone: nobody else has one over them. What is said aloud is not a note; it is the captions'. A screen reader has all of it where it always was: the chat, and the log of reactions, which are then not seen twice.

**The eye** (`map/set/eye.ts`, `look.ts`). In the room a drag looks around, the wheel comes nearer, and a press on someone goes to them; Esc or "Back to your seat" goes back. It stays inside the walls, over the table and out of Sophia's light. Until one moves it, the section's own camera has it, so coming in is one flight.

**What is read in it** (Luis, 2026-12-23: in the evening the words were lost on the wood and on the wall). How the room is, and what Sophia says of it, is written on the board behind her, so it lies over nothing on the table; on a phone it is on the floor before it. Each person has their name on a card. In the evening the lamps are turned up, more in Goals and Tasks than in the Studio, and the wall under the ceiling has more light at any hour, for the bar. Measured on captures at 21:00 and at 11:00: at least 5:1 for what is small, and 12:1 on the board; the bar is over no edge of it.

**The board, while people talk** (`map/set/board.ts`, `MeetingBoard.tsx`). It said "The floor is open", and what people asked was gone with the note over their head. Now what is asked stays: once the note has been read it goes from them to the board, or from Sophia's light if it was for her. Beside it is what is under way in the project, with who has it, and what was seen under way in this call and is done.

- Only what the project has. It says who asked, and never that something was or wasn't answered: nothing tells that.
- It holds what there is room for: the last questions, and with none yet the work has all of the board. How the room is goes to its upper corner.
- **It is ink on the board, and not words over the room** (Luis, 2026-12-23: from near, the words lay over Sophia's light). `map/set/ink.ts` says where each word goes and makes one picture of it, and the room draws that on the board's own face (`scene/hall-shader.ts`). So her light, a head or a chair before the board hides what is behind it, and it is in its place from any side and any distance. How the room is is written there too, before the call as well.
- The page keeps the same line for a screen reader, and shows it once its press has the focus. A line with something to press is the page's own.
- A question on its way goes to where its line is at each moment, also while the eye moves, and the board has it from there on.
- Under the app's bar the ink goes out: two texts are never one over the other. Once one has moved the eye the lens bar goes out as well, and "Back to your seat" is at the upper corner, before nothing.
- Of this call only: with the call left, the board is clean. A guest has none. A screen reader has the same in the chat and in Tasks.

**Two views.** From the table's near side on a wide stage; from higher on an upright one, with the words on the floor under the table. When the chat is open or the stage is narrow the eye goes farther back, so that all eight seats are in sight.

**Goals on the table, Tasks on the board.** On a desk these two sections have the same room round what they set out (`map/set/lie.ts`). The map is one plane that everything stands on: the room is put round it so that this plane is the top of the table, or the face of the board. The pieces, their words, the field, the list and the keyboard are the ones there were.

| Section | In the room |
|---|---|
| Goals | the table from above, each goal a pile on it with its name before it, and the people round it; the goal that is open has the table to itself |
| Tasks | the board, each group a column and each task a card with its own words (`order-board.ts`); the people have turned round to it |

- Going from one to the other the eye gets up from the table and the layers of each pile fly to the board as cards. It never goes under the table.
- A column with more than fits says how many ("+6"), and a press has all of them on the board. A task that is open grows beside its column, and the board keeps still.
- Everyone turns to the board because the section is there: it doesn't say what each of them looks at.
- As a list and on a phone there is no room: that is the plain view.

**Home, your own study, before the room everybody meets in** (Luis, 2026-12-23: "a point before one comes to the room, with one's own section: today, what waits"; `map/set/desk.ts`, `map/Day.tsx`, `map/day.ts`, `next/home/home-room.css`). It is another place: a desk with Sophia's light over it, a window, a wall with one's day on it, and a door that stands open to the meeting room.

- At the left of the wall is what waits on the person: the first in full with its press, and the rest a line each. A line that is pressed is the first. What is open is come nearer to, and has all of the wall.
- At the right is the day: who is in a room right now, today's meetings of every project (with none left, the next there is), and the person's own tasks. Only what the records say (`next_session`, `room.people`, and the tasks whose executor is theirs).
- The way in is at the door. Going in, the eye goes to the door, and through its light it is in the room (`map/set/door.ts`, `passing` in `scene/hall.ts`). The project isn't on the desk: it is through the door.
- With the room clear, on a phone and with no WebGL, Home is as it was.

**Three buildings, and a person's own way with them** (Luis, 2026-12-23; `map/set/office.ts`, `Furnish.tsx`, `tools/room-set/{meeting,looks,study}.py`). A project meets in the gallery (fluted plaster and ash), the garden (limewash, clay and arches onto green) or the library (green panels, walnut and leather). The table, the seats, the board, the shelves and the windows are in the same place in all three, so everything the app has in the room is where it was.

- Which one is a project's comes from its address: always the same, for everybody in it.
- "Your office" furnishes it, as "Your figure" makes one's figure: the building, whose table and chairs stand in it, and the colours of the chairs and of the walls. It is seen in the room as it is picked. A build carries each building in parts (building, table, chairs, ceiling), so one can have the chairs of one in another, and what isn't used isn't downloaded.
- The walls take their colour up to a rail at 2.6 m and stay light over it: the app's bar is read against that.
- It is kept on this device, and only that person sees it, until the project and the profile have a place for it. That is the API's to give.

**Her light is on the room** (Luis, 2026-12-23: it didn't touch the world). It is a pool on the wood about her, given back along the grain toward the one who looks, and it is on the chairs, the board's foot and who sits near; it is there while she is awake, and more the louder she is (`HERS` in `scene/hall.ts`, `HALL_FRAGMENT`).

**The table is clear in the Studio** (Luis, 2026-12-23: neither the slabs of the map nor trays of marbles were liked there). The map's own pieces are on the table in Goals and Map, where they have their words. What lies on it in the Studio is to be chosen.

**Map, all of the table from over it.** On a desk (`map/order-round.ts`) every goal is in one row across the table, and what someone has under way lies before them, as cards do. Whose it is comes from the records: who runs the assignment (`executor.owner_id`), else the person the plan names, matched with who is in the call by their account. What waits on you is on your own side; what Sophia has is hers. Who has something and isn't here has a free chair with their name and nobody on it: that says it is theirs, not that they came. What nobody has, isn't begun or is done stays with its goal. More than fits is one pile that says how many are under it.

- At rest there are no lines. Point at a goal, a card or a name and only its own threads are drawn, end to end, and the rest steps back.
- With more than eight goals there is no room for them on the table, and the map is the clear one.

**Knowledge, on the shelves.** On a desk (`map/order-shelf.ts`) every report stands with its cover to you, its name and its day on it, the last one first, on the two shelves that are kept for them. Who is at the table has turned to them. One that is open comes out before the rest, with what it cites round it. More than fourteen are counted, and a press has them all on the floor. In the clear view the covers are the same, with nothing round them.

**Updates, on the ledge of the window.** On a desk (`map/order-ledge.ts`) what changed since the person last looked stands on the ledge, what waits on them first, each saying what became of it, and what is new and is no piece is on a note over it. The fewer they are the wider each is. More than it holds are counted, and a press has them all on the floor. With nothing new the ledge is empty. By night the bar over the dark glass has the room's own air behind its words.

**Projects, a room for each** (`map/rooms.ts`, `scene/rooming.ts`, `use-rooms.ts`). On a desk every project is the same room, seen straight on and from over its front wall, which is cut down to a kerb: its goals are on its table and its name is before it. They stand in the list's order, up to four in a row, and from nine on in two rows of six; a list of more than twelve is a list.

- A room with people in it now has its lamps on, a light on the table for each of them, and Sophia's own while she is there. By night the others are dark. Pointed at, a room has its lamps on, and nobody's light.
- Going into one, the eye goes down to that very room, and its front wall is up again once one is in. Coming out, one rises from the room one was in and the others come into sight. What is before the eye stays in sight all the way (`set/lie.ts`, `outOrIn`), and what lies on the tables is out of sight meanwhile.
- It is the one shape, drawn once for each: nothing more is read or kept.
- In the clear view they are on the floor, as they were, and straight.

**The room is the way about it** (`map/set/places-in.ts`, `RoomPlaces.tsx`). What in it is a section's own place says so under the pointer: the board is Tasks, the table is the map, the shelves are Knowledge and the windows are Updates. The light goes to it, all else is a little less lit, and its name is on its edge. A press goes there: it is the bar's own link, so nothing is offered that the bar doesn't, and whoever has no pointer has the bar. Not while something is open, and not by touch, where there is nothing to point with.

**The way from one place to another is the room's own.** One eye goes, and looks where it goes. No wall is ever before it: one that has gone back beyond the wall sees what is in the room. The name of who speaks waits until it is there.

**Clear view.** A press in any section opens the room: the eye goes up, the walls lie down, people and table go down, and the same pieces are left on a clean floor. In Map (`map/order-clear.ts`) each goal is then a line read from its left: what it is for, what is done, what is under way, what is left, each with who has it, and what came of it. In Goals each is its name and one strip of its work, all as long, so how far it is, is how much of that is built; Tasks has its columns. All of it is seen from straight over it, one goal that is open too. In the Studio it is Sophia's light and who is there, and nothing else. It holds for the whole app, Home and the Studio too, and is kept on the device (`map/room-view.ts`); "Room view" has the walls up again. Nobody leaves the call by it. It is also the way out for a machine the room is too much for.

**From one place to another.** The room is kept still for whoever has it next, and where no section has it (Personal) it goes as it was last seen, while the pieces leave the table. One comes into it at one's seat, over the table, whatever way the map's camera travels. Her light goes from place to place and never goes out: the page's own orb takes over only once all of it is there. Words and names wait until the eye is all but there.

**People do what their person does.** Someone who joins comes up onto their seat, one after another, and says hello; who leaves goes down from it. A raised hand is their own arm, the one that hung at their side, up for as long as they ask, with a wave now and then; they sit up for it and, while nobody speaks, the rest look at them. Reactions have hands too: a clap, both arms up, hands to the chest.

**In a small window.** Seen at 1280 x 720: what is on a card is written as large as it can be read however far it is (some 11 px), and what its colour already says is left out; the board has its lines closer together. A notice is at the corner, and not over the table.

**What stands before it.** Behind video, a shared screen or the Build lens the room goes out of focus, as behind a camera.

**Where it can't be.** Without WebGL, or while the room is not here, or if it can't be read, the Studio is as it was. With less motion it is simply there. It is asked for a moment after another section of the project has opened, and not where the system asks for less data.

**Weight.** 293 KB of pictures and 231 KB of shape once compressed, for both views: the pictures there were before took 429 KB for the two.

**What it costs to draw** (Luis, 2026-12-23: a product only good machines can run is worth nothing). At 1920 x 1080 on a very fast card that was mostly idle, so only good for comparing one with another:

| | Drawn | The room, each time |
|---|---|---|
| Studio, people speaking in turns | 36 times a second | 0.05 ms |
| Map, on the table or clear, nobody speaking and nothing moving | not at all | |
| Goals and Tasks, nothing moving | less than once a second | 0.05 to 0.12 ms |
| Between Tasks and Goals | every frame, for 1.3 s | 0.08 ms, and 0.44 ms with all that flies |

- With nobody speaking and nothing moving, nothing is drawn.
- A face that was drawn is kept and shown again: seven people, one always speaking, went from 153 drawings a second to between 10 and 19; turning to each other and to the table takes some 45 while they take turns every two or three seconds, and few once they rest. The room itself is drawn half as often as before it: the eye's slow lean is drawn 30 times a second, and waits a moment before it goes home.
- A card that takes over 14 ms for the first drawings is spared: one dot for each of the page's, half the places, voices at half the pace, and figures that sit still. It is judged by the quickest of the last few, for a card that rested is slow only until it wakes. Tried with a card made to answer late, not with a slow one.
- These are a very fast card's times: they compare one way with another, and say nothing of how a modest one does. **Before it goes into the product it has to hold 30 a second on integrated graphics.**

- The figures' program took 30 s to be made ready the first time on this card, and held the page meanwhile. The body is now asked for in four places instead of nine: 8 to 10 s, away from the page, which goes on with people as their light until then. Home begins it, so it is ready by the Studio; the browser keeps it for the next time.

**Not measured yet.** A modest laptop, a real phone and a slow network.

**For Davide.** Whether the Studio has a place of its own in the one room, where every other section is the same floor. New words, to be approved: "Your office", "As it came", "Only you see it like this for now. It is kept on this device.", the names of the rooms, tables, chairs and colours, "Your tasks", "Nothing planned", "In … now", "Asked", "Under way" and "Marco, to Sophia" on the board, "Clear view", "Room view", "2 more under it", "Getting the figures ready…", "Back to your seat", and for the keyboard and a screen reader "Look at Marco" and "All of Complete".
