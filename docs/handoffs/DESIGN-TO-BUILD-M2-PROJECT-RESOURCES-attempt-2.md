# Design to Build M2 Resources room controls

| Binding | Recorded identity |
| --- | --- |
| Goal and attempt | M02 Resource Choices, project Resources narrow room controls, attempt 2 |
| Owner and executor | Davide Laverga, Codex resource lane |
| Native session | Unrecorded |
| Starting source | Public #626 at `42696cf4f7ae4f9d16837d7df5ea5053a3ea2ec9`, tree `323c1a94eaf9197bfde9386904071b81ae23a7b5` |
| Local candidate | The single child commit containing this handoff. The coordinator holds its commit and tree receipt. |

## Outcome

On a narrow project Resources view, the catalog and its funding disclosures scroll above the existing room controls. Join, the active call switches and their status notes have space at the bottom of the viewport. The same project room remains in the header on desktop. Sort follows the visible catalog area as a person scrolls or resizes with the menu open. When a short viewport cannot hold the full menu, its options scroll within the catalog. Escape returns focus to Sort. Scrolling the trigger completely out of view closes the menu and leaves focus in Resources. [Project shell](../../apps/studio/src/features/studio/ProjectShell.tsx), [Resources layout](../../apps/studio/src/features/resources/resources.css), [Sort](../../apps/studio/src/features/resources/SortMenu.tsx).

## Evidence

- On the exact starting source at 390 × 844, Sort intersected Join by 115.53 × 20 CSS pixels in the qualified project and received the hit at Join’s center. In the unqualified project the Join button covered 9 of the 16 CSS pixels of the Claude Code “Host private” label and received the hit at the label’s center. Keyboard Enter and Escape still operated Sort. Opening Sort could also obscure Join. The coordinator holds the baseline and candidate screenshots and geometry from the same signed-in synthetic projects routed through local Studio, Fastify and disposable PostgreSQL.
- The focused browser regression exercises the signed-in project Resources layout at 390 and 320 CSS pixels with coarse pointer. It samples 25 points on each exercised hit target, opens Sort by keyboard at the scroll edge and checks that the viewport stays put, operates the Mine filter, and tests tab order and dock focus across the desktop breakpoint. A second case retains an open Sort through a resize from 390 × 900 to 390 × 526 and back, and through ordinary wheel scrolling at a constant size. It keeps the focused option fully visible during a resize from 390 × 590 to 390 × 300, then exercises both options by keyboard. It also checks dismissal and focus when scrolling removes the trigger. The simulation includes joining and leaving the room, and the spec covers catalog refusal, owner privacy, the live room, signing out, authenticated reads and the in-place Brief arrival with current and older API responses. [Browser cases](../../apps/studio/e2e/app-native-resources.spec.ts).
- From the repository root, run `pnpm --filter @sophia/studio test:browser app-native-resources.spec.ts host-controls.spec.ts explore.spec.ts --workers=3`. Run the catalog and disclosure unit slice with `node --test apps/studio/src/features/resources/{native-catalog,resource,status-words,resource-sheet-css}.test.ts apps/studio/src/api/native-resources.test.ts`.

## Decisions and changes

Only a served Resources page with an existing narrow room dock opts into this viewport layout. The room row identifies the scrollport without changing the existing main or its page class. The application frame leaves room for in-flow notices, and the room row grows with the controls or their status notes. It uses the project’s existing dock and focus restoration. The Resources membership reads and payer disclosures still use the same routes. The patch grants no authority over the room, design, conversation or Build.

## Empty catalog regression

The older catalog check counted every button in Resources and expected zero. That assertion reproduced on the original Resources change `9d0a801a9`, the #626 parent and the mobile candidate `8c2dffa36`. The catalog fixture presented Open project Brief while its view handler was a no-op. The fixture now changes views through ProjectShell and verifies the selected Brief. The empty catalog has zero tool rows and only that navigation control. Loading, failed, unavailable and refused reads continue to withhold catalog choices as appropriate.

The signed-in empty catalog tests exercise the normal route on desktop and phone. They verify the same project’s Brief opens without a reload and the fixture records no API writes. The final candidate retains the reviewed `8c2dffa36` production source byte-for-byte. [Standalone catalog cases](../../apps/studio/e2e/native-resources.spec.ts), [signed-in cases](../../apps/studio/e2e/app-native-resources.spec.ts), [catalog fixture](../../apps/studio/fixtures/native-resources.tsx).

From the repository root, run `pnpm --filter @sophia/studio test:browser native-resources.spec.ts app-native-resources.spec.ts --workers=3` for both complete specs.

## Remaining obligations

The checks use synthetic member and room fixtures. The earlier private candidate `9b139db8d` was withheld when independent review reproduced menu clipping after an open-menu resize or wheel gesture. The coordinator holds the measurements, that review receipt and the current candidate evidence for source and visual review. Candidate approval and release are separate.
