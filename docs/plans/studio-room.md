# The Studio's room (prototype)

Coming into the Studio was coming to Sophia's light over an empty floor. Luis asked on 2026-12-22 for the entrance to be more impressive and immersive, and for what Blender could add. It is behind the map flag, and nothing of it is served by the API.

**What it is.** A meeting room: a round ash table, ten seats, a fluted wall with a white board, shelves, and three tall windows. It is modelled and lit in Blender (`tools/room-set/solid.py`) and drawn by the one room (`project-map.md`) with that room's own camera, so what lies on its table is on it from wherever one looks.

**A solid room with its light on it.** It has some 25,000 triangles. The light on every one of them was worked out beforehand, each light by itself: the day, the lamps of the evening, and Sophia's. The app adds them up as it draws (`scene/hall-shader.ts`), so it is the person's own hour in it, and Sophia lights the table and the wall: little before one joins, more once in the room, and more still as loud as she speaks. Whoever is heard, or has the floor, has a warm light on the table before them.

**Coming in.** From any other section the room comes up while the project's pieces fly from where they stood and land on the table. Her light wakes last. Before one joins the project lies there as a model; once there are people the table is theirs.

**People.** Each figure (`table-figures.md`) has a seat in the room, turned to whoever looks: the table and the chairs hide of someone what they would. The page keeps where each is, with their name before them, which is as large from near as from afar. Nobody moves when someone else sits down. With more than eight people, or none with a figure, they are where they were before.

**What people do is seen on them.** Nothing moves by itself: each is one thing that person did.

| They | In the room |
|---|---|
| speak | their light on the table goes with their voice and sends waves toward the middle; the others look at them; the eye leans a little to them |
| react | the figure does it (`figure/gestures.ts`): nods, sways, laughs, claps in little hops, starts, or jumps, with bits that fall on the table; the emoji comes out of their head |
| write to the room | a note over their head for as long as it takes to read (`figure/said.ts`); a question also tilts the head and lifts the brows |
| ask Sophia in writing | the note goes to her light |
| raise a hand | they stand, with a hand over them until it is lowered |

Sophia's orb is hers alone: nobody else has one over them. What is said aloud is not a note; it is the captions'. A screen reader has all of it where it always was: the chat, and the log of reactions, which are then not seen twice.

**The eye** (`map/set/eye.ts`, `look.ts`). In the room a drag looks around, the wheel comes nearer, and a press on someone goes to them; Esc or "Back to your seat" goes back. It stays inside the walls, over the table and out of Sophia's light. Until one moves it, the section's own camera has it, so coming in is one flight.

**Two views.** From the table's near side on a wide stage; from higher on an upright one, with the words on the floor under the table. When the chat is open or the stage is narrow the eye goes farther back, so that all eight seats are in sight.

**What stands before it.** Behind video, a shared screen or the Build lens the room goes out of focus, as behind a camera.

**Where it can't be.** Without WebGL, or while the room is not here, or if it can't be read, the Studio is as it was. With less motion it is simply there. It is asked for a moment after another section of the project has opened, and not where the system asks for less data.

**Weight.** 293 KB of pictures and 231 KB of shape once compressed, for both views: the pictures there were before took 429 KB for the two.

**What it costs to draw** (Luis, 2026-12-23: a product only good machines can run is worth nothing). At 1920 x 1080, on one card and in one session, so that its own speed is the same for all:

| The room, each time it is drawn | |
|---|---|
| as it was: over the floor nobody sees, with eight places for each dot | 0.053 ms |
| as it is: the picture alone | 0.031 ms |
| as a solid one, 56,000 triangles with its light baked, four places for each dot | 0.042 ms |

- With nobody speaking and nothing moving, nothing is drawn.
- A face that was drawn is kept and shown again: seven people, one always speaking, went from 153 drawings a second to between 10 and 19.
- A card that takes over 14 ms for the first drawings is spared: one dot for each of the page's, half the places, voices at half the pace, and figures that sit still. Tried with a card made to answer late, not with a slow one.
- These are a very fast card's times: they compare one way with another, and say nothing of how a modest one does. **Before the room is a solid one in the product it has to hold 30 a second on integrated graphics.**

**Not measured yet.** A modest laptop, a real phone and a slow network.

**For Davide.** Whether the Studio has a place of its own in the one room, where every other section is the same floor. New words, to be approved: "Back to your seat", and for the keyboard and a screen reader "Look at Marco".
