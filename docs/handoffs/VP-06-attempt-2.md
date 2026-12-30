# VP-06, attempt 2: Home, second candidate

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/all`. Status: built and reviewed; Davide's approval of this
candidate is open. It follows his words on the first Home (17 December): the cards all look the same and too minimal,
and the field lacks the depth of the canvas the design direction describes.

## What changed

- Four card weights (design 02): a pill card (one sentence, one press), a sentence with evidence tiles, a media card
  for a live room with the people in it, and the lead with its tiles. `home/evidence-view.ts` makes the tiles from what
  a need already carries (time left, when asked, a mention's own words).
- The source is in the sentence: a mark per kind (`surface/components/Mark.tsx`) replaces the identical dot. The
  evidence label is the first word of the scope line and is not shown at all when the evidence is live.
- The field has depth: an aura and a mist behind the cards, Sophia's light larger, two cards drawn further back.
  The dock's ground is a full-width mist that fades in, with no edge.
- The arrangement is looser: at desk width the lead stands in the middle, two cards on each side with uneven tops.
  `home/arrange.ts` (pure) and `home/use-arrange.ts` lift each lower card under its own neighbour.
- Focus in place: pressing a card brings it forward as a dialog over a blurred field (`FocusView.tsx`, `CardSlot.tsx`).
  Esc, Close and the veil close it; the focus stays inside and returns to the card.
- The private aside (`Aside`, `home/aside-words.ts`): on the lead only, what else waits on the person in that project.

## Differences from the sealed pack

- The catalog has twelve components (`Aside` and `People` added); contract 04 says ten. The pack is not edited.
- New tokens in `sophia-violet.tokens.json`: atmosphere mist, aura and veil, card faces, marks, media, four shadows,
  two blurs.

## Checks run (cloud session, simulated evidence only)

3317 Studio unit tests, 45 story tests, 39 `e2e-next` tests, 125 flag-off browser tests (`e2e/home*`,
`e2e/next-look.spec.ts`, `e2e/next-home.spec.ts`), typecheck, oxlint, prettier: green. `pnpm check` cannot run here
(no Docker). No "live (local)" evidence yet. Contrast was looked at, not measured.

An independent review returned twelve findings; ten are fixed in `3295e24`.

## Known gaps

- Words on a card cannot be selected (the whole card is its opener); the opener's description may be read twice by a
  screen reader.
- The page behind an open focus view can still be scrolled.
- A simulated room card says "Live now" after its scope line says "simulated".
- The focus view shows only what a need carries; there is no richer record behind it yet.
- The media card draws a violet picture, not a real image: a room has none to give.
