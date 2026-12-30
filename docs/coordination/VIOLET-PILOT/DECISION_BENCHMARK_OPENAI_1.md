# Decision benchmark · first model run

22 December 2026. OpenAI Decisions (`gpt-6-luna`), run from a cloud session under the owner's ceiling of $2. Everything on this page together cost about 8 cents. The questions held made-up situations only.

## Result

**No model takes over Home's order.** On the owner's 33 blind order cases, no form of the model is clearly closer to his answers than the default order written from his words, and that order names the same first card most often. Speed and price are not the obstacle.

| Order, 33 held-out cases | Same card first | Of his four, shown | Pairs in his order | Exactly his four |
|---|---|---|---|---|
| The default order (his words) | 64% | 67% | 60% | 1 |
| Model, with his words | 45% | 67% | 54% | 1 |
| Model, without them | 45% | 64% | 53% | 0 |
| Model, one question, ranked by its probabilities | 48% | 68% | 55% | 4 |
| Model, a yes or no per item | 36% | 67% | 52% | 0 |
| Model, shown 8 of his other answers | 55% | 70% | 55% | 2 |
| Model, shown all 32 of his other answers | 48% | 71% | 56% | 2 |
| No model: kinds ranked from his other 32 answers | 58% | 67% | 58% | not counted |
| A random order | 15% | 60% | 38% | not counted |

On the same first card, held against the default case by case, only the yes-or-no form is worse beyond chance (p = 0.01, exact paired test); the other model forms are not (p from 0.07 to 0.58). So the table supports "no gain found", not "the model is worse".

| Other questions, 16 held-out cases each | Model | Plain hand rule |
|---|---|---|
| Card size of a new version | 15 of 16 | 12 of 16 |
| Offer the follow-up after an approval | 9 of 16 | 16 of 16 |

The card size is the one place where the model did better. Sixteen cases are too few to act on (the bar needs 30), and against the script's 34 tuning labels it did worse than the hand rule.

- **Latency:** order questions took 194 ms in the middle and 257 ms at the 95th percentile, under the 400 ms limit. First calls on a new connection took longer (about 0.5 to 1.3 s were seen).
- **Cost:** about 13 cents for 1,000 order decisions.
- **Stability:** the same 200 cases asked twice gave the same 200 answers.

## What was learnt

- Home asks for each place separately, and the model then answers each on its own: it named one card twice in 24 of 33 cases. One question read by its probabilities avoids that, and is the form to use if a model is tried again.
- The model's stated confidence fell below 0.5 for at least one place in all 33 cases. Home, as built, would have refused every one of these answers and shown the default order.
- Why the model does not do better is not known. Two explanations are open: the signals (kind, minutes, flags) say too little about what matters, or the owner's own answers vary. A second blind pass by the owner would settle the second.

## How far to trust it

The first two model rows and the two 16-case questions were fixed before the run. The other forms were tried afterwards on the same 33 cases, so they are exploratory. The default order was written after the owner's labels were seen, though from his words. The rows with his other answers leave out the case being asked. An answer could take up to 5 s and still count in this run; the 400 ms limit was read separately.
