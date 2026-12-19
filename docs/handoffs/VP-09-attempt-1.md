# VP-09 · Approval and Build report · attempt 1

Branch `violet-pilot/all`. Goal: docs/missions/2026-12-16-violet-pilot/06_GOALS.md, "VP-09 · Approval and Build report".

## What is built

In the Studio loop's column, under Sophia, a card **Approval and Build** (`apps/studio/src/next/build/`):

- **Approval.** "Approve B2" brings a view forward in the column, beside the design (not a dialog over it): the
  version, the first twelve characters of its checksum, and who sees the approval. The version and its checksums are
  taken when the view opens. It can be given only while the frame draws exactly that render: another version on
  screen, the same version with another checksum, or a frame whose pass has run out all hold it, in words
  (`approval.ts`). The approval goes through `sendExploreApproval` under one key; no reply offers Try again under
  the same key; a reply about another version shows nothing as approved; a recorded approval read back from the design
  closes the view.
- **Handoff.** With a version approved the card reads the Build record of that approval
  (`getAvailableBuildDestination`) and offers "Hand B2 to Build": the `exports` action of `sendBuildAction`, under
  one key. After any press the record is read again: a handoff that was taken is shown from the record with nothing
  to send again; one with no reply and no record offers Try again under the same key. With no repository connected,
  or no Build served, the card says so and offers nothing.
- **Report.** One line with its sign says where the Build is and opens the report in the column: the four stages
  (the catalog's `StageList`), what came back (source commit, pull request, source review and deployed-app check, as
  the record holds them), what the approved version changes from its parent (the catalog's `ChangeList`, components
  then page), and the record's identifiers behind "Details".
- **`report-view.ts`** (pure). Only the Build record makes a stage done. The run's events say where the run is and
  prompt a fresh read of the record; a builder's "done" (or any later event) with no return in the record reads "not
  confirmed". Events are taken strictly in order: one past a missing one is a gap, nothing after it is used, the
  report says the record is being read again, and the whole run is asked for. A run that is not the project's own
  (simulated or replayed) is never called "built", in the report, the card or on Home.
- **Home.** A slim Build-stage card over the Room entrance for the handoff this browser last made: the stage sign,
  four stage dots, the line, and "Open the Build report" (a link to the room's Build lens with the report open; not
  offered during a call).

## Touches outside `src/next`

