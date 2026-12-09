# Handoff: Hidden while you share your screen, attempt 1

Goal and attempt: HIDE-WHILE-SHARING (`docs/plans/hide-while-sharing.md`; Luis 2026-12-08, «¿Por qué no ocultar
automáticamente cuando se comparte pantalla y ya?», then «Sí, empieza»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/hide-while-sharing` from
`origin/main` `8be0f9cd3`.
Changed files: Studio only.

- New: `screen-shared.ts` and its test (which tabs of this browser share a screen).
- Changed:
  - the lock: `lock.ts`, `useLock.ts` (`useScreenShared`);
  - where it is read: `SignedIn.tsx` (`useShownLock`), `Places.tsx`, `PlaceDialogs.tsx`, `Welcome.tsx`, `NeedsYou.tsx`;
  - its words: `places-view.ts`, `notice-view.ts`.
- Fixtures: `room.tsx` (`padlock=call` is now `padlock=screen`), `home.tsx`.
- E2E:
  - `lock-notice-on-join.spec.ts` removed, since its subject is gone;
  - `mentions.spec.ts`: its call check is now the share's;
  - `app-auth.spec.ts`: no join toast to filter out.

## Outcome

- **A call shuts nothing.** The padlock is the person's alone.
- **A screen shared from a call hides the personal space in every tab of this browser**, as the padlock does, while the
  share lasts. When it stops, the space shows again by itself.
- **The words.** Home's door, the Work edge and «Needs you» say «Hidden while you share your screen», and so does the
  toast when Personal is asked for.
- **L during a share** locks the padlock, and it stays locked after the share.
- **A stored `room` lock** from before opens: it was never the person's.

## Evidence

- `screen-shared.test.ts`: 8 cases.
  - A share is heard, and so is its end.
  - A tab that opens asks, and hears it.
  - A tab that goes away says it stopped.
  - A crashed sharing tab is dropped only after a tab back in sight gets no answer in `ANSWER_MS`, never before.
  - A tab back from the back-forward cache says it shares again.
  - Listeners are told only on change.
  - Without a channel, only this tab's share counts.
- `lock.test.ts`: `room` reads open; `shownLock` keeps the padlock above a share.
- Studio unit tests: 2770 of 2772 pass. The 2 that fail compare paths with `/` and fail on Windows only
  (`attention.test.ts`, `browser-imports.test.ts`).
- `pnpm lint`, the Studio's `tsc` and Prettier are clean.

## Not checked here

- **The browser checks.** The e2e specs changed above run only in CI: Opera was open on Luis's machine, and Playwright
  doesn't run then.
- **Measurements at 1280×800 and 390×844, dark and light.** Not taken, for the same reason. The words take the place of
  existing ones in the same elements: the door's meta, the edge's tip, Needs you's quiet line, the toast.
- **The real share across two tabs.** A real LiveKit share in one tab with Home open in another isn't checked; the
  module's own tests cover the channel.
