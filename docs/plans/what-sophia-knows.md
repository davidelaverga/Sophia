# What Sophia knows and doesn't say

> 2026-12-23 · Luis · mandate and design note · after [first-minute](first-minute.md) · the pilot only, local

## Why

Luis: «al mirar cualquier pantalla sé qué cambió, qué me toca y qué viene, sin tener que buscarlo». Home, the project's room, its
meeting, Tasks and Knowledge were read against what the service already answers. Every line below was looked for in the API and the
migrations, not in a type or a fixture: a shape this Studio only proposes doesn't count.

## What was found, by how much it helps to decide

| | Known | Said before | Now |
|---|---|---|---|
| 1 | A task someone gave this person (A39, `project_tasks`) | Nowhere on the pilot's Home nor on its board of Tasks. «Your tasks» read the plans, whose one step is always Sophia's (0042, 0091) | Built |
| 2 | An invitation to a project that waits for them (A16) | On today's Home, not on the pilot's | Built |
| 3 | What was decided, made, done and written in a project since they last had it open | In Updates, once inside | Built |
| + | What someone proposed for a brief and waits for a yes; what a meeting left, and that none is called after it | In the brief and in Updates | Built |
| 4 | A goal's date (`goal-targets`) | In the goal's sheet, not on the pilot's Goals | Noted: one more read for each project |
| 5 | When the meeting one is in ends (`endsAt`) | On the calendar, not in the room | Noted |
| 6 | Who asked for a report, and for which goal | In the report | Noted |
| 7 | Tasks nobody has | On the board, as «Unassigned» | Noted: whose they are to take isn't known |

Not to be built, because it isn't so today:

- **Who waits for a task of mine.** A plan's `blocked_by` is always empty in what the service writes.
- **What a meeting was, from the meeting.** Its list and its recap (A12) are proposed and not served. What it left is taken from the
  project's own records of that time.
- **That Sophia proposes something.** A proposal is of whoever asked for it (`proposed_by`), so that is who it says.

## How each is said

All of it is in a piece Home had already, comes as it matters and goes once it doesn't.

1. **Tasks** (`features/home/tasks-of.ts`, `map/day.ts`): under «Your tasks», between what is under way and what isn't, with «Added by
   Lucía» where someone else made it. A press opens it on the board of Tasks, which has everyone's now, and there it is marked as done.
   It leaves both. With more than fit, the rest come where they are asked for.
2. **Invitations** (`next/home/asked.ts`, `Asked.tsx`): among what waits, after whoever is waiting right now and before what is only to
   be read. It says who, to what, as what and until when (its words are in [less-said](less-said.md)); accepted there, the project comes to the list and a receipt stays. The API has
   no way to turn one down, so none is offered.
3. **What changed** (`features/home/changed.ts`, `last-open.ts`): under the project's name. One change says what it is, more are counted
   by kind; what one did oneself is no news. It counts from when the project was last open on this device, kept as one leaves it, so it
   goes once they have been there. Of a project never opened here nothing is said.
4. **A proposed brief**: accepted where it stands under the brief's own rules. One that is stale, or whose sources have to be checked, is
   read in the brief first. Only for whoever may decide it (`capabilities.decide`).
5. **After a meeting** (`next/home/after.ts`): with nothing waiting, what it left and three times to meet next. The service forgets a
   meeting once it is over, so this device keeps when it was. It is told only where the project has something of that time: a meeting
   nobody came to says nothing. It lasts three days, or until «Not now».

«Nothing is waiting for your answer» is said only once every one of these was asked for: until then Home is still opening.

## Whose it is

Each is read with the person's own token, from routes that answer only to them or to the project's members. What this device keeps is
two lists by account: when each project was last open, and when each one meets. No words of anyone's are in them but the meeting's title.

## To be seen by hand

`/?work=lost&demo=1&clean=1&fx=map,map=many,map=here,figures,knows` (`knows=refuse`), and after a first meeting
`fx=map,figures,new,knows=after`.
