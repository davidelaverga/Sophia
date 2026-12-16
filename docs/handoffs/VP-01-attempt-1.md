# VP-01, attempt 1: the violet look

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/vp-01-violet-look`. Status: waiting on Davide's choice between
two candidates for the primary pill, and his approval of the look by name.

## What exists

- `apps/studio/src/next/theme/sophia-violet.tokens.json`: the tokens, identical in every value to the mission pack's.
- `apps/studio/scripts/violet-tokens.mjs`: writes `violet.css` and `tokens.ts` from the tokens file. `--check` fails
  when either file is stale. Run with `pnpm --filter @sophia/studio violet:tokens`.
- `apps/studio/src/next/theme/field.css`: the field, the cards, the pills, the Room entrance and the composer. Every
  selector starts with `[data-next]`, so nothing reaches the current Studio.
- `apps/studio/fixtures/next-look.html` and `.tsx`: a page with fictional Finch content and both candidates side by
  side. Simulated: no account, no API.
- `apps/studio/e2e/next-look.spec.ts`: the measurements.

One existing file changed: `apps/studio/package.json` gains the `violet:tokens` script. No dependency or lockfile change.

## The two candidates

The cards are the same. Only the primary pill differs: A is ink (`#1d1b22`), B is violet (`#5546b8`).

## Checks run in the cloud session

- Playwright `next-look` spec with this machine's Chrome: 14 of 14 pass (12 desktop, 2 phone).
- `node --test "apps/studio/src/next/**/*.test.ts"`: 3 of 3 pass. `violet-tokens.mjs --check` passes.
- `pnpm lint`, `pnpm format:check`, `pnpm --filter @sophia/studio run typecheck`: pass.
- `pnpm check` was not run: the session has no Docker. CI on the pull request is the evidence.

## Found by the stricter tests

In Studio's dark appearance Sophia's light draws its own dark ground, which laid a black band over the violet field
and took the note under it to 2.7:1. The light follows the page's appearance and cannot be asked for its paper form
from the pilot without changing Studio's component. For now the field goes without the light in the dark appearance.

## Open

- Davide: candidate A or B, and approval of the look.
- Davide: whether the pilot may add a small option to `SophiaLight` so the light can show on the violet field in the
  dark appearance too. That is a change to an existing Studio file.
- The Room entrance's glow has no token yet (the design direction names it without a value).
