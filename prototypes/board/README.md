# The board in Luis's room

Step 2 of the design studio: one board, Sophia's voice, and real screens. It runs only on this computer.
The room, the people and the project in it are simulated. The pictures of the room are drawn after Luis's videos, which are still in progress.

## Start
1. Double-click `start.command`. If the Mac refuses, run `bash start.command` in the Terminal.
2. Type the OpenAI key in the hidden window. It stays in the running program and is not saved.
3. Chrome opens http://localhost:4756. Press **Talk with Sophia** and allow the microphone.

Node 22 or later and Google Chrome are needed. Spending stops at $4. For another limit: `LIMIT=2 bash start.command`.

## Try it
Talk as you would with a colleague. For example:
- "Make me a new sign-in page."
- While it is made: "Then let's talk about the home page. I want to see first what waits for me."
- "I like the second one, but calmer, with evening light." Then: "Build it."
- "Make the card larger." Or press **Ask for a change**, press a part, and say what should be different.
- "How does a one-time code work?"
- "Give me a moment." She stays quiet until you speak again.

Pictures, PDFs and links go into **Bring something**, or are dropped on the page. Say what to take from them.

## How it works
- She hears a wish and says what she begins. While it runs she offers the next open subject.
- A new page starts as three painted directions (about 30 seconds). The one you choose is built as a real page on its painting (about a minute). A change is on the board in a few seconds.
- Several pieces can be made at the same time. A result waits in the row below until there is a pause.
- **Closer** shows all pieces side by side. **Keep it** saves the pages, the paintings and what was said in `runs/`.

| Job | Model |
| --- | --- |
| Voice, and seeing the board | GPT-Live 1.2 |
| What is meant | GPT-6 Luna through the Decisions API |
| Painted directions | GPT Image 2.6 Sunburst |
| Writing pages and explanations | GPT-6.3 Astra |
| Brief, looking, changes and repairs | GPT-6.2 Sol |
| Checking the brief, reading documents | GPT-6 Luna |

## Known limits
- The place behind a page is one still picture. People in it do not move, and there is no phone version.
- Pages do not keep anything: a sign-in or a sent message is played out.
- Pieces are gone when the page is reloaded, unless they were kept.

## Check
`npm` is not needed. `OPENAI_API_KEY=x node --test tests/*.mjs` runs all tests with stand-in models and costs nothing.
