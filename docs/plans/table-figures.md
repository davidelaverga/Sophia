# Figures at the table (prototype)

The people in a project's room are at the table on the canvas (`project-map.md`), each a light with their initial. A person can make a figure of themselves and sit there as it instead. Luis asked for it on 2026-12-22; it is behind the map flag, and nothing of it is served.

**What it is.** A bust in the room's own material and light, made of a few choices: skin, hair or a headscarf, its colour, clothes, their colour, glasses, a beard (`features/figure/look.ts`). A choice is a place in a short list, so a colour can be mended for everyone. It is drawn from distance fields in one shader (`shaders.ts`), with no models, pictures or outside service.

**Nobody is given one.** Without a figure of their own a person keeps their light. Making one begins as someone by chance, so nobody is told what they look like, and asks for no photo. "Be a light again" puts it away.

**What it does.** It turns to who speaks, or to Sophia's light while she does; it blinks; its mouth and the light at its foot follow its person's voice, measured in this browser. Otherwise it is still, and nothing is drawn. It never says what its person looks at, does or feels: nobody told it.

**In the Studio.** The people in the call are gathered around Sophia's light, each as their figure, and whoever has none as the light with their initial (`Gathered.tsx`; where each is comes from `gather.ts`). On a wide stage they are at her two sides, whoever is nearest to her farther from us, so her words and what she made stay between them; on a phone they are along the near side, under her line. Someone who comes or goes moves nobody to the other side. The floor is a ring under whoever has it; a raised hand stands up. With cameras or a screen, a tile without a picture shows the figure, head and shoulders; so do a pinned person and the small window. With nobody's figure made, or too many people for the stage to have as figures, the room is as it was (`Presences.tsx`). The parts are one chunk, asked for only behind the map flag (`voice/figures.tsx`).

**Where it is made.** "Your figure" in the account's menu, each choice shown on the person as they are so far.

**Where it is kept.** On this device, by account (`kept.ts`).

**Who sees it.** Everyone in a call with them, since 26 December 2026. Each page says its person's to the others in the call, in a packet on its own topic (`told.ts`), as a raised hand is said: as it comes in, to whoever
comes after, to whoever asks, and whenever it is made, changed or put away. It is kept by the sender LiveKit authenticated, so nobody gives another a figure, and for as long as the page is there. Nothing in the
API changes. **What this doesn't do:** before one joins, and on another device, a person is their light. That takes a field in the profile (request 22), which is the API's to decide, and Davide's.

**Where it can't be drawn.** With no WebGL everyone is their light. The first drawings are timed; on a card that takes over 2 ms for one the size it has at the table they are drawn plainly and sit still, lit while their person speaks. With reduced motion they sit still too.

**Measured.** Five in the Studio at 1440 × 900, one always speaking: 57 drawings a second at 1.4 ms each (397 dots across), on the machine it was made on; about one a second with reduced motion. **Not measured yet.** A modest laptop and a real phone.

**To approve, 2026-12-26.** In the figure's sheet: "Everyone in your calls sees you like this. It’s kept on this device." What it said before isn't so any more.

**Approved by Luis, 2026-12-23.** Copy: "Your figure", "You sit at the table as this. Kept on this device for now: others still see your light.", "Someone else", "Be a light again", "Figures can't be drawn on this device.", and the names of the choices.
