# Work on pictures with Sophia

A small test page for your own computer. Sophia hears you, sees the board as live video, and changes several parts of a picture at the same time. It is not part of the product.

## Start it

You need Node 22 or later, Chrome, a microphone, and an OpenAI key.

1. Open a terminal in this folder.
2. Put your key in `OPENAI_API_KEY` for this terminal.
3. Run `node server.mjs`.
4. Open http://localhost:4748 in Chrome and press **Start talking**.

Spending stops at $4 each time it is started. For another limit, run `LIMIT=1 node server.mjs`. The running total shows in the terminal.

## Things to try

- "Draw one picture of the Eiffel Tower with cherry trees and a bench."
- "What do you see? What would you improve?"
- "Make the sky a sunset, the bench red, and add a black cat on the right." While that runs: "And turn on the lamp."
- "Add a very tall Christmas tree with a star on top."
- Rest the pointer on one part, then another: "Make this one yellow, and swap this one for a cactus."
- Drag a box around an empty spot: "Put a bicycle here."
- "Put the bench back as it was." "Make a variation where we are closer."

You can type instead of talking.

## How it works

- Sophia is sent the board only, drawn a second time for her: the pictures, their letters, your pointer and what is being changed. Never your screen or camera. **What Sophia sees** shows it.
- Every part has its own job. Parts that lie apart are changed together. A change on the same spot waits for the one before it.
- Only what changed inside a part's area is laid over the picture, so the rest stays exactly the same and each change can be undone alone.

When a call ends, the words, the times and the pictures are saved in `sessions/` in this folder. The sound is not saved.

## Changed after the first live call (22 December)

- A change that runs past its area now gets more room, so nothing is cut off. A second try at the same part starts with a larger area.
- Every finished picture is looked at before Sophia hears that it is done. If a change to one part is not right, it is tried once more; if it is still wrong, she is told what is wrong.
- The same request handed over twice is acted on once.
- A tap selects one part. Hold Shift to add another.
- Changes reach the outer edge of the picture, and a call is saved once.

Tested with typed words and stand-in answers, plus one real tall Christmas tree and the same tree cut off on purpose. Not tested yet: these repairs in a live call.
