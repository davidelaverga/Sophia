# CF-R93 · Studio local B2 verification

| Record | Value |
| --- | --- |
| Goal and attempt | CF-R93 Studio, first local implementation |
| Human owner | Davide |
| Executor | Codex Studio specialist via r93_studio delegated task |
| Starting source | `82feccb1f77f71af1fcb76f513d39c524201a91a` |
| Ending source | Commit containing this handoff |

The original signed Work screen uses the existing retained B2 flag and pilot permissions to discover a digest-only review. A user selects one local review file. Studio hashes the exact file bytes before parsing, binds the packet to the signed actor and original Work, checks the B2 revision and original feedback provenance, and verifies all five archived files. The reviewed HTML is available as escaped source with an inert rendition for the archived fixture. The file input clears after selection and the review keeps its private content in the open, authorized panel. The packet clears when the panel closes, the Work or credential changes, access ends, or the page leaves.

File selection and preview send no requests. One deliberate confirmation creates a signed view and then seals it if the view reply was received and the Work remains current. The signed API receives the pinned version and package digest, consent, and signed operation identifiers. The one-use view fences subsequent attempts. After a lost acknowledgement the screen reads the original signed receipt. Reload before approval permits selecting the file again. Reload after approval requires selecting the same file before reassembling the transfer.

Each download checks the original receipt through a fresh signed GET before assembling the local transfer. It stops if the reviewed grant is closed, no longer available, expired or changed. Work and approval still have to match when Studio saves the file.

The local transfer has the five unchanged archived payloads and a fresh Build brief referencing the new approval, transfer, signed view, whole packet digest, exact Work, reviewed destination and original B2 provenance. The download includes an independently computed file inventory and local manifest digest. That local digest is separate from the signed server receipt, which binds the selected package digest. Execution, checkout edits, local tests and any repository write require their own owner authorization.

## Verification

- Exact private v2 packet reproduced byte for byte with the offline packager. The same Studio integrity parser passed 12 checks against the pinned source, including the original B2 viewed comment and five byte-exact archive files. The pure integrity run uses the existing expected owner digest and Work identifiers. It does not create an authenticated session or sign.
- Focused public tests passed 9/9 with synthetic data. Coverage includes bytes, owner/Work scope, B3, provenance, expiry, destination, unsupported authority, digest-only bodies, view interruption, one seal and receipt-only readback. The Studio typecheck and type-aware lint passed against the generated A116 contract. The full Studio suite passed 2,894 tests. The local Vite build with the feature enabled succeeded and reported its chunk-size warning.
- Author tests and independent signed-browser acceptance are separate evidence. Only a disposable fixture may exercise the signed flow here. The runtime packet and local packagers live in the coordinator’s private workspace.

The feature requires the matching digest-only API and database successor. This handoff confers no release, hosted execution, billing, provider, signing or Build authority. Treat an unresolved approval as held and reconcile its original receipt.
