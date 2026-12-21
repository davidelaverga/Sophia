# The adaptive Home · attempt 1

Branch `violet-pilot/all`. Owner's choice of 2026-12-19: "Model first, inside guarantees". The guarantees: docs/coordination/VIOLET-PILOT/GUARANTEES.md (a proposal, not yet confirmed by the owner line by line).

No model is called. The only decider that exists is a simulated one, in the fixtures, and Home says so on screen when it shaped the order. The mounted Home (`NextHomeMount.tsx`) has no decider and opens on the calm default.

## What exists

- **The guarantee layer** (`src/next/decide/guarantees.ts`), pure code around any decider. A proposal can only reorder the items behind the fixed front; it cannot drop, add or rewrite one. Between two visits it changes at most two places beside the lead (`CHANGE_BOUND`).
- **The calm default** (`decide/rules.ts`), in the owner's order: a guest waiting, a permission, a decision, a work result, then the rest. An item that expires within the hour or blocks others still stands before all of them.
- **What a decider is told** (`decide/signals.ts`, `ask-order.ts`): kinds, ages, deadlines, counts, device, hour, in a call or not. At most 12 candidates. Never a title, a name or a message. Context limit of the port: 96 entries, from 16.
- **The person's word** (`home/corrections.ts`, `card-tools.ts`, `CardTools.tsx`, `use-drag-order.ts`): why this, pin, not this with Undo, move earlier or later, and dragging on a desk. Kept per account in the browser.
- **The feedback log** (`home/feedback.ts`): ids, kinds, places and times, 200 entries, in the browser only.
- **Fixtures**: `decider=sim`, `late` or `wild`, with `seed=`.
- **Benchmark**: each order case records the lead it was labelled with, so a new default order does not change what was asked.

## Figures

The new default against the owner's 33 held-out order labels: his exact order in 1 of 33 (it was 0), a wrong action in 1 of 33 (it was 0). On all 100 order cases, 67 of them still a script's drafts: exact 20% to 8%, wrong action 4% to 13%. So the default follows the order he described and does not predict his choices. The default was also set after his labels were seen, so the held-out figure is not independent.

## Checks

| Check | Result |
|---|---|
| Unit tests, `apps/studio` | 3464 pass |
| Unit tests, `tools/decide-bench` | 42 pass |
| Types, lint, format | clean |
| Pilot browser suite | one full run: 164 passed, 2 failed (below); the adaptive spec and the first of the two passed after the fixes |
| Today's Home, look and lens with the pilot off | 33 pass |

The two failures: `studio-coop.spec.ts` "her line about a version that is read late" ran out of its 30 s on this machine and is now marked slow; `studio.spec.ts:167` missed a 5 s wait once at first open and passed on both repeats. The full suite has not been run again since.

Not run: `pnpm check` (needs Docker), the story tests.

## Not verified, and gaps

- All evidence is simulated. No live (local) run, and no real decider.
- Corrections and the log stay in one browser (backend request 12). Two devices do not agree, and signing out does not clear them.
- Who else has answered and the quota level are always sent as unknown (backend request 13).
- `src/next` is about 17,100 lines without tests and stories, under the owner's limit of 20,000.

## Needs the owner

1. The guarantee list: the bound of two places, and whether a waiting guest should stand before something that expires within the hour.
2. Which model goes first behind the port, with a key in an environment of his and a spend ceiling.
3. Whether personal-space history may leave the device. Until then it does not.
