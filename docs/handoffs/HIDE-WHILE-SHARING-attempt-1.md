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

## Codex's two P1s and the P2 (2026-12-13)

- **P1, a new tab showed the space before the sharing tab answered.** A tab now counts as `asking` until its first
  «who shares?» has had `ANSWER_MS` to be answered: `screenTabs().state()` is `shared`, `asking` or `none`. The places
  get `{ locked: true, by: 'asking' }`, so nothing personal is read or shown. They say nothing about why, since usually
  nobody is sharing: `lockedBy` reads null, so the door and Needs you look as they do while loading. `useShutSpace`
  doesn't send someone on Personal back Home while the tabs are asked.
  - `screen-shared.test.ts`:
    - a channel whose posts arrive later than the next read, as a real BroadcastChannel's do;
    - the first read waits `ANSWER_MS` when nobody shares.
  - `lock.test.ts`: `asking`. A control mutant that ignores `asking` fails the 2 new channel cases.
- **P2, the late copy's guard.** `lockedNow` now also reads the browser's shares live, so a copy that lands after a
  share began in this tab or another is emptied.
- **P1, the browser checks.** Run in the desktop app's pane: `vite.app.config.ts` on 5198, Davide's synthetic session,
  `work=lost`.
  - Tab 1 joined Fixture project's room and pressed «Share your screen».
  - Tab 2 opened Home (1280 wide): the door read «Open · Hidden while you share your screen».
    `appFixture.asked` held no `/api/v1/personal`.
  - Tab 2 reloaded during the share: the same, and still no personal read.
  - At 390×844, reloaded during the share: Needs you read «Hidden while you share your screen.», and so did the door.
    No personal read.
  - «Stop sharing» in tab 1: tab 2 asked `GET /api/v1/personal` (the fixture doesn't serve it; that's the fixture's
    limit) and the hidden lines went.
  - The `asking` window itself (the first 400 ms) couldn't be seen from outside the page. Its wording is the unit tests'.
- Still not run here: the e2e specs (Opera is open). The light theme.

## Codex's P1 on a slow sharing tab (2026-12-13, second round)

- **A missed answer dropped a share that was still running.** A sharing tab whose main thread was held up past
  `ANSWER_MS` was taken to be gone when another tab came back into sight, so that tab read and showed the space while
  the screen was still captured. A share heard of is now let go only when its tab says it stopped, or on a reliable
  sign that the tab is gone. While it shares, a tab holds a Web Lock (`sophia.screen.v1.<tab>`), which the browser
  releases if the page dies, and a silent tab's share is dropped only once `navigator.locks.query()` no longer lists
  that lock. Where the browser has no Web Locks, the share is kept; a reload asks afresh. The lock is taken and
  released as `draft.ts` reads Web Locks. A request still in flight that is no longer wanted lets the lock go as it
  comes.
- `screen-shared.test.ts` has three new cases:
  - a tab too busy to hear anything keeps the space hidden while it holds its lock, its late answer keeps it, and its
    stop lets the space show;
  - without Web Locks, a crashed tab's share is kept and a fresh tab hears none;
  - the crash case now drops the share because its lock is gone.

  A control mutant that drops every silent tab, as before, fails 2 cases.
- In the desktop app's pane, against `vite.app.config.ts`:
  - Tab 1 shared its screen in Fixture project's room, and `navigator.locks.query()` listed its lock.
  - Tab 2 on Home asked again (its page made visible) while tab 1's main thread was held for 2.5 s. Tab 1's answer
    came 2505 ms after the question.
  - For the 4 s sampled every 100 ms, Home kept both «Hidden while you share your screen» lines, and no
    `/api/v1/personal` read was asked.
- Lint, the Studio's types and Prettier clean; Studio unit tests 2800 of 2802 (the 2 Windows-only failures as before).

## Codex's P1 on a new tab's first question (2026-12-13, third round)

- **A tab that opened while the sharing tab was busy had no share to keep.** Its `known.others` was empty, so the lock
  check of the last round had nothing to look at, and once the time to answer ran out the space showed. The locks held
  are now the browser's own answer: after each round's time `holders()` lists the tabs that hold a share lock, and
  each one counts as sharing whether its message came or not. A silent tab is still let go only once its lock is gone.
  A first question counts as asking until the locks are read, so nothing shows in between. Where Web Locks are missing,
  `holders()` answers null: a share heard of is kept, and none is added.
- New unit case: a tab opens while the sharing tab is too busy to hear anything. It is still hidden after
  `ANSWER_MS`, from the lock, and shows the space only once the share stops. A control mutant that adds no lock holders
  fails it.
