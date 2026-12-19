# Decision benchmark

200 cases (100 order, 50 weight, 50 followup): 135 in the tuning set, 65 held out.

65 of the 65 held-out labels and 135 of the 135 tuning labels are still DRAFTS: the output of a script’s rule, not a person’s judgement. Every figure against a draft is a distance from that script and nothing more. The held-out third is labelled blind by the owner; until it is, no row here says how good anything is.

One request per case, so a latency and a cost are those of one decision. Each rate shows its 95% interval and its count.

Wrong action: for the order, the item labelled first is not among the visible four; for the follow-up, an offer the label does not want. Withheld: an offer the label wants that was not made. Fallback: the baseline answered instead (an error, an answer outside what was offered, or more than 400 ms).

The bar (acceptance 07 §3) is read on the held-out cases only, against the rules for the order and against the plain hand rule for the two questions that have no rule; both sides of the follow-up error must be no worse. Under 30 cases it reads "too few cases".

Only the order has a rule today (04 §4). The weight and the follow-up have none: their "rules" rows are a constant, shown for scale, and the plain hand rule is a proposal for the owner to confirm or replace.

| Adapter | Use | Set | Cases | Accuracy | Wrong action | Withheld | Fallback | Median | 95th | Cost per 1,000 | Bar |
|---|---|---|---|---|---|---|---|---|---|---|---|
| rules | Order beside the lead | all | 100 | 34.0% (25 to 44, n=100) | 7.0% (3 to 14, n=100) | n/a | 0.0% (0 to 4, n=100) | in process | in process | $0.0000 |  |
| rules | Order beside the lead | held out | 33 | 42.4% (27 to 59, n=33) | 9.1% (3 to 24, n=33) | n/a | 0.0% (0 to 10, n=33) | in process | in process | $0.0000 |  |
| no rule exists today; constant baseline (always sentence) | Weight of a version card | all | 50 | 68.0% (54 to 79, n=50) | n/a | n/a | 0.0% (0 to 7, n=50) | in process | in process | $0.0000 |  |
| no rule exists today; constant baseline (always sentence) | Weight of a version card | held out | 16 | 75.0% (51 to 90, n=16) | n/a | n/a | 0.0% (0 to 19, n=16) | in process | in process | $0.0000 |  |
| plain hand rule | Weight of a version card | all | 50 | 82.0% (69 to 90, n=50) | n/a | n/a | 0.0% (0 to 7, n=50) | in process | in process | $0.0000 |  |
| plain hand rule | Weight of a version card | held out | 16 | 87.5% (64 to 97, n=16) | n/a | n/a | 0.0% (0 to 19, n=16) | in process | in process | $0.0000 |  |
| no rule exists today; constant baseline (always offer) | Follow-up after approval | all | 50 | 46.0% (33 to 60, n=50) | 54.0% (40 to 67, n=50) | 0.0% (0 to 7, n=50) | 0.0% (0 to 7, n=50) | in process | in process | $0.0000 |  |
| no rule exists today; constant baseline (always offer) | Follow-up after approval | held out | 16 | 43.8% (23 to 67, n=16) | 56.3% (33 to 77, n=16) | 0.0% (0 to 19, n=16) | 0.0% (0 to 19, n=16) | in process | in process | $0.0000 |  |
| plain hand rule | Follow-up after approval | all | 50 | 84.0% (71 to 92, n=50) | 16.0% (8 to 29, n=50) | 0.0% (0 to 7, n=50) | 0.0% (0 to 7, n=50) | in process | in process | $0.0000 |  |
| plain hand rule | Follow-up after approval | held out | 16 | 87.5% (64 to 97, n=16) | 12.5% (3 to 36, n=16) | 0.0% (0 to 19, n=16) | 0.0% (0 to 19, n=16) | in process | in process | $0.0000 |  |
