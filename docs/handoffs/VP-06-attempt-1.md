# VP-06, attempt 1: Home on live needs (first slice)

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/all`. Status: in progress. This slice is the Home on the fixture
API. The flag, the branch in `SignedIn.tsx`, the composer and the room entrance are the next slice.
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
