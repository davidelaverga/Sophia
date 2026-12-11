# Say less, show more: eight small moves from the 2026-12-10 measure

> 2026-12-10 · Luis: «Aplica las mejoras», after the measured review of every Studio screen against «Say less, show
> more» (`evaluacion-2026-12-10/informe-say-less-show-more.md`, outside the repo: 542 measures of 137 states at 1280 and
> 390 px, both themes, fixtures only). Studio only, no API change, no new words on screen.

## What was measured

- **Under a finger, 32 controls stood under 36 px** at 390 px (hit measured with `elementFromPoint`, not the box): the
  legal pages' mark 16×16; «Terms» 33×16 and «Privacy notice» 77×16 under sign-in and join; «Terms of use» 70×16 and
  «Privacy notice» 78×16 in Settings; the project's name (the menu's opener) 124×24; the header's Invite 32×36;
  Personal's «Find» 30×28 and its bar's presses 28×28; Tasks' decision pill 182×32; Resources' attention line 255×24.
- **Resources said what waits twice on top**: the head's summary («2 hosts online · 1 request waiting») and the line
  under it («1 request waits on Davide»), which also names the tool and opens the resource.
- **Updates repeated a destination on every line**: «In the brief» six times at 1280 px, five at 390.
- **Search showed a report's source**: a section's snippet (the API cuts it from the Markdown on one line,
  `ts_headline` in `packages/persistence/src/search.ts`) carried 14 pipes and 3 rules.
- **Invite · Members said the role twice**: «Editors work on the goals and tasks, and invite and let in guests.» under
  «From your projects» and again under the email field, both on Editor.
- **The Brief repeated its kinds**: «Constraint» as a tag on each of five agreed lines; a note's kind as its section's
  heading and again as a tag on the note.
- **A phone cut two texts that are the row's point**: a goal row's line lost 360 px of 638; a «Needs you» title lost
  73 px.
- **On a phone the first task started at y=519 of 844**: the goal's head took 170 px (title, NEXT, the plan, the
  outcome's press, the controls) and the filters 88.

## What changes

- **Touch targets** (`@media (pointer: coarse)` only, by the house rule in CONTRIBUTING, Studio UI): the decision pill
  is 40 px; Personal's «Find» and its bar's three presses are 40 px; the inline ones get their target from an empty
  `::after`, their look and their lines as they were: the project's name (40 px tall), the header's Invite (40×40), the
  attention line, the legal mark (40×40), the two documents in Settings (down, clear of «How privacy works») and under a
  door (the first up, the second down, the line 20 px from the button over it). The sign-in line's margin stands beside
  its base rule, which comes later in the file than the shared touch block and would win otherwise; Personal's find
  presses likewise, and only its three round ones (`.c3-find > .ghost`): its text buttons keep their `::after`, and
  Work's finder, a `.c3-find` too, keeps its segmented control's own touch height.
- **Resources' summary leaves what waits to the line under it** (`summary`, `resource.ts`): «2 hosts online» when every
  open request is on a listed resource, which that line names. «Nothing waiting» stays, and so does the count for a
  request on a resource the list doesn't hold, which the line can't say.
- **In Updates the line is the press** (`LinePress`, `MeetingRecap.tsx`): its words, then an arrow where the words
  stood; the destination is its tip and the end of its accessible name (in the demo, «Reports open on the answer. In
  the brief»). On one line it is 24 px, on the press scale (`control-heights.md`), as the text button it replaces.
  What was made keeps «Open». The meeting's recap sheet gives no `go`, as before. `updates-narrow.md` decided that every
  line has a destination; that stays, only how it is said changes.
- **Search shows a report's words** (`plainWords`, `hitWords`, `snippetWords`, `search-view.ts`): only a report's and a
  report section's snippet is cut from Markdown, so only those change; a message, a note, a decision or a recap keeps
  the words as they were written. A table's cells are set apart by a middle dot (pipes make a table only with a rule
  or three single ones), and rules, heading marks, emphasis marks that open or close a word, code ticks and a link's
  address go; a snippet that was only marks isn't drawn. What isn't a mark stays: `REL-2026-07`, `snake_case`,
  `foo__bar`, «2*3=6», a glob's `**`, «a | b».
- **Invite says a role once**: the email field's role is held by `MembersTab`; «From your projects» says its own
  sentence only when its role differs from the field's.
