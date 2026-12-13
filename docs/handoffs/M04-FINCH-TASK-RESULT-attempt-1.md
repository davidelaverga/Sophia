# M04 Finch task result

- Goal and attempt — M04-DTB, normal Work task entry for the originating member's A89 interactive run, attempt 1.
- Ending source — the commit containing this handoff. Changes cover the Work projection and sheet, the existing scoped project access watcher in `apps/studio/src/app/revision-retention.ts`, and focused tests.

## Outcome

The Tasks workspace projects the member's `nativeInteractiveRuns` from the current project snapshot into the existing searchable collection. Queued and running entries show their distinct states and use the returned task ID in the existing `#task-` address. A draft-ready entry counts as complete. Its sheet uses the existing copyable task address and calls the outer reader with the snapshot's exact project, session and version. The link needs the reader's href adapter. If the optional same-room handler is available, a normal click preserves the room, while modified presses retain the link's normal browser behavior. The sheet supplies no start, authorization or funding action.

## Evidence

- Normal Work Chromium fixture exercises queued and running through the Snapshot parser, filters alongside existing rows, and reopening the queued sheet after reload at 1280 and 390 CSS pixels. The isolated ready component probe verifies the exact href and click arguments at both widths using a labelled synthetic snapshot. It also checks modified and already-prevented clicks. The ready probe does not navigate into a deployed or signed Explore session.
- The focused row tests cover task identity, ready version identity, Complete membership, and absence from For you. Studio typecheck, type-aware lint, formatting and whitespace checks passed.

## Review follow-up

Work reads the current actor's signed snapshot from the same project query cache as its last-definitive-denial fence. A 503 cannot replace a definitive refusal. Membership recovery waits for a successful snapshot that started after denial, and a snapshot already in flight cannot restore an older card or result link. The existing editor fence callers retain their behavior. A signed viewer response can show current actor-owned progress even though retained draft access requires editor or admin rights. Legacy task kinds continue through their existing reads.

The published-result projection in migration 0169 distinguishes a retained result that cannot be verified from completed work that produced no draft, a runtime that ended, and lost authority. Work renders those four outcomes separately and omits the draft link for all of them. A viewer cannot see either retained-result outcome from an older editor snapshot. A terminal stage without a reason uses Run ended, without claiming that no draft exists.

Studio typecheck and focused type-aware lint passed against the flattened progress contract. The Chromium demotion probe used the normal Work route and valid synthetic snapshot transport at 390 px. From the first frame after the membership read confirmed viewer, both retained-result rows and their open sheet were absent while the editor's snapshot remained cached. Queued, running and genuinely completed-without-result rows were still present across all three frames.

The browser fixture verified denial, transient failure, and a fresh viewer snapshot while legacy records continued to render. The labelled ready-component probe exercised the same watcher with synthetic QueryClient settlements. It held the old snapshot prop fixed, withheld the exact link after snapshot and membership denial, and restored only the new allowed version in the cache. Focused watcher tests also cover an older in-flight response, a manual cache write, and a fresh signed response.

## Remaining obligations

The pinned A89 base rejects a valid ready result before Work renders. Snapshot validation removes the nested `result` when testing earlier branches of the union and then reports it missing from `draft_ready`. The current note-only Explore client also rejects the signed native session, and this worktree lacks the outer exact-version URL integration. These are dependencies on the fixed B1 snapshot/parser and the reader lane, per [A89's Studio handoff](M04-A89-NATIVE-FINCH-B1.md). No signed ready navigation, new version selection or live effect was simulated in this worktree.

## Next bounded action

Compose the fixed B1 base and exact Explore route with this Work candidate. In the signed local Finch flow, reopen the returned task ID on Work after publication and follow its draft link into the same result version after a competing newer version exists. Then verify desktop and 390 layout and browser navigation in the integrated tree.
