// Is it understood what the person wants, also when it is open or meant for what they look at? Labels by Claude.
// Asks the real decision model with OPENAI_API_KEY; one run costs about a tenth of a cent.
const { core } = await import('../core.mjs')
let usd = 0; let wrong = 0; const c = core({ key: process.env.OPENAI_API_KEY, charge: (w, x) => { usd += x } })
const view = 'On their screen now: the section “What sent actually guarantees”. It says: A permanent failure (5xx) leads to a bounce. Marked words, meant by “this”: “store-and-forward”.'
const t = [
 ['Research what other coffee roasters do and then show me three directions for our packaging', 'draw_designs', true], ['Show me three directions for a landing page for a yoga studio', 'draw_designs', false], ['Look at how the best dashboards do it first, then draw me one', 'draw_designs', true],
 ['I want to open a small café by the harbour', 'ask_back'], ['Can you help me with our launch?', 'ask_back'], ['Hi Sophia, I have an idea for an app', 'ask_back'], ['Can you research electric cargo bikes and write it up for me?', 'explain', true], ['we need a new look for the packaging of our tea', 'draw_designs', false], ['Draw me a poster about the sea', 'draw_designs', false],
 ['What does this mean?', 'just_answer', , view], ['I do not get this part', 'just_answer', , view], ['Can you make this shorter?', 'change_page', , view], ['And why does this matter?', 'just_answer', , view]]
for (const [latest, want, src, v] of t) { const d = await c.decide({ conversation: `Person: ${latest}`, latest, stage: v ? 'topic' : 'empty', view: v, page: v ? 'root = Col([a])\na = Col([Title("What sent actually guarantees"), Text("Email is a store-and-forward system.")])' : '', title: v ? 'How an email reaches an inbox' : '' }); const good = d.name === want && (src === undefined || src === d.sources); if (!good) wrong++; console.log(good ? 'ok ' : 'X  ', latest, '|', d.name, d.sure, d.sources) }
console.log(usd)
if (wrong > 1) process.exitCode = 1 // one close call is known: “I do not get this part”