None in production code. Fixtures: `fixtures/next-build.ts` (new), `fixtures/next-studio.ts` (approvals given on the
page), `fixtures/next-app.tsx` (passes the query on). Inside `src/next`: `studio/source.ts` (the loop carries the
session revision and whole approvals), `studio/Side.tsx` and `Body.tsx` (the card's place), `home/NextHomeMount.tsx`
(the Home card's place).

## Checks and the evidence each reached

All SIMULATED: fixtures answer the approval, the Build record, the handoff and the run. No Build ran. No live (local)
evidence was possible here (no Docker), so the goal's "Approval live (local)" is owed.

| Check | Where | Evidence |
|---|---|---|
| Approving B2 records B2 and nothing else | `build.spec.ts:47`, `approval.test.ts` | simulated |
| The stage follows the event stream without a reload | `build.spec.ts` "handed to Build…" | simulated |
| A returned build shows its commit and verification state from the record | same test, `report-view.test.ts` | simulated |
| Approval impossible while the frame shows another version | `build.spec.ts:73`, `approval.test.ts` | simulated |
| "Done" without a return record shows "not confirmed" | `build.spec.ts` "a builder that says done…", unit | simulated |
| A gap asks for a snapshot and no stage is invented | two specs ("a gap…", "after a gap…"), unit | simulated |
| Uncertain handoff: Try again, same key, never a second | two specs (lost, unanswered) | simulated |
| The report card never says "built" for a simulated run | spec, Home spec, unit over every state | simulated |

Counts on this commit: 3398 unit tests, e2e-next 127 (18 new in `build.spec.ts`), flag-off 33, `tsc`, `oxlint
--type-aware` and `prettier --check` clean. Not run: `pnpm check` (no Docker), story tests, a screen reader, contrast
measurement of the new card. Size: `src/next` is 14,893 lines excluding tests and stories (limit 16,000; this goal
added 1,465).

Screenshots: `/mnt/project-files/violet-pilot/vp-09/` (`desktop-` and `phone-`, 01 to 12).

## Deviations from the goal

1. **Stage order.** The design direction names "handed over, building, checked, returned". The record checks a
   *return* (a verification targets a return id), so the report's order is Handed over, Building, Returned, Checked.
2. **No Build event stream exists.** The binding map lists none and today's Build is a manual transfer. The events
   are simulated behind a route no API serves (backend request 9). Where it is not served the report is the record
   alone, read again every twenty seconds.
3. **Simulated, not replayed.** The goal asks for the handoff and return "replayed from a recorded run". The
   repository holds no recorded run, so the fixture's run is made up and labelled "Simulated".
4. **`sendToBuild` is the `exports` action** (the approved version prepared for Build). The later steps of today's
   flow (transfer bundle, reporting a return, verification) stay in today's Studio; the pilot only reads their result.
5. **"What changed" is about the approved version**, not about what the Build changed in the repository: no record
   of that exists (backend requests, "Also for «What changed»").
6. **Home's card is not a candidate in the surface host.** Home's cards come from needs and no need speaks of a
   Build (request 10). The card is its own slim card over the Room entrance, fed by a note this browser keeps.
7. **The charter file was not edited** for the raised size limit: the pack is installed sealed (`SHA256SUMS.txt`).
   The rule in force is the ledger's decision row of 18 December.
8. **The approval view is the pilot's own panel**, not the catalog's `FocusView` (which is a dialog over the page;
   the direction asks for a focus view that is not a dialog).

## Known gaps

- The Home card shows only a handoff made from the same browser, and is not ranked with the other cards.
- "Who sees it" is a fixed sentence (everyone in the project); it does not count or name people.
- A handoff key is kept in memory: after a reload an unanswered handoff is known only from the record.
- Stages carry no times (the record has none).
- While a live session with Sophia is on, the column and this card are hidden, as the rest of the column is.
- Opening the report from Home is a page load.
- The default run passes through "not confirmed" for about a second and a half between the builder's "done" and
  the return: true to the rule, but a real stream may want a short grace before saying it.
- The handoff's key is still kept in memory only (see the review below, point 15).

## Review (18 December)

An independent, read-only review of `6a2af96` gave fifteen points. Each was checked against the code; all were real.

| # | Point | Outcome |
| --- | --- | --- |
| 1 | A failed or abandoned first look at the run made the source `live`, so a simulated record could read "built" | Fixed. The reader (`build/follow.ts`, now pure and unit-tested) names a source only from an answer: "not served" at the first look is `live`; a failure or an abandoned look says nothing and is asked again, settled or not; a known source is never changed |
| 2 | The column's own line carried no "Simulated" | Fixed: the same tag as the report, at every stage |
| 3 | Approval stayed possible after the frame's pass ran out | Fixed: the column shares the frame's run-out clock, and the press checks again at the moment it is made |
| 4 | An unanswered handoff leaked to the next approval, key included | Fixed: what a press came to belongs to its approval; another approval starts clean under its own key |
| 5 | The press was pressable again between the reply and the re-read | Fixed: one press at a time until the re-read is done; a handoff the reply took is never sent again |
| 6 | "Try again" on an approval could send the same key with another body | Fixed: the session revision travels with the intent, so a retry is the same request word for word |
| 7 | "Checked" meant only that the source review passed | Fixed: checked is the record's `verified_in_app` with both checks passed. One check passed reads "Its source review passed; the app check is waiting" and stays a return being checked; either check failed is said by name. The fixture's run now ends verified, with `app-waiting` and `app-fails` switches |
| 8 | A new approval's report started from the last run's events | Fixed: what the reader holds is kept per approval |
| 9 | Focus fell to the page when a view closed | Fixed: it goes back to the card |
| 10 | The "follows the run" spec passed without events | Fixed: it asserts building, not confirmed, returned, checked in that order, inside the record's own twenty-second read |
| 11 | The gap note could stay beside a settled report; a gap did not read the record again; a failed check stopped the reader for good | Fixed: no gap note once the record is settled; a gap asks for the record too; the reader starts again if the record stops being settled |
| 12 | Every refusal said "changed meanwhile" | Fixed for the words: only a conflict says so. **Not changed:** a failed check still shows its stage as "not confirmed", because the catalog's stage has four states and none for "did not pass"; the line above the stages says what the record holds |
| 13 | Approval-view leftovers (a stale mismatch note, a hidden view coming back, a late reply closing another view) | Fixed |
| 14 | Live regions mounted with their text; the disabled press not tied to its reason | Fixed: one standing status node per place, and the press is described by it. The column's line is no longer a second live region |
| 15 | Smaller items | Sequences written as decimal strings are read (the fixture now sends them so). Home's note is kept only for a handoff made on this device. **Not changed:** the handoff's key is in memory only. Keeping it across a reload means keeping the request it goes with, which holds the record and the session's token; a key alone cannot be sent again. After a reload an unanswered handoff is known from the record, and a second press is a new key |

Counts after the fixes: 3407 unit tests, e2e-next 135 (26 in `build.spec.ts`), flag-off 33, `tsc`, `oxlint
--type-aware` and `prettier --check` clean. `src/next` is 15,080 lines excluding tests and stories (limit 16,000).
Still not run: `pnpm check`, story tests, a screen reader. All twelve screenshots were retaken; what differs to the
eye is the "Simulated" tag on the column's line, the wording of a return ("Its source review is waiting"), and the
end of the run ("both its checks passed", Deployed app: passed).

## Addendum, 2026-12-19: who builds it

The owner's ask: once a build is approved, show which resource will build it, who owns it, what a Claude Code or Codex
subscription has left before it resets, and which execution environment runs it.

Built: a «Who builds it» section (`src/next/build/builder.ts`, `Who.tsx`) in the approval view, on the card of the
approved version (before and after the handoff) and in the Build report. It shows the resource with its tool's mark,
the owner («You» for the viewer), for a subscription a small meter with «62% left, resets in 3 h», and where it runs.
No money is shown anywhere.

| Fact | Real or simulated | From |
|---|---|---|
| Resource | Simulated before the handoff. After it, where nothing else answers, real: the record's `transport: manual_owner_codex` reads as Codex | fixture route `…/build-resource` (request 11); `export.manifest.transport` |
| Owner | Simulated. From the real record only «An owner of this project»: it names no one | fixture route |
| Quota before reset | Simulated. No served route carries it; with the real record alone no quota line is shown | fixture route |
| Execution environment | Simulated (cloud, owner's computer, VM). From the real record: «An owner's computer», which is what its manual transport means | fixture route; transport |

States covered: subscription with room; low (20% or under: a warning before the handoff, the press stays enabled);
spent (said, with a warning, the press stays enabled: today's Build has no rule that holds it); quota not reported;
reset time not reported or already due; not a subscription (no quota line); none picked yet («Build has not picked a
resource yet», nothing invented); route not served (only what the record says, not tagged simulated). Fixture
switches: `who-claude-cloud`, `who-codex-low`, `who-out`, `who-metered`, `who-quota-unknown`, `who-reset-due`,
`who-unpicked`, `who-off` (the review changed the usual answer to the viewer's own Codex subscription, see below).

Gaps: the answer is per design session, not per approval, so two approvals of one session read the same resource; the
quota is read again once a minute and its «resets in» words move only then; a failed read of the route is treated as
not served; the tool marks are the two the Studio's Resources already ship (Claude Code, Codex), any other tool gets a
plain sign; the Home card does not carry who builds; whether a spent quota should hold the handoff is the owner's to
decide (request 11).

Counts: 3414 unit tests (7 new in `builder.test.ts`), e2e-next 141 (32 in `build.spec.ts`, 6 new), flag-off 33, `tsc`,
`oxlint --type-aware` and `prettier --check` clean. `src/next` is 15,466 lines excluding tests and stories (limit
16,000). Not run: `pnpm check`, story tests, a screen reader, contrast of the meter. Screenshots:
`/mnt/project-files/violet-pilot/vp-09/who/`. Not independently reviewed yet.

### Review of «Who builds it» (independent, 2026-12-19)

Eleven findings on d3885e3, all real, all fixed.

1. «Not picked yet» is the simulated route's sentence and now wears the Simulated tag.
2. Only an answer whose `resource` is null says «not picked yet»; an error page, a list or another shape says nothing.
3. After the handoff the record wins. A simulated answer that names the record's tool stays, tagged, with what the
   record leaves out; one that names another tool is not shown beside it. The fixture's usual answer is now the
   viewer's own Codex subscription on their computer, so the usual run does not change resource at the handoff;
   Claude Code in the cloud is the `who-claude-cloud` switch.
4. From the record alone the place reads «In an owner's own checkout, by hand», with no machine named and no glyph.
5. A share outside 0 to 100 is not reported; under 1 is «Under 1% left»; «None left» only at exactly 0; never rounded
   up.
6. The warning's id is in the approve and handoff presses' `aria-describedby`; a low quota says «Low:» in words.
7. The words in time are read each minute (`app/use-now.ts`); past its reset the figure reads «8% was left before its
   reset, now due», with no meter and no warning.
8. Names and marks are looked up in maps, so a tool named `constructor` is a name.
9. A reset time is a whole timestamp with its zone; anything else is «reset time not reported».
10. An environment kind not known reads «Somewhere this page does not know yet», a plan not known «a plan this page
    does not know yet».
11. The route is asked again only while it answers.

Still open: the answer is per design session, not per approval; from the record alone the owner reads «An owner of this
project» even to that owner, because the record names no one; a failed read (not a 404) shows what the record says, or
nothing, and is not retried; the phone card and report are checked for fit only in the approval.

Counts after the fixes: 3417 unit tests, e2e-next 144 (35 in `build.spec.ts`), flag-off 33, `tsc`, `oxlint
--type-aware` and `prettier --check` clean. `src/next` is 15,523 lines. Not run: `pnpm check`, story tests, a screen
reader. All eleven screenshots retaken under the same names.
