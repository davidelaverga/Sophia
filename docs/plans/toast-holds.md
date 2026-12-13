# The toast waits while it is attended

## What was wrong

- A toast left after eight seconds whatever the person was doing (`Toast.tsx`, `SHOWN_MS`): reading it under the
  pointer, or with the focus on its press. Its press (Undo, Try again, Rejoin) went with it, so a person on the way to
  it by Tab could lose it under their finger. Read in the code on 2026-12-10 (the «Say less» review, §5); measured in a
  browser on 2026-12-11: under the pointer from its second second, the toast was gone at 8.1 s.

## What changes

- **Its time waits while it is pointed at or holds the focus**, and runs out what was left once it is neither
  (`toast-clock.ts`, `holdable`). Nothing is added to what it had: held at 2 s, it has 6 s on release.
- **The line along its foot waits with it** (`.toast[data-held] .toast-time`, paused), so the time drawn is the time
  left.
- **The toast keeps its own time** (`useShownTime` in `Toast.tsx`), since it is what is pointed at; `useToast` keeps
  the notice and no timer. The time runs from the notice alone, not from `onHide`'s identity.
- A notice that comes under the pointer, or while the last one's press has the focus, starts held.
- A finger's tap leaves `:hover` on what it touched, so that state is asked only where a pointer hovers
  (`(hover: hover)`); a finger holds the toast while it is down, by the pointer's own enter and leave.

## What stays

- Eight seconds, one at a time, a new one replaces the last (and starts its time anew).
- `role="status"`, its words, its place over the floor and clear of an open sheet (toast-over-sheet.md).
- Rejoin lives as long as the toast does (call-ends-on-open.md): now as long as it is shown, held or not.
- No press to close it, no Escape: with the focus on its press, the press or Tab ends the hold.

## Left out, on purpose

- **`viewport-fit=cover`** (the same review's §5). The styles read the top and bottom insets in nine places and no
  left or right inset anywhere: with `cover`, a phone on its side would draw the header and the gutters under the
  notch. It needs the side insets first and a real phone to look at; neither is here.

## Checked

- `src/app/toast-clock.test.ts`: runs out once; held, it keeps what was left however long; a second hold or a release
  with nothing held changes nothing; cancelled, it never ends.
- `e2e/toast-holds.spec.ts`, on Playwright's clock: left alone it goes at eight seconds; pointed at it is there thirty
  seconds later with its line paused, and goes within eight once left. Not run on this machine (the guards hold
  Playwright while another browser is open): its first run is CI's.
- In a browser at the fixture page (`room.html?people=2&padlock=call`), real time: left alone, gone at 8.1 s; pointed
  at from 2.1 s, still shown at 11.1 s and gone 6.1 s after the pointer left (5.9 s were left); with the focus on a
  press inside it from 1.1 s, still shown at 10.1 s and gone 7.0 s after the focus left (6.9 s were left). The page
  had no system focus, so the focus events of that last one were dispatched by hand.

## Not verified

- A real Tab to a real Undo (the personal space's «kept» notice), a screen reader, a phone.

## After the review (independent reader, 2026-12-13, before the push)

No P1 or P2. Three P3s, all taken:

- A comment line was 192 columns; it is rewrapped.
- On a touch screen whose main pointer hovers, a tap left `:hover` on the toast, so a new notice, or a blur, could
  hold it with no leave to come. The pointer is now kept by the toast's own enter and leave, never by `:hover`.
- A notice that came while the last one's Undo had the focus kept that same button as where its Undo hands the focus
  back, and the button goes with the toast. It now keeps the last notice's place instead.

Measured in the browser before these changes; lint, types and the unit tests after.

## After the first CI run

- On the room page, both cases timed out at 30 s. `page.clock.runFor` runs every frame in between, and 8 s and 30 s of the room's frames outlast the test's own time on CI. The cases now use `fastForward`, which jumps the clock and fires the toast's one timer when it falls due. The held case also checks that the toast is still held after its 30 s.
- In the desktop app's pane, with real time, the pointer held over the toast for 7 s past its eight kept it shown and held (`data-held`), so the hold itself was not at fault.
