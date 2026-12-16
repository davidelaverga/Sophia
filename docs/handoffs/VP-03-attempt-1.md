# VP-03, attempt 1: Storybook workshop

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/vp-03-storybook`, stacked on `violet-pilot/vp-01-violet-look`.
Status: ready for Davide's review. Built by a Sonnet builder, checked by the coordinator.

## What exists

- `apps/studio/.storybook/`: Storybook 11.0.6 on `@storybook/react-vite` with the accessibility addon. One decorator
  puts every story inside `[data-next]` with the Violet tokens and the field sheet.
- `apps/studio/src/next/cards/`: the three cards of the look page as small components, each with a story, and one
  adverse story with a deliberate contrast failure. The fixture page now imports these components.
- Scripts in `apps/studio/package.json`: `storybook`, `build-storybook`, `test:stories`.

## Existing files changed

- `apps/studio/package.json`: three scripts and seven exact dev dependencies (`storybook`, `@storybook/react-vite`,
  `@storybook/addon-a11y`, `@storybook/addon-vitest` at 11.0.6; `vitest`, `@vitest/browser`,
  `@vitest/browser-playwright` at 5.1.2). `pnpm-lock.yaml` follows (54 packages).
- `pnpm-workspace.yaml`: `esbuild: false` under `allowBuilds`. Storybook brings esbuild in, and pnpm refuses a frozen
  install until its install script is ruled on. It is denied; everything below ran without it.
- `apps/studio/fixtures/next-look.tsx`: imports the cards instead of defining them.

## Differences from the goal text

- 11.0.6, not 11.0.7: 11.0.7 was published on 16 December and pnpm's one-day release-age rule holds it back.
- No MSW handlers, no components manifest and no MCP addon yet. There is no endpoint to mock until VP-04 and VP-06,
  and nothing was left half-wired.
- Story tests are not part of `pnpm check` or CI. Adding them is a CI change, which is Davide's to decide.
- `src/app/what-is-read.test.ts` forbids naming the builders in Studio's strings, so the tiles card takes the
  teammate's name as a prop: the fixture passes it, the story uses a fictional one.

## Checks run in the cloud session

- `pnpm install --frozen-lockfile`: passes.
- `pnpm run test:stories`: 3 of 3 pass with the accessibility check set to fail on a violation. With
  `STORYBOOK_ADVERSE=1` the adverse story fails on colour contrast (1.67:1), as it should.
- `pnpm run build-storybook`: succeeds. A production Studio build holds no Storybook code (searched `dist`).
- All Studio unit tests: 2857 of 2857. `pnpm lint`, `pnpm format:check`, Studio typecheck: pass.
- Look spec in Chrome: 14 of 14 (run by the builder).
- Root `tests/unit` fails on the same 22 files here as on `main`, for want of a build and Docker.
- `pnpm check` was not run: no Docker. CI on the pull request is the evidence.
