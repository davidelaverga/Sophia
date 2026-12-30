# Home brings only what it draws

What Home downloads was the whole app: the project's screen, the assisted design, and the library that reads and checks cards, though over the board no
card is drawn. By static imports, from the signed-in app: 782 modules (4.8 MB of source) before, 350 (1.8 MB) now.

- **The cards** (`json-render`, `zod`) come where cards are drawn (`next/surface/SurfaceHost.tsx`, lazy in `NextHome.tsx`). What only needs a card's limits, its
  words or a plain row reads them from files of their own (`limits.ts`, `host-words.ts`, `host-view.ts`); which specs become cards is `decide-surface.ts`.
- **A project's screen** is a chunk of its own (`app/project-part.ts`), had as soon as Home is quiet, so a press finds it here; at a project's own address it
  comes beside the signed-in app and not after it (`signed-in-load.ts`). Not on a connection that asks to save data.
- **The catalog of native resources** comes only where the build reads it.
- **Sentry**, where a build has crash reports on: only the four things they use of it, and not the recording of sessions.

And what it draws takes less:

- The room's board is written on one canvas, and not on a new one in each frame while it goes from one page to the next.
- The figures' pictures are kept up to some 40 MB in all; on a sharp screen they went to 126.
- Sophia's orb has as many dots as it is seen with: in a section's corner 205 across, and not 640. Off her ball only her glow is worked out.

## Whichever sheet comes last

The look (`next/room-look`) and the rest of the app are asked for apart, and a sheet stands where it came: before the others on one load and after them on
the next. Two rules that weigh the same are settled by which came last. Six did: the press that lets someone in, which was white on almost nothing; the
room's near white, which went to violet; the bar's line; and the room between the places on a phone's Home. One of each two weighs more now, and
`e2e-next/sheets-any-order.spec.ts` puts the look's sheets first and then last, by day and by night, and nothing may change.
