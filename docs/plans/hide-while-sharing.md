# Hidden while you share your screen

> 2026-12-08 · Luis: «¿Por qué un lock cuando se activa compartir pantalla? ¿Por qué no ocultar automáticamente cuando se
> comparte pantalla y ya?», then «Sí, empieza», with the words «Hidden while you share your screen.» Studio only; no
> API change.

## Before

Every call shut the personal padlock (`lock.ts`, `useLock.ts`), in case a screen was shared there. Opening it again
asked the person to confirm it's them, also after the call. While it was shut:

- Home's «Needs you» wasn't read, and neither were the room's mention markers (`needs-api.md`);
- the toast said so on every join (`lock-notice-on-join.md`).

Most calls share no screen, so the lock cost every call something to guard against a rarer case.

## Now

- **A call shuts nothing.** The padlock is the person's alone: only they shut it (L, Lock now), and only they open it.
- **A screen shared from a call in this browser hides the personal space in every tab of it**, while the share lasts:
  - nothing personal is read or kept in memory, as under the padlock;
  - Home's door, the Work edge and «Needs you» say «Hidden while you share your screen»;
  - going to Personal says it in the toast.
- **When the share stops, it shows again by itself.** Nothing to confirm: no one else could have opened it.
- **The person's own padlock stays above it.** L during a share locks the space, and it stays locked after the share.
- **A device whose padlock a call shut before this change** (stored `room`) opens again. A call no longer locks, and
  that lock was never the person's.

## How tabs hear of a share

- One BroadcastChannel, `sophia.screen.v1` (`screen-shared.ts`). A tab says when its call's screen share goes on or
  off, and off as it goes away (`pagehide`).
- A tab that opens asks who shares. So does a tab that comes back into sight.
  - A tab that doesn't answer within 400 ms is dropped: it crashed or closed without a word.
  - Until then it still counts, so a tab coming back never shows the space for a moment while a share runs.
- The page asks as it starts (`main.tsx`, `browserScreens.start()`), before Home shows. A tab that shares holds a Web
  Lock, so the first answer is the locks held, read at once. Where Web Locks are missing, a tab that opens waits the
  400 ms for words.
- A read of the locks answers later, with the locks as they were when it was asked. It never overrules what a tab said
  after the question: a share said meanwhile is kept, and a stop said meanwhile stands.
- No BroadcastChannel: only this tab's own share is known.
- The share is the browser's, not the account's: another account sharing in another tab hides this one too, since its
  screen would show it.

## Not covered

- **A screen shared from another app** (Zoom, Meet, the system's own) isn't seen by the Studio. The padlock is for
  that.
- **A share in another browser on the same computer** isn't heard either.

## Where

- `screen-shared.ts` (pure, with its env): who shares, by tab. `useScreenShared` reads it with this tab's share.
- `lock.ts`:
  - `shownLock`, the padlock or the share, as the places read it;
  - `storedLock` reads `room` as open;
  - `onCallStart` and `callFindsOpen` are gone.
- `useLock`: the padlock alone; no room, no toast.
- `SignedIn`: the shown lock reaches the projects (`PersonalLocked`) and the places.
- `Places`: a share isn't unlocked; L locks over it; Personal says why in the toast.
- Words: `places-view.ts` (`LockedBy` `screen`, the door, the Work edge), `needs-you.ts`, `notice-view.ts`.
  - The join's toast goes.
  - `UNLOCK.why` keeps only `you`.
- The room fixture's `padlock=call` becomes `padlock=screen`. The e2e checks follow: the join toast's check becomes the
  share's (`hide-while-sharing.spec.ts`), and so does the mentions check.
