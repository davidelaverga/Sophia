# VP-05, attempt 1: decide port, rules baseline, guarded wrapper

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/vp-05-decide-port`. Status: ready for Davide's review.

## What exists

Everything is new and lives under `apps/studio/src/next/`. No existing file, package or lockfile changed.

- `home/candidates.ts`: the `Candidate` type and its kinds (contract 04 §1).
- `decide/rules.ts`: the ordering rules of 04 §4 as pure functions (`orderCandidates`, `leadOf`, `split`, `place`,
  `applyRanking`).
- `decide/port.ts`: the `DecidePort` interface and `guarded`, which enforces the 400 ms deadline, the fallback, the
  log and the context check.
- `decide/adapters/rules-adapter.ts` and `decide/adapters/replayed.ts`: the two adapters that need no network.

Nothing calls a model and nothing is wired into a surface yet.

## Behaviour worth knowing

- `guarded(...).decide` rejects only for a context it refuses to pass on (a string or key over 40 characters, or a
  value that is not a primitive). Every other failure resolves and is logged with a reason.
- On a fallback, each question is put to the fallback on its own. A question the fallback cannot answer validly is
  absent from `answers`; the caller keeps its own rules default. The rules adapter answers `choice` questions only.
- A caller abort mid-flight settles at once with reason `aborted`.
- `applyRanking` is a permutation of what it is given: the lead and every hard item keep their places.

## Checks run in the cloud session

- `node --test "apps/studio/src/next/**/*.test.ts"`: 55 of 55 pass.
- `pnpm lint`, `pnpm format:check`, `pnpm --filter @sophia/studio run typecheck`: pass.
- `pnpm check` was not run: the session has no Docker and no pinned dsh. CI on the pull request is the evidence.

## Review

An independent read-only review found two blocking faults (a malformed adapter result and an unanswerable fallback
question both made `decide` reject with nothing logged) and two tests that could not fail. All four are fixed, and the
deadline test was confirmed to fail when the deadline is changed to 300 ms.

## Open

- An item whose time has already passed counts as hard ("within the hour" read literally). Davide to confirm.
- The rules adapter's single answer ranks by kind only; within a kind it takes the first offered. `orderCandidates`
  is the authority for full ordering.
- `applyRanking` decides hard items with the `now` it is given; callers pass the same `now` they ordered with.
