# The join says it locked the personal space

> 2026-11-28 · Luis: «Lock notice», then «A, with those words». P2-4 of the independent evaluation
> (`evaluacion-2026-11-22/evaluacion-independiente.md`), its first half. Studio only; no API change. New words, Luis's.

## Seen (fixtures, on main 15b49462a)

- Every call shuts the personal padlock (`lock.ts`, `useLock.ts`), on purpose: a screen may be shared there. Nothing
  said so when it happened. The room said «The floor is open», and the reason came later, on Home («Locked when you
  joined a room») or at Work's edge.

## Change

Of two directions drawn over the room (a toast after joining; a line in the lobby before it), Luis chose the first,
with its words:

- A join that shuts a padlock that was open shows the toast «Your personal space locked when you joined.» once. It
  has no button: opening the space asks the person to confirm it's them, so there is nothing to undo.
- A padlock already shut says nothing: by the person (`you`), by an earlier call, or by a call that moves to another
  project (`room`).
- The rule is one pure function, `callFindsOpen` (`lock.ts`), with tests. `useLock` reads the stored value before the
  call's write and tells the toast it is given. `SignedIn` passes its toast. That is the one place every way into a
  call goes through: the lobby, Home's card, an invitation link, a rejoin.
- The toast is the existing one (`Toast.tsx`). It rests above the dock, is read by a polite live region, takes no
  focus, and lasts 8 s. Its rule already counts «the padlock shut» as one of its results.

Not done, and Luis's to decide: P2-4's second half, opening the padlock by itself when the call ends. It would undo
the rule written in `lock.ts` («only the person opens it again»).

## Seen while measuring: the toast covered a phone's corner

On a 390 × 844 phone, the room keeps its corner (Chat, People, Brief) just above the dock. The toast rested over it
and covered the centres of Chat and People for its 8 s, measured with `elementFromPoint`. Any toast in a phone call
did this before; this change makes one show on every join that locks the space. On such a phone the toast now rises
over the corner: `theme.css`, `@media (max-width: 560px) and (min-height: 720px)` with
`:root:has(.room-stage > .stage-corner)`. The page's height stands in for the stage's, so on a phone slightly shorter
it may sit higher than it needs to. It never covers a control.

## Measured (fixtures, after)

| Theme | Size       | Toast          | Words           | Contrast    | Controls under it | Clearance                  |
| ----- | ---------- | -------------- | --------------- | ----------- | ----------------- | -------------------------- |
| Dark  | 1280 × 800 | 292 × 39       | one line, 20 px | 15.83 : 1   | none              | 17 px over the dock        |
| Dark  | 390 × 844  | 292 × 39       | one line        | 15.83 : 1   | none (was 2)      | 13 px over the corner      |
| Light | 1280 × 800 | 292 × 39       | one line        | 17.04 : 1   | none              | 17 px over the dock        |
| Light | 390 × 844  | 292 × 39       | one line        | 17.04 : 1   | none              | 13 px over the corner      |
| Dark  | 375 × 667  | 292 × 39       | one line        | 15.83 : 1   | none              | 9 px over the dock         |

In each case the padlock was stored as `room`, the toast took no focus, and the role is `status`. With the padlock
already shut by the person (`you`), the join showed no toast and left the value as `you`.

## Checks

- `lock.test.ts`: `callFindsOpen` is true only for an open padlock. The test was seen failing with the mutant
  `stored !== 'you'`.
- `lock-notice-on-join.spec.ts`: a join on an open padlock shows the words and stores `room`. A padlock the person
  shut stays `you`, and no words show. CI is the record (the Playwright guard refuses while Opera is open).
