# The adaptive Home · attempt 1

Branch `violet-pilot/all`. Owner's choice of 2026-12-19: "Model first, inside guarantees". The guarantees: docs/coordination/VIOLET-PILOT/GUARANTEES.md (a proposal, not yet confirmed by the owner line by line).

No model is called. The only decider that exists is a simulated one, in the fixtures, and Home says so on screen when it shaped the order. The mounted Home (`NextHomeMount.tsx`) has no decider and opens on the calm default.

## What exists

- **The guarantee layer** (`src/next/decide/guarantees.ts`), pure code around any decider. A proposal can only reorder the items behind the fixed front; it cannot drop, add or rewrite one. Where a decider is in use, at most two places beside the lead change between two visits with the same items and corrections (`CHANGE_BOUND`). The mounted Home has no decider, so there the bound does not apply: each visit opens on the default.
- **The calm default** (`decide/rules.ts`), in the owner's order: a guest waiting, a decision, a permission, a work result, then the rest. An item that expires within the hour or blocks others still stands before all of them.
- **What a decider is told** (`decide/signals.ts`, `ask-order.ts`): kinds, ages, deadlines, flags, the person's role, device, part of the day, in a call or not. At most 12 candidates, offered by position and never by id. No private item goes to a decider that is not on the device. Never a title, a name or a message. Context limit of the port: 96 entries, from 16.
- **The person's word** (`home/corrections.ts`, `card-tools.ts`, `CardTools.tsx`, `use-drag-order.ts`): why this, pin, not this with Undo, move earlier or later, and dragging on a desk. Kept per account in the browser. A move is kept as one word for each card passed, and words that contradict later ones are dropped, so an order always settles.
- **The feedback log** (`home/feedback.ts`): ids, kinds, places and times, 200 entries, in the browser only.
- **Fixtures**: `decider=sim`, `late` or `wild`, with `seed=`.
- **Benchmark**: each order case records the lead it was labelled with, so a new default order does not change what was asked.

## Figures

The new default against the owner's 33 held-out order labels: his exact order in 1 of 33 (it was 0), a wrong action in 1 of 33 (it was 0). On all 100 order cases, 67 of them still a script's drafts: exact 20% to 7%, wrong action 4% to 13%. So the default follows the order he described and does not predict his choices. The default was also set after his labels were seen, so the held-out figure is not independent.

## Checks

| Check | Result |
|---|---|
| Unit tests, `apps/studio` | 3483 pass |
| Unit tests, `tools/decide-bench` | 42 pass |
| Types, lint, format | clean |
| Pilot browser suite | 180 of 180 pass, in one run with nothing else on the machine |
| Today's Home, look and lens with the pilot off | 33 pass |

An earlier full run had 8 failures. Seven were page openings over 5 s while a review and the linter ran beside it; one was a check that found two announcement lines where it expected one, since separated. `studio-coop.spec.ts` "her line about a version that is read late" needs more than 30 s on this machine and is marked slow.

Not run: `pnpm check` (needs Docker), the story tests.

## Not verified, and gaps

- All evidence is simulated. No live (local) run, and no real decider.
- Corrections and the log stay in one browser (backend request 12). Two devices do not agree, two tabs agree after a reload, and signing out does not clear them.
- The quota level is always sent as unknown, and who else has answered is not sent at all (backend request 13).
- The least confidence that stands (0.5) is a placeholder: no decider has been measured yet.
- `src/next` is about 17,500 lines without tests and stories, under the owner's limit of 20,000.

## Review

An independent review of 96c2b86 found 13 points and a few small ones. All 13 are fixed, each with a test.

1. **Contradictory moves crashed Home for good** (three ordinary drags, or a run of menu moves on a phone; a reload crashed again). Moves are now kept so that they cannot contradict each other, and an older browser's contradiction is dropped as it is read. Checked by 1,500 random runs of 8 moves, and by the exact drags in the browser.
2. A drag could land the wrong card: same cause, same fix.
3. An item that became urgent while Home was open could stay out of sight. It now moves to the front at the next read.
4. The bound of two places was applied before the person's corrections, so more could change. It is now measured on the order as seen.
5. The words under Home were wrong when a late decider followed an earlier visit. Four cases now have their own words.
6. An unsure answer was accepted. See the threshold above.
7. Undo lost a pin, and left the log saying the card was still set aside.
8. The Room entrance named the default lead's room, not the shown one's.
9. "You arranged this" and "Suggested" were said of cards that had only made room.
10. The focus was lost after Undo and Bring back; a move could take a card out of sight without a word.
11. Five arrivals at once could replace the lead.
12. An item of an unknown kind past its deadline held the lead.
13. A decider was offered every item, by record id, private ones included.

The small ones, also fixed: two tabs overwrote each other's corrections, the oldest set-aside card came back first at the cap, a card brought back was called new, and the five card buttons shared one name.

A second reviewer read the fixes, undid them one at a time and saw a unit test fail each time (the entrance and the focus are checked in the browser only). It found no serious defect and seven smaller ones, all fixed: point 12 was only half fixed; a correction was lost if the browser refused a later write; private items sank when a decider was not told of them; Undo outlived its card; the same place said twice was heard once; "came in time" was said of answers that were unsure, not late; and the benchmark's no-shortcut check was looser than it should be.

While fixing these the coordinator found the default order did not follow the owner's words (permission stood before decision), and corrected it.

## Needs the owner

1. The guarantee list: the bound of two places, and whether a waiting guest should stand before something that expires within the hour.
2. Which model goes first behind the port, with a key in an environment of his and a spend ceiling.
3. Whether personal-space history may leave the device. Until then it does not.

## After main moved (22 December)

`origin/main` at `bdfdfed08` is merged in. One file conflicted (`ProjectShell.tsx`: both sides added a function at the
same place; both are kept). Main now hides the personal space while a screen is shared from a call, instead of locking it
when a call starts, so the pilot's Home says "Hidden while you share your screen", offers no unlock, and comes back when
the share stops. A tab just opened, still asking the others whether one shares, shows nothing and says nothing.

On the merged tree: 3507 unit tests, 42 benchmark tests, 181 pilot browser tests in one run, 33 with the flag off, types,
lint and formatting. `pnpm check` was not run (no Docker here).
