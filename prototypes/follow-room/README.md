# A room with Sophia

> A prototype, kept here so that it is not lost. It is not wired into the product, nothing imports it, and it is outside the repository's formatting and lint gate. It was used in a real call on 23 December 2026, and so was the version before it.

A small test page for your own computer. You join a room and say what is on your mind. Sophia puts things on the stage while you talk: pictures and design directions you can edit and choose from, and explanations with words, diagrams and figures. She follows what you look at and what you press. You can go from one thing to another at any time in the same call, and nothing is lost. It is not part of the product.

## Start it

You need Node 22 or later, Chrome, a microphone, and an OpenAI key. The page is built once first. Its building blocks come from [Open Intelligent UI](https://github.com/thesysdev/open-intelligent-ui) (MIT), which is cloned beside this repository and not copied into it:

```sh
git clone https://github.com/thesysdev/open-intelligent-ui <clone>
cd <clone> && git checkout 068982d && npm ci && npm install --no-save modern-screenshot@4.7.0
```

Then, in this folder:

1. Run `REPO=<clone> node build.mjs`.
2. Put your key in `OPENAI_API_KEY` for this terminal.
3. Run `node server.mjs`.
4. Open http://localhost:4754 in Chrome and press **Join the room**.

Spending stops at $2.00 each time it is started, so a restart begins at zero again. For another limit, run `LIMIT=1.50 node server.mjs`. The running total shows in the terminal. The most that a running piece of work can cost is kept back until it is done, between $0.44 and $0.76 for a page, so near the limit a new page may be refused early. A real page costs $0.11 to $0.28.

## Things to try

- **Start openly.** Say something like "I want to open a small café by the harbour". She should ask about your wish, not offer you a menu.
- **Lead the page.** Ask "How does an e-mail get to someone's inbox? I am a developer." While she talks, scroll to another section and stay there for about three seconds. She should end her sentence and go on with that section. The page should never move against you, and **Back to Sophia** takes you to where she is.
- **Read in peace.** Scroll back to something she already explained. She should wait until you press the button, scroll on, or say "go on".
- **Press things.** Press a step in a figure, or a box in a diagram. She should say what it is or what changed, then pick up the thread. Press several steps quickly: only the last one counts.
- **Point.** Mark a few words, or just look at a section, and ask "what does this mean?"
- **Ask for several things.** On a design: "Put three tabs at the top that read Plan, Draft and Done", and a moment later "call the middle one Build". She should only call done what is really there.
- **Research before a design.** "Look up how the best habit trackers do it, then show me two directions."
- Interrupt her in the middle of a line. Say "wait", and later "go on".

You can type instead of talking. Then she writes and draws, but questions in between are only answered in a call.

## How she follows you

- Sophia moves the page along until you scroll. From then on it is yours, until you press the button, ask for something new, or say "go on".
- After one second on a section, she gets a quiet note with its title, its words, how its controls stand, and what you marked. She does not speak because of a note.
- After three seconds on another section she goes on there. What was passed over comes at the end.
- A line for every box and every step is written together with the page, so an answer to a press needs no further model.
- When to react is decided by fixed rules, not by a model. The quiet notes follow OpenAI's own guidance for sharing what is on screen with GPT-Live.

## How the room works

- One stage, two things that can stand on it: the board with the pictures, and the explanations. The list on the left goes to either.
- Before anything happens, a small model reads your words together with what is on the stage and picks what you want: draw, change, choose, show, explain, go deeper, go back, go on, or ask back when it is still open what you want to have. It takes about a quarter of a second.
- Changes to a picture go on while Sophia explains. She does not interrupt herself for them; she tells you the news before her next question.
- When you leave an explanation in the middle, it waits, also when a call ends. When you ask to go back, or join again, Sophia says where you were and asks whether to go on. When you press it in the list, she goes on.
- What you say about a page is about the one you went to, not about the newest one.
- Pictures are always landscape. Each result is looked at before Sophia says it is done, and a change to a part is tried once more if it is not right.
- Click a part of a picture, or drag a box around it, and say what should change. Changes can be undone one by one.

## How an explanation is made

- The page is written in the language of Open Intelligent UI, with its own instructions and building blocks. Sophia's lines are written between the parts.
- Each part with a drawing, a chart or photos is looked at once it is written. What is faulty is repaired, up to twice, and looked at again. If it is still faulty, Sophia is told so before she speaks about it.
- For each photo, up to eight are found on Wikipedia and Wikimedia Commons, then on the open web, and one is chosen by looking at them. If none fits, an everyday scene is drawn and marked "Drawn by Sophia". A real place, person or work is never drawn; its place is left out.
- Sophia sees only the part of the page that is on your screen, with your pointer. Never your screen or camera. **What Sophia sees** shows it.

When a call ends, the words, the times and the page are saved in `sessions/` in this folder. The sound is not saved. If you close the tab during a call, nothing is saved. Photos and drawings are kept in `pictures/`.

## Which model does what

| Job | Model |
|---|---|
| Writes the page and Sophia's lines | GPT-6.3 Astra |
| Reads sources, also before a design, looks at each part, repairs it, judges photos | GPT-6.2 Sol |
| Finds photos on the web | GPT-6.1 Terra |
| Works out what the person wants | GPT-6 Luna through OpenAI's Decisions |
| Speaks and listens | GPT-Live 1.2 |
| Works out changes to a picture, finds its parts, looks at the result | GPT-6.2 Sol |
| Draws design directions, changes and everyday scenes | GPT Image 2.6 Flare |

## How it answers

- The first answer is an overview of the whole topic. Then Sophia offers to go deeper and names the part she would start with. Each yes adds one part, on a page of its own with the same mix of words and visuals, and ends with the next offer. The person can pick another part, name one of their own, ask something in between, or say no.
- The parts stand under the overview in the list on the left; those not explained yet are pale and can be pressed. Nothing is written before the yes, so a part nobody wants costs nothing.
- Every explanation stays. A new subject stops a page that is still being written, and is added below. Small wishes change the page they belong to, also while another one is written, and the list on the left goes back to any of them.
- Words and visuals take turns: a short text, a diagram, a short text, an interactive figure, a short text. At most one diagram for each answer, and one or two figures the person can play with. Everyday questions start with the figure.
- For products, projects and recent things the sources are read first and listed under the explanation. The diagram rules follow [diagram-design](https://github.com/cathrynlavery/diagram-design) (MIT).
- Photos that Wikimedia does not have are searched on the open web, looked at in the same way and shown with their source.
- A part is only checked once everything it uses has been written, and a repair changes only the wrong pieces.

## Tests

With the server running (`LIMIT=0.01 OPENAI_API_KEY=none node server.mjs`) and the repository installed (`pnpm install`, for Playwright):

- `node tests/standin.mjs follow` plays a whole call with a fake voice and a recorded page, without a model. The other scenarios are listed in the file. Set `CHROME` if Chrome is not where Playwright looks for it.
- `node tests/standin.mjs late` and the other scenarios in the second and third list play what went wrong once.
- `node --test tests/offline.mjs` tests the server, the choice of actions and the photos. It needs no running server.
- `PAGE=mail node tests/boxes.mjs` presses every named thing in the drawings.
- `node tests/wordings.mjs` asks the real decision model and needs a key.

## Tested so far

With the stand-in voice: following to another section, coming back to what was skipped, waiting while something is read again, quick presses, boxes, marked words, two changes to the same place, and reading before drawing.

Two rounds of independent review of the code on the same day found about 60 faults, among them changes that went to the wrong page or were overwritten, an explanation that did not go on after a visit to the board, answers that broke off and counted as finished, and a spending limit that could be passed. They are repaired and tested with the stand-in voice, not in a real call.

In a real call of four minutes on 23 December 2026: the open welcome, reading sources first, following the section the person was on, and one press. She ended the sentence she was in, stayed on the right section, and the page never moved against the person. Two repetitions came up and are repaired since: a step was explained twice when it was pressed just as she began it, and a section she had explained in an answer of her own was started again. The repairs are only tested with the stand-in voice.

Known and open:

- Pressing a box in a diagram, marking words, and the reports about finished changes are untested with the real voice.
- She still sometimes hands over a line as if it were a request. It is ignored, but it costs a moment.
- Checking and repairing a technical diagram can take 40 seconds, and the person sees it change meanwhile.
- What is written after a call has ended is not saved.
- Photos from the open web are untested. The server only follows public `https` addresses, but does not check what a name resolves to.
