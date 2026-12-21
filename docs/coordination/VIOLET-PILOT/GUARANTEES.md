# Violet pilot: the guarantee list

Status: proposed on 2026-12-19, for the owner to confirm or correct. It follows the owner's decision of the same day, "model first, inside guarantees", which replaces the charter's line that rules come first and a model only reorders the tail. The sealed charter file is not edited; the decision is recorded in the ledger.

A guarantee is a rule that holds whatever a decision model answers, and also when it answers late, wrongly or not at all. Everything not listed here is the model's to decide among the options the card catalog allows.

## What stays in front

1. An item that expires within the hour stays in the visible set, ahead of anything the model ranks.
2. An item that blocks other people stays in the visible set, ahead of anything the model ranks.
3. The lead card changes only for an item under 1 or 2, or when the lead itself is resolved.

## What is never shown or hidden wrongly

4. A private item is shown only to its person, and every card says its scope.
5. A required action (an approval, a permission, a guest at the door) is never dropped from the screen by a decision; at most it moves to the secondary list.
6. An item past its deadline leaves the main focus, stays in the secondary list for three days unless dismissed, then drops out. A model cannot bring it back to the front.
7. A simulated or replayed thing is always tagged as such. No provider cost figure is shown.

## How much the screen may change

8. Nothing moves under the pointer. Order is computed on load, on an explicit refresh and when an item resolves. A new arrival enters at the end with a "new" mark.
9. Between two visits with the same items, at most two positions beside the lead may change. (The number is a proposal.)
10. Navigation, the composer, the Room entrance and the primary action of a card never move or change by a decision.

## What the person controls

11. Pin, "not this" and reorder take effect at once, win over any decision, and are never undone by a later one.
12. Every card can say in one line why it is here, built from the same signals the model saw.

## When the model cannot be trusted

13. A decision that is late (over 400 ms), unsure, invalid or unavailable is replaced by the calm default order. Nothing is lost, only less tailored.
14. The model chooses only among offered options. It never writes words, grants an action, records an approval, or sees message text or names.
15. Signals sent to a cloud model are structured values only (kinds, times, counts, flags). Whether personal-space history may leave the device is an open question for the owner; until answered, it does not.

## How the build reads these (for the owner to confirm)

- **1 and 2 over 8.** An item that comes within its last hour, or starts to block others, moves to the front at the next read, even though 8 keeps the rest where they stand.
- **9 is about decisions.** It holds wherever a decider is in use, late or not: when none answers in time, the order moves from the last visit's towards the default by two places at most, and Home says which of the two it shows. It may stop short of the default when the person's own moves leave no step that small. With no decider, as in the mounted Home today, each visit opens on the default order, so an item that arrived last visit takes its own place on the next.
- **13, "unsure".** A decision that states less than 0.5 confidence does not stand. The number is provisional until the benchmark sets one. A decision that states none stands.
- **15, until answered.** A decider that does not run on the device is offered no private item at all, not even its kind. Such an item keeps its place.

## How it is checked

Each guarantee gets a test that holds for any decider, including one that answers at random and one that never answers. A guarantee violation is counted separately from a wrong preference, and its pass line is zero.
