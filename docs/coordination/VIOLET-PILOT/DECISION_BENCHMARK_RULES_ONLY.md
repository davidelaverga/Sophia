# Decision benchmark

200 cases (100 order, 50 weight, 50 followup), 65 held out. 200 of 200 labels are drafts the owner has not corrected: until they are, accuracy says how far an adapter is from the drafts, not from what a careful person wants.

Wrong action: the item labelled first is pushed out of the visible set, or a follow-up is offered that the label says not to offer. Fallback: the rules would have answered instead (an error, an answer outside what was offered, or more than 400 ms). The bar is read on the held-out cases only (acceptance 07 §3).

| Adapter | Use | Set | Cases | Decisions | Accuracy | Wrong action | Fallback | Median | 95th | Cost per 1,000 | Bar |
|---|---|---|---|---|---|---|---|---|---|---|---|
| rules | Order beside the lead | all | 100 | 349 | 51.0% | 4.0% | 0.0% | in process | in process | $0.0000 |  |
| rules | Order beside the lead | held out | 33 | 118 | 57.6% | 6.1% | 0.0% | in process | in process | $0.0000 |  |
| rules | Weight of a version card | all | 50 | 50 | 62.0% | n/a | 0.0% | in process | in process | $0.0000 |  |
| rules | Weight of a version card | held out | 16 | 16 | 62.5% | n/a | 0.0% | in process | in process | $0.0000 |  |
| rules | Follow-up after approval | all | 50 | 50 | 42.0% | 58.0% | 0.0% | in process | in process | $0.0000 |  |
| rules | Follow-up after approval | held out | 16 | 16 | 37.5% | 62.5% | 0.0% | in process | in process | $0.0000 |  |
| rules | All three | all | 200 | 449 | 51.5% | 22.0% | 0.0% | in process | in process | $0.0000 |  |
| rules | All three | held out | 65 | 150 | 53.8% | 24.5% | 0.0% | in process | in process | $0.0000 |  |
