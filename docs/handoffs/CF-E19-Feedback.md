# CF-E19 · Finch B2 feedback

Davide authorized this local Studio slice from `0075aff9822129f1784b469b1f3f9795caaf89ed` for the fictional Finch project.

After the private preview confirms a served native B2, Studio offers **Feedback on v2**. The comment uses the existing signed feedback route and the viewed version's exact view ID, manifest digest and entry digest. The same account can reopen B2 and read its history after B3 is retained and Studio reloads.

Feedback on B1 can still supply the B2 revision flow. The B2 comment ends at its saved receipt. Approval and mapped precision editing remain separate actions. The native feedback controls are scoped to B1 and its B2 child.

## Independent browser check

Use an exact compiled Studio and a fresh disposable loopback API, PostgreSQL and private viewer with a deterministic provider. The signed journey follows Work → Brief → B1 → B1 feedback → B2 revision → exact B2 preview. The [browser checks](../../apps/studio/e2e-served/native-finch-b2-feedback.ts) are callable from that journey on the B2 page.

- Call `exerciseNativeB2Feedback` before B2 approval. Its fixture callback expires the exact already-served permit after Studio submits to the feedback route. The signed API must reject the stale attempt. Reopen B2 and drop one accepted response. After reloading, the user must explicitly check the original with the same body and key. The later unsent edit must survive.
- Separately approve B2 and use the precision editor to retain B3. After hard reload on B3, reopen B2 and call `assertSavedNativeB2Feedback` with its original receipt. Compare the signed B1, B2 and B3 feedback histories and approval list. The original B1 history and sole B2 approval should remain, and B3 should have no feedback or approval.
- In separate signed viewer and outside contexts, check that B2 feedback is unavailable for both read and save. Check the original B2 receipt in an eligible 390 px touch context. Verify that only B1 and B2 authoring produced model calls.

The fixture setup, first observations and redacted receipts live in the local CF-E19 feedback report. The author run uses loopback services and synthetic data. Hosted qualification and production testing are separate.
