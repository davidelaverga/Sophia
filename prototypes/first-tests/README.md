# The first voice tests

> Kept for reference. Nothing here is part of the product. The board in `../board` and the room in pull request 676 grew out of these.

| Folder | What it tried | Address |
| --- | --- | --- |
| `talk-while-drawing/` | You talk, Sophia answers, and pictures are drawn while you both talk | http://localhost:4747 |
| `see-and-edit/` | She sees the board as live video and changes several parts of a picture at the same time | http://localhost:4748 |
| `explain-with-sophia/` | She explains a topic on a page made for it: first in one go, then an overview that goes deeper part by part. Its five versions are five commits | see its README |
| `one-room/` | One entry for both: designs and explanations, chosen by what you mean | see its README |

Each needs Node 22 or later, Chrome, a microphone, and a key in `OPENAI_API_KEY`: `node server.mjs`. Spending stops by itself, and the README of each says where.

`explain-with-sophia/` and `one-room/` are built once first, from a clone of [Open Intelligent UI](https://github.com/thesysdev/open-intelligent-ui) (MIT) that lies outside this repository:

```sh
git clone https://github.com/thesysdev/open-intelligent-ui <clone>
cd <clone> && git checkout 068982d && npm ci && npm install --no-save modern-screenshot@4.7.0
cd <this folder>/one-room && REPO=<clone> node build.mjs
```

## `trials/`

Scripts behind single questions, as they were run. They hold paths of the computer they ran on, and they are not meant to be started again as they are. Their results are in the project's documents.

| Folder | The question |
| --- | --- |
| `intelligent-ui-scenes/` | How would six moments with Sophia look if the interface were composed for each? The scenes are written by hand |
| `json-render-checks/` | How do json-render, OpenUI and A2UI compare in size, checking and streaming? |
| `a2ui-cards/` | Can our own cards be described in A2UI? It needs the surface of the Violet pilot branch |
| `openai-voice-and-pictures/` | Do OpenAI's voice, sight and picture models work together in one call? |
| `open-intelligent-ui-relay/` | A small relay that holds the key and stops spending, to run Open Intelligent UI unchanged |
| `explain-page/` | One explanation in the look of the Studio |
| `diagram-comparison/` | Which way of drawing technical diagrams is best? The example is the public documentation of Omi |
| `lesson-3d/` | The first lesson in 3D, on the stage of Visualize |
