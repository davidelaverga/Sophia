# VP-06, attempt 1: Home on live needs (first slice)

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/all`. Status: in progress. Both slices are built; the independent review and Davide's approval of Home are open.
Built by a Sonnet builder, re-checked by the coordinator.

## What exists

All new, under `apps/studio/src/next/home/` and `apps/studio/fixtures/next-home.*`. Nothing in the app imports it.

- `to-candidates.ts`: one need, one candidate, with a stable id. A need without a resolvable scope is dropped and
  counted, and Home says how many are not shown. Projects with a live room become `room-live` candidates.
- `sentence-view.ts`: the sentence per kind, from the words today's Home already uses (`needs-you.ts`).
- `expired.ts`: an item past its deadline never leads and never sits beside the lead. It stays under "Everything
  waiting" for three days unless the person lets it go (kept per browser), then it is not shown. Davide's decision of
  17 December.
- `build-spec.ts`: the card spec for a candidate. Every spec it builds passes `validateSpec`; the evidence label
  comes from the candidate.
- `home-view.ts`: lead, up to four beside it, the rest waiting, in the rules order (`decide/rules.ts`). No model.
- `NextHome.tsx`: the field at desktop width, one column on a phone, "Everything waiting", the hidden List view
  toggle, empty Home, the slow note after six seconds with "Stop waiting", the closed door on 401 and 403.
- `handlers.ts`: `openRecord` goes where `api/needs.ts` says the need lives; `markSeen` removes a reply; the actions
  Home does not serve yet refuse in words.

## Reused from today's Studio

`api/needs.ts` (`listNeeds`, `markNeedSeen`, `whereOf`), `app/useSlow.ts`, `features/studio/project-door.ts`,
`features/personal/needs-you.ts`, `api/reply-lost.ts`.

## Checks run

- Studio unit tests 3111 of 3111; story tests 37 of 37 with a11y; lint, format, typecheck, build pass. No pilot
  code in the production build.
- In Chrome on the fixture page at 1280 and 390 wide: five needs give five cards with the expected ids, each with a
  scope line and one lead; 44 px targets on the phone; slow note, closed door, empty Home, unknown kind, expired
  items, List view and Mark seen behave as the goal says.
- Not run: `pnpm check` (needs Docker), the local dev stack, contrast measurements, a full keyboard pass.
  Evidence: simulated.

## Findings and open points

- `parseNeedList` refuses a list that holds a need of an unknown kind, so in production an unknown kind makes Home
  say it could not read, instead of listing the need plainly. The pilot lists it plainly once it has the need, but
  the read itself is in `api/needs.ts`, outside the pilot.
- `Candidate.kind` has no value for an unknown kind; the need is carried as a plain `reply`-ranked card that keeps
  its wire kind in its id. An `other` kind would be cleaner.
- `markNeedSeen` has no idempotency key: marking twice is harmless, so "the same key" is the same need id.
- `openRecord` hands over the raw view; the `SignedIn` wiring must apply `withoutResources` as `Places` does.
- No re-read after the first read, so no "new" mark yet. `blocksOthers` is always false: no typed field says it.

## Second slice: the flag, the signed-in app, the composer and the room entrance

- `app/next.ts`: `nextOn(flag, search, kept)`. The build flag `VITE_SOPHIA_NEXT=1` makes the pilot available, the
  kept preference `sophia.next` turns it on for a person, `?next=off` hides it for that page. Until a settings
  control exists, `?next=on` sets the preference, and only where the build flag is on.
- `app/SignedIn.tsx`: one wrapper, `HomeOrPilot`, around `Places`. With the flag off it returns `Places` as before.
  The lazy import sits behind the build's own constant, so a build without the flag has no pilot chunk.
- `next/home/NextHomeMount.tsx` reads needs with today's clients and labels its cards `live`.
- `Composer`: bound to `sendPersonalTurn` with today's draft record and same-key retry (`features/personal/draft.ts`,
  `once.ts`). Words typed on Home are the same draft Personal shows. After a send it says where the answer is.
- `RoomEntrance`: names the leading card's project, else the first with a live room, else the first listed. It
  opens the project without the join request, so entering the call stays the Room's own press.
- While the pilot Home shows, `Places` is not mounted, so a top row offers Projects, Personal and "Back to today's
  Home", and a row back to a live call.
- `vite.next.config.ts`, `playwright.next.config.ts` (Chrome through `SOPHIA_CHROME`), `e2e-next/home.spec.ts`.

Checks: Studio unit tests 3166 of 3166; `e2e-next` 25 of 25 on the fixture API; today's Home specs under `e2e/`
101 of 101 with the flag off; story tests 37 of 37; lint, format, typecheck pass. Build without the flag: no pilot
code in `dist`. Build with the flag: one lazy chunk, 214 KB (65 KB gzip) and 27 KB of CSS.

Evidence: simulated. The local dev stack was not run (no Docker in the session), so "live (local)" is still owed.

Known gaps:

- In the Studio's dark appearance Sophia's light is hidden on the pilot Home (it draws a dark ground). A
  dark-appearance option for the light is approved and not built yet.
- On the signed-in fixture page the cards say `live` under a banner that says simulated.
- I-12 is not met on the pilot Home: during a call it offers only the way back to the room. I-6 contrast was not
  measured. The first-run guide does not show while the pilot Home does.
- The binding map should list `once.ts`, `write-words.ts`, `characters.ts` and `NextHomeMount`.

## Independent review and its fixes (17 December)

A Sonnet reviewer read both slices without the builders' reasoning and found six important and eight minor points.
All are fixed except where noted:

- The spec builder is total: long titles and labels are cut to the catalog's limits, and tags and web addresses in a
  need's words are put into words, so one odd need no longer turns the whole Home into the plain list.
- Home is ready only when the needs read and the projects read have both answered; a failed projects read says so.
- The pilot Home carries today's account menu and a Lock now control. A "Your data" or "Privacy" sheet asked for from
  a project opens at once: `HomeOrPilot` shows `Places` while a sheet is open.
- "Back to today's Home" is replaced by words while a call is live, because it reloads the page.
- A need of an unknown kind is an `other` candidate whose Open goes to its project or to Personal.
- Home re-reads every 20 seconds, keeps placed cards where they are, and recomputes deadlines every minute.
- Opening a reply marks it seen, as today's Home does. The let-go list is kept per account.
- Where needs are not served (`NEEDS_SHOWN`), the pilot Home is quiet and asks for nothing.
- The entrance says "Enter the room", since it opens the project and joins nothing.
- `SophiaLight` has one new optional prop, `onPaper`, approved by Davide: the pilot draws the light as on paper
  whatever the root's theme, with its own rules in `src/next/theme/orb.css`. Today's light is unchanged.

Not fixed: the let-go list is not removed at sign-out (the wipe lives in `App.tsx`, outside the pilot). The
`NEEDS_SHOWN` gate has a unit test only. `Places` stays in place of the pilot Home after a sheet until the next
move. `Places` loses its local state when the person goes to the pilot Home and back.

Checks after the fixes: Studio unit tests 3258 of 3258; `e2e-next` 39 of 39; today's Home and look specs 115 of 115
with the flag off, and the light's own specs 151 of 151; story tests 37 of 37; lint, format, typecheck pass; no
pilot code in a build without the flag. Evidence: simulated. "Live (local)" is still owed.
