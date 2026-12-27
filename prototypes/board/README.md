# One board, one Sophia

A local test in Luis's room: designs, pictures and explanations on one board, and one conversation that moves between them. It runs only on this computer.
The room, the people and the project in it are simulated. The pictures of the room are drawn after Luis's videos, which are still in progress.

## Start
1. Double-click `start.command`. If the Mac refuses, run `bash start.command` in the Terminal.
2. Type the OpenAI key in the hidden window. It stays in the running program and is not saved.
3. Chrome opens http://localhost:4757. Press **Talk with Sophia** and allow the microphone.

Node 22 or later and Google Chrome are needed. Spending stops at $4. For another limit: `LIMIT=2 bash start.command`.

## Try it
Talk as you would with a colleague, in any order. For example:
- "Can you help me design something?" She asks what it is before she begins anything.
- "Show me three directions for a studio room. Do some research first."
- "I like option two. Show me how that looks during a meeting."
- "Can you explain how our repository handles this?" If she has no link yet, she asks for it and goes on once it is there.
- "Show me the designs again." Then: "Back to the diagram." Nothing is drawn twice, and she goes on where the two of you stopped.
- "Make the lamp in the first one smaller." Or press a painting, draw around a part, and say what should change.
- "Give me a moment." She stays quiet until you speak again.

Links, documents, pictures and code go into **Bring something**, into the line at the bottom, or are dropped on the page.

## How it works
- She hears a wish and says what she begins. While it runs you can go anywhere else; finished work never takes the front by itself.
- **Designs** start as three painted directions (about 30 seconds). The one you choose is built as a real page on its painting (about a minute), and a change is there in a few seconds. In a painting only the part you mean is painted again.
- **Explanations** begin with an overview and go deeper part by part. She talks through them, follows what you look at and press, and waits where she was when you leave.
- **Reading**: a public GitHub repository, a website, a PDF, Word, PowerPoint, Excel or text file, or the web when you ask for research. Under every explanation stands what was really read. She may only say that she read what stands there.
- **Closer** shows all pieces side by side. **Keep it** saves the pages, the paintings and what was said in `runs/`.

| Job | Model |
| --- | --- |
| Voice, and seeing the board | GPT-Live 1.2 |
| What is meant | GPT-6 Luna through the Decisions API |
| Painted directions and changes in them | GPT Image 2.6 Sunburst |
| Writing pages and explanations | GPT-6.3 Astra |
| Brief, reading, looking, changes and repairs | GPT-6.2 Sol |
| Checking the brief, choosing what to open | GPT-6 Luna |

## Known limits
- The place behind a page is one still picture. People in it do not move, and there is no phone version.
- Pages do not keep anything: a sign-in or a sent message is played out.
- Pieces are gone when the page is reloaded, unless they were kept.
- Private repositories and pages behind a sign-in cannot be opened. Attach the files instead.

## Check
`npm` is not needed. `OPENAI_API_KEY=x node --test tests/*.mjs` runs all tests with stand-in models and costs nothing.

## Built with
Explanations use Open Intelligent UI by Thesys (MIT, see `LICENSE-open-intelligent-ui`), React (MIT) and modern-screenshot (MIT). `public/tell.js` and `public/tell.css` are built from `src/` with `build.mjs`, which needs a copy of that repository; the ready files are included.
