# Handoff: eight small moves from the «Say less, show more» measure

Goal and attempt: SAY-LESS (`docs/plans/say-less.md`), attempt 1
Human owner / executor resource: Luis (merge) / Claude Code session in worktree `Sophia-say-less`
Native session: unknown
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-say-less`, branch `studio/say-less` from `origin/main`
`5794d9bba`; not pushed
Writable scope: this worktree only (Studio code and checks, `docs/plans`, `docs/handoffs`); no API; nothing deployed,
no remote touched.
Runtime unit: Luis's Windows host. No Playwright run: Opera was open and 6.3 GB were free (the guards ask for 9 and no
Opera). Measured in the desktop app's browser pane against this worktree's fixtures server (`vite.fixtures.config.ts`,
port 5182), at 375×812 with a coarse pointer and at 1280×800.
Existing authority: Luis 2026-12-10, «Aplica las mejoras», after the review he asked for the same day.
Ending commit: the branch's one commit. Against `5794d9bba`: 17 files under `apps/studio` (14 under `src`, 3 specs) and two new notes (`docs/plans/say-less.md`, this
record).

## Outcome

Applied (the note says each in full): touch targets; Resources' summary; Updates' line as the press; search snippets
without Markdown marks; Invite's role sentence once; the Brief's kind once; two lines on a phone for a goal row's line
and a «Needs you» title; a phone's goal head one line shorter.

Left out on purpose (the note says why): Home's live room said twice, Conversations' two coverage lines, Tasks'
decision in three places, the task sheet's command twice, the phone's first task at y ≤ 320.

## Evidence

- **Measured after, in the pane (375×812, coarse pointer; hit by `elementFromPoint`)**: the project's name 129×40 (was
  124×24); Invite 40×40 (32×36); the decision pill 180×40 (182×32); «Terms» 45×36 and «Privacy notice» 88×36 under
  sign-in (33×16, 77×16), «Email me a link» over them keeps its own press; the legal mark 40×40 (16×16); Settings'
  «Terms of use» 85×40 and «Privacy notice» 92×40 (70×16, 78×16), «Your data» and «How privacy works» keep theirs;
  Resources' attention line 262×40 (255×24); Personal's «Find» 40×40 (30×28) and its bar's three presses 40×40 (28×28,
  32×28).
- **Resources** (1280 and 375): the head reads «2 hosts online»; «request» is said once in the view (the line).
- **Updates** (1280): six presses with an arrow, none with the words beside it; «Open» keeps its press. At 375 the
  presses are 47 to 86 px tall and none overlaps the next.
- **Search**, «report»: 6 hits, 0 pipes, 0 rules; the report section reads «…Pilot · Previous onboarding · Active after
  four weeks · 12 of 14 (86%) · 71% · …» (measured before the cut-end fix, which a unit test covers).
- **Invite**: one sentence at first; «From your projects» on Viewer says the viewers' and the field keeps the
  editors'; both on Viewer, one.
- **Brief**: headings «Constraint», «Observation», «Blocker»; five agreed lines under the first; no kind tags.
- **Goals at 375**: the first row's line is 32 px (two lines; it still ends in an ellipsis). **Home at 375**: no
  «Needs you» title is cut.
- **Tasks at 375**: NEXT at y=212, the plan and the outcome's press on one line (y=234 to 262), first task at y=482.
  The review's 519 was measured at 390×844 with Playwright, so the two numbers are not one comparison.
- **No horizontal scroll** on any page visited.
- `pnpm lint`: clean. `pnpm typecheck` (Studio): clean. Prettier: clean on the changed code.
- `node --test "apps/studio/src/**/!(*.db|*.live).test.ts"`: 2780 tests, 2778 pass (after the review's fixes). The 2 that fail also fail on
  `5794d9bba` without these changes, on this host only (`attention.test.ts` compares paths with `/` and gets `\`;
  `browser-imports.test.ts` scans `D:\D:\…`).

## Review

One independent reader, read-only, before any commit: 2 P1, 2 P2, 6 P3. Both P1 and both P2 were confirmed against the
code and fixed, with two of the P3 (`docs/plans/say-less.md`, «After the review»). After the fixes: lint, typecheck and
Prettier clean again; the pane was not re-measured, so the numbers above for Updates' presses, Settings' documents and
Personal's find bar are from before them (the press is 4 px taller in its box with the same reach; Settings' reach is
3 px shorter, 37 px; the find rule names the same three presses).

## Not verified

- **No browser spec was run.** `resources.spec.ts`, `updates-narrow.spec.ts` and `invite-from-projects.spec.ts` were
  edited and not executed; every other spec that touches these screens is unrun too (CI is the run on record).
- The phone's widths between 376 and 760 px, the light theme, and a real phone.
- A report section's snippet from the real API (the fixture's is cut the same way, from the same Markdown).

## Open

- The house rule asks 36 px for a text press's target by `::after`; the sign-in documents reach exactly 36.
- `LinePress`'s tip is hidden on touch (`@media (hover: none)`), so on a phone the destination is only in the accessible
  name: the arrow alone says «this goes somewhere».
