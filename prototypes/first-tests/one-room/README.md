# A room with Sophia

A small test page for your own computer. You join a room and say what is on your mind. When you want something designed, Sophia draws directions you can edit and choose from. When you want to understand something, she explains it step by step with words, diagrams and figures. You can go from one to the other at any time in the same call, and nothing is lost. It is not part of the product.

## Start it

You need Node 22 or later, Chrome, a microphone, and an OpenAI key. Nothing has to be installed.

1. Open a terminal in this folder.
2. Put your key in `OPENAI_API_KEY` for this terminal.
3. Run `node server.mjs`.
4. Open http://localhost:4754 in Chrome and press **Join the room**.

Spending stops at $2.00 each time it is started. For another limit, run `LIMIT=1 node server.mjs`. The running total shows in the terminal.

## Things to try

- "We need a cover picture for our autumn newsletter. Show me three directions." Then: "Show me the second one large", "Put a steaming mug of tea in the front on the left".
- While she is changing it: "Why do leaves turn red in autumn?" Then: "Back to the cover", and "That is the one, we take it".
- "How does the heart pump blood?" When she offers to go deeper: "yes", or "yes, but the valves first".
- From an explanation to a picture: "Use that heart shape in a logo."
- Something open, such as "Help me with onboarding". She should ask which of the two you want.
- Interrupt her in the middle of a line. Say "wait", and later "go on".

You can type instead of talking.

## How the room works

- One stage, two things that can stand on it: the board with the pictures, and the explanations. The list on the left goes to either.
- Before anything happens, a small model reads your words together with what is on the stage and picks what you want: draw, change, choose, show, explain, go deeper, go back, go on, or ask back when it is open. It takes about a quarter of a second.
- Changes to a picture go on while Sophia explains. She does not interrupt herself for them; she tells you the news before her next question.
- When you leave an explanation in the middle, it waits. When you come back, Sophia says where you were and asks whether to go on.
- Pictures are always landscape. Each result is looked at before Sophia says it is done, and a change is tried once more if it is not right.
- Click a part of a picture, or drag a box around it, and say what should change. Changes can be undone one by one.

## How an explanation is made

- The page is written in the language of Open Intelligent UI, with its own instructions and building blocks. Sophia's lines are written between the parts.
- Each part with a drawing, a chart or photos is looked at once it is written. What is faulty is repaired, up to twice, and looked at again. If it is still faulty, Sophia is told so before she speaks about it.
- For each photo, up to eight are found on Wikipedia and Wikimedia Commons, then on the open web, and one is chosen by looking at them. If none fits, an everyday scene is drawn and marked "Drawn by Sophia". A real place, person or work is never drawn; its place is left out.
- Sophia sees only the part of the page that is on your screen, with your pointer. Never your screen or camera. **What Sophia sees** shows it.

When a call ends, the words, the times and the page are saved in `sessions/` in this folder. The sound is not saved. Photos and drawings are kept in `pictures/`.

## Which model does what

| Job | Model |
|---|---|
| Writes the page and Sophia's lines | GPT-6.3 Astra |
| Reads the sources, looks at each part, repairs it, judges photos | GPT-6.2 Sol |
| Finds photos on the web | GPT-6.1 Terra |
| Works out what the person wants, designing or explaining | GPT-6 Luna through OpenAI's Decisions |
| Speaks and listens | GPT-Live 1.2 |
| Works out changes to a picture, finds its parts, looks at the result | GPT-6.2 Sol |
| Draws design directions, changes and everyday scenes | GPT Image 2.6 Flare |

## How it answers

- The first answer is an overview of the whole topic. Then Sophia offers to go deeper and names the part she would start with. Each yes adds one part, on a page of its own with the same mix of words and visuals, and ends with the next offer. The person can pick another part, name one of their own, ask something in between, or say no.
- The parts stand under the overview in the list on the left; those not explained yet are pale and can be pressed. Nothing is written before the yes, so a part nobody wants costs nothing.
- Every explanation stays. A new subject is added below, small wishes change the one they belong to, and the list on the left goes back to any of them.
- Words and visuals take turns: a short text, a diagram, a short text, an interactive figure, a short text. At most one diagram for each answer, and one or two figures the person can play with. Everyday questions start with the figure.
- For products, projects and recent things the sources are read first and listed under the explanation. The diagram rules follow [diagram-design](https://github.com/cathrynlavery/diagram-design) (MIT).
- Photos that Wikimedia does not have are searched on the open web, looked at in the same way and shown with their source.
- A part is only checked once everything it uses has been written, and a repair changes only the wrong pieces.

## Tested so far

With the real models and typed words, once: three directions, one shown large, a mug added while the page about autumn leaves was written, back to the board, choosing it, and back to the leaves. Understanding what is wanted: 41 written requests about both sides, all right after the wording was adjusted on them; 18 more, written afterwards, 17 right at the first try. With a stand-in for the voice: leaving an explanation in the middle and coming back, news from the board, asking back. Not tested yet: the room with the real voice, and showing photos from the web.
