# VP-01, attempt 1: the violet look

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/vp-01-violet-look`. Status: Davide chose the ink primary pill on
16 December 2026; ready for his review.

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

## The choice made

Two candidates were shown, differing only in the primary pill: A ink (`#1d1b22`), B violet (`#5546b8`). Davide chose
A. Candidate B is deleted; the token is `pill.primary`. Violet stays for Sophia and for what is live.

## Studio's style guards

`src/app/elevation.test.ts`, `glow.test.ts` and `motion.test.ts` scan every sheet under `src/` and accept only
`theme.css` tokens, so they failed on the pilot's sheets in CI. With Davide's agreement each now leaves `src/next/`
out (one filter and a comment each), and `src/next/theme/guards.test.ts` holds the pilot's hand-written sheets to the
same rule with `--vn-` tokens: no shadow, glow, duration, easing or colour written by hand. The Room entrance's glow
became the token `shadow.roomGlow`. The tokens file therefore differs from the mission pack's copy in two places
(`pill.primary` replaces `candidate`, and `shadow.roomGlow` is new).

## Checks run in the cloud session

- Playwright `next-look` spec with this machine's Chrome: 14 of 14 pass (12 desktop, 2 phone).
- `node --test "apps/studio/src/**/*.test.ts"` (all of Studio's unit tests): 2857 of 2857 pass. `violet-tokens.mjs --check` passes.
- `pnpm lint`, `pnpm format:check`, `pnpm --filter @sophia/studio run typecheck`: pass.
- `pnpm check` was not run: the session has no Docker. CI on the pull request is the evidence.

## Found by the stricter tests

In Studio's dark appearance Sophia's light draws its own dark ground, which laid a black band over the violet field
and took the note under it to 2.7:1. The light follows the page's appearance and cannot be asked for its paper form
from the pilot without changing Studio's component. For now the field goes without the light in the dark appearance.

## Open

- Davide: whether the pilot may add a small option to `SophiaLight` so the light can show on the violet field in the
  dark appearance too. That is a change to an existing Studio file.
