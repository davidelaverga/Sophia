# One name for each thing

> 2026-12-07 · P2-15 of the 2026-11-22 independent review («Goals, Tasks, mission, brief, direction: too many names for
> one thing»). Luis picked option A of three drawn: the brief is one word. Studio only; no contract or API change.

## Measured on main `93ae706b9`

- The side panel is «Brief»; inside it the accepted statement was headed «Direction», edited with «Add/Edit/Save
  direction», proposed as «Proposed direction». Explore's gallery also says «Direction», there meaning the chosen design
  candidate: one word, two things.
- The Brief said nothing about what it is. Its section was read to a screen reader as «Mission», and its failure and
  Conversations' empty line said «mission».
- A note's kind «Outcome» (the Brief's form, Goals' notes) sat beside a goal's own «Outcome · 2 criteria».
- A goal at rest read «1 paused» in the Goals summary, «Held» on its row and «Paused · Held · 2 of 6 done» atop its
  sheet.

## What changes

- **Four words:** Brief, Goal, Task, Plan. «Direction» stays only in Explore, where it names a design.
- **The Brief.** One line on top: «What this project is for, and what the team has noted. Sophia reads it too.»
  (`BRIEF_LEDE`, `mission-view.ts`). The statement carries no eyebrow under the panel's own title. «Add brief», «Edit
  brief», «Save brief», the field «Brief», «Proposed brief»; an accepted one is tagged «Brief»; «The accepted brief
  changed since». The unnamed «Mission» region is gone (the panel is already the «Brief» landmark); «The brief couldn’t
  be read just now.»
- **Conversations.** «No brief accepted yet.», «A new brief: decided in the Brief panel.», «The brief changed since:
  it can’t be accepted as it is.»
- **Notes.** The kind `outcome` reads «Result».
- **Goals.** A goal at rest is «Held» everywhere: «1 held · 1 stopped», and its sheet heads with its state alone
  («Held · 2 of 6 done»), as its row does. The health key is `held`.

## Not in this piece

- Tasks' route stays `/work`: a renamed route breaks saved links for no word on screen.
- Code names (`mission`, `MissionPanel`, the API's `/mission`) are the contract's; unchanged.
- The Resources and sessions «Hold / Held / Resume» words were already one family; unchanged.

## Checks

- `goals-glance.test.ts`: held, never paused; the sheet's line is the state alone.
- `mission-view.test.ts`, `goal-notes.test.ts`, `decide.test.ts`: the brief's names and «Result».
- `room.spec.ts`, `app-auth.spec.ts`, `direction-who-accepts.spec.ts`: the brief's controls by their new names.