- In the desktop app's pane, against `vite.app.config.ts`:
  - Tab 1 shared its screen, then its main thread was held for 7 s. Tab 2 reloaded Home at once.
  - At 4 s Home had both «Hidden while you share your screen» lines, and none of its 9 requests read `/api/v1/personal`.
  - After «Stop sharing» the lock was gone. Tab 2 reloaded, and the hidden lines were gone and `/api/v1/personal` was
    read.
- Lint, the Studio's types and Prettier clean; Studio unit tests 2801 of 2803 (the 2 Windows-only failures as before).

## CI after the third round (2026-12-13)

- **Two room checks failed, both from the 400 ms a new tab waited.** The tab asked only once Home appeared, and for
  400 ms the space counted as shut. The reads already made were dropped (SignedIn forgets what was read while shut) and
  then made again:
  - `app-auth.spec.ts:696`: her light went from 0.49 to 0.00 as it reached Personal, and rose again.
  - `mentions.spec.ts:921`: the earlier cursor's needs read was forgotten, leaving 1 variant where the test keeps 2.
- **The fix:**
  - A first question reads the locks at once. Each tab that shares holds its own lock, so the answer needn't wait for
    words. None held: the space shows. One held: hidden, as before.
  - The question goes out as the page starts: `main.tsx`, the app fixture and the room fixture call
    `browserScreens.start()`. Not when the module loads, because a node test that imports it would keep a
    BroadcastChannel open.
  - Where Web Locks are missing, nothing changes: the 400 ms wait stays.
- **Unit tests:**
  - New: with no lock held, a new tab shows the space on its first read. With one held, it is hidden on its first
    read, before any answer.
  - The tests of the 400 ms wait now run without locks, where that wait still applies.
  - A control mutant that skips the immediate read fails the first new test.
- **In the desktop app's pane** (`vite.app.config.ts`, hidden pane):
  - Home: `browserScreens.shared()` was already false when Account appeared.
  - Room fixture: false on its first read.
  - The pane can't replay the light's frames: a hidden page doesn't run its animations, and with or without the fix it
    shows 0 at the first frame. CI's run is the check for that.
- Lint, the Studio's types and Prettier clean. Studio and ui unit tests 2846 of 2848, the 2 Windows-only failures as
  before.
- **Not covered:** a share that starts within about a millisecond of a new tab opening, before its lock is granted. It
  is learned from its message instead.

## Main merged in after #632, #633 and #648 (2026-12-13)

- `SignedIn.tsx`: main's lines (#632 keeps the call across projects, with no `useOneCallInSight`) without the call in
  `useProviderReturn`, as this branch has it.
- `app-auth.spec.ts`: a join says nothing here, so the checks that let the join's notice through (`JOIN_NOTICE`, from
  #632) now expect no toast at all.
- `toast-holds.spec.ts` (#648) raised its toast with a join under `padlock=call`, and neither is left here. It now
  raises the notice the room page still has: the person steps down to Viewer once Marco is an admin («… is now a
  viewer.»). In the desktop app's pane, that toast held for 10 s under the pointer with its line paused, and went once
  the pointer left.
- CI on `72e092216`: both toast checks failed at their last line, `not.toContainText` on a toast that wasn't there. The
  role notice's toast is taken off the page as it goes (the pane's check above found none), so the checks now expect no
  toast at all (`toHaveCount(0)`).
- Codex's P2 4906832762 (a lock read taken before a stop and answered after it adds the stopped share back, so the
  space stays hidden until the next round or a reload) goes to the follow-up list, by Luis's rule for P2s after the
  P1s are answered. It fails closed: the space is hidden longer, never shown during a share.

## Codex's P1 on a lock read older than a share (2026-12-16)

- Codex's P1 4905236388 (2026-12-13) had no answer. A read of the locks is answered later than it is asked. A share
  said in between was deleted by that older read, and the space showed while the screen was captured. It fails open,
  so it was fixed before the merge.
- `screen-shared.ts`: each tab's latest word is kept by the count of words heard then. A read compares with the count
  when its question was asked, and a tab that spoke since is taken at its word. The same rule covers the P2 above (a
  stop said while the locks are read), so that P2 leaves the follow-up list.
- Two unit tests, with reads that answer only when the check says so (`lateReads`). Both fail on the previous code and
  on a mutant that never takes a tab at its word. A mutant that keeps the rule only when deleting fails the stop's
  test. All 17 pass.