- **The Brief names a kind once**: agreed lines stand under one heading per kind («Constraint», «Lesson», the words
  they carried), as the notes under them already do; a note's tag, which repeated its section's heading, goes.
- **Two lines on a phone** (≤ 760 px): a goal row's line (one line at a desk, as `goals-overview.md` says) and a
  «Needs you» title on Home.
- **A phone's goal head loses a line**: the plan («PLAN r2 Accepted») and the press that opens the outcome share one;
  NEXT keeps its own. Nothing is hidden.

## What is left out, on purpose

- **Home's live room said twice** (her sentence and the row's note): `home.spec.ts` and `places-view.test.ts` pin the
  row's «Davide and Sophia are here»; the sentence's place is pinned by `home-no-false-claim.md`.
- **Conversations' two coverage lines in one**: `conversations-confirmation-kit.spec.ts` («context labels identify both
  projections») pins both, and the two ranges can differ.
- **Tasks' decision said in three places** (filter, pill, tile) and **the task sheet's command said twice** (its
  activity line and «Waiting for»): each is a different record; joining them needs the API to say they are the same.
- **The phone's first task at y ≤ 320**: the head now measures one line less; reaching 320 means hiding NEXT or the
  controls behind a press, a decision about the view that isn't this note's to take.
- What the review lists under «Decisiones a revisar» (the sync pill's words, the floating Join, the palette's groups,
  the account menu, Updates' chips, the report pane's head, and others): written decisions, untouched.

## Checks

- `resource.test.ts`: the summary with every request listed, with one on an unlisted resource, with none open.
- `search-view.test.ts`: a table's row, marks and a link, words with a hyphen or underscore, a row of rules only, what
  is not a mark (a sum, a glob, a lone pipe, a number sign), no cell's dot at a cut end, and every other kind of hit
  unchanged.
- `e2e/resources.spec.ts`: the head reads «2 hosts online» with the line under it. `e2e/updates-narrow.spec.ts`: the
  press named «… In the brief» holds the line's words («Keep the room checks on fixtures» on its page, which is not
  the demo), and no text button stands in Decided. `e2e/control-heights.spec.ts` sweeps Updates and holds the press
  to the scale.
  `e2e/invite-from-projects.spec.ts`: one sentence with both roles alike, each its own when they differ.
- `pnpm lint`, `pnpm typecheck` (Studio), Prettier on the changed files.

## After the review (independent reader, 2026-12-10, before any commit)

- **P1** The new assertion in `updates-narrow.spec.ts` read the demo's line on a page that isn't the demo: it now reads
  that page's («Keep the room checks on fixtures»).
- **P1** The line's press was 20 px on one line, off the scale `control-heights.spec.ts` sweeps on Updates: 2 px each
  way, taken back by its margins, makes it 24; its touch reach is the same 46 px.
- **P2** Personal's find rule reached every button in any `.c3-find` under `.places`: Work's finder's segmented control
  (48 px against its 44) and the bar's two text buttons (a `min-height`, which the house rule forbids). It names the
  three round presses only.
- **P2** The snippet's cleaning ran on every kind of hit and took signs for marks («2*3=6», `foo__bar`, «a | b»,
  «issue # 12»). It runs on reports only, and tells a mark from a sign.
- **P3** Two attention lines stacked on a phone met by 10 px: they stand 16 px apart under a finger. Settings' two
  documents met «How privacy works» by 3 px: they reach 1 px up, not 4.
- **Left as they are (P3):** a line's words inside a press can't be selected with the pointer; at about twice the
  text size NEXT's checkpoint drops to its own line (the head is then as it was before); a line with nothing under it
  (nobody named, no moment kept) lets the press reach into the gap to the next, which wins its own.

## After CI's first run (#647, 2026-12-11)

- One spec failed of the room's three parts: `control-heights.spec.ts` on Updates read the line's press at 25 px. Its
  words and its arrow lay on one baseline, and the arrow is drawn by a fallback face that differs by system: on CI's
  it asked 1 px more than the line. They now start at the top, the arrow in a box one line tall (`1lh`), so the press
  is its 20 px line and 2 px each way whatever face draws the arrow: 24 measured in a browser at 1280 px, and 24 again
  with the arrow forced to a serif and to a monospace face. Every other browser spec passed on that run, the three
  edited here among them.
