# Violet Home: a decision answered where it is shown

Status: built on `violet-pilot/luis-decide-here`, on fixtures. Not live.

## Before

Every press on a Home card opened its record. «Decide», «Allow or refuse», «Let in» and «Read» were one action,
`openRecord`, and Home refused in words what it did not serve. Today's Home does the same. To answer a decision a
person pressed the card, landed on Work, found the decision above its tasks, and pressed a choice there.

## Now

A decision card's larger view carries the decision's own choices. The person opens the card, presses a choice, and the
answer is sent, said and settled there. Once it is recorded the card says so and goes, as a reply marked seen does.

Two presses, as before, and no change of screen: the one press that only travelled is gone.

## Rules, all of them the Work view's

Nothing about an answer is new. Home uses the same store and calls (`features/work/planning/answers.ts`, `plan.ts`,
`board-view.ts`, `api/work.ts`), so an answer sent on Home stands in Work and the other way round.

- The choices show only to the decision's decider, while it is proposed and not past its expiry. Anyone else sees the
  card as before, and its press opens the record.
- Neither choice is dressed as the one to press: they are equal, side by side. Silence never chooses, and neither does
  the layout.
- An answer is one operation. If its reply is lost, only the same choice goes again, under the same operation; no other
  choice can be sent until that is known.
- A choice is recorded once. There is no Undo: the service has none, and Home does not pretend to one. That is why the
  choices are in the larger view and not on the card's face, where a slip of the finger would choose.
- A receipt that breaks the contract is not a recorded choice. It reads as «Checking whether your choice was recorded».
- The words are the Work view's own. A denial names no one here: Home has no member names to give.

## How it is built

- The choices are the host's own hand-written React, drawn from the record. They are not in a spec and no spec can
  write them: `CardRuntime.more` is what the host puts in a card's larger view, and `SurfaceHost` takes it per
  candidate. The catalog, the validator and the eleven action names are unchanged.
- The board is read only when a decision's larger view opens.
- `next-boundary.test.ts` lists the three planning modules the pilot may now read.
- Where the choices stand, the card's own press (which only opens the record) steps aside. The record is still one
  press away, on the tile.

## Not covered

- Letting a guest in and answering a mention from Home. `useAdmission` and `submitContribution` exist; each has its own
  rules and is its own change.
- A permission («Allow or refuse»).
- The choices on a phone, and a decision with more than two choices or long labels: the grid wraps, but neither was
  looked at.
- Anything live: the fixture serves one decision on its own board (`fx=decide=…`).

## Where

- `apps/studio/src/next/home/decision-view.ts`, `DecisionChoices.tsx`
- `apps/studio/src/next/surface/runtime-context.ts`, `SurfaceHost.tsx`, `CardSlot.tsx`, `components/FocusView.tsx`
- `apps/studio/fixtures/next-app.tsx`
