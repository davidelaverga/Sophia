// Are the person's words understood? Labels written before the first run. "real" = said in the live call on 22 December.
import { EnvHttpProxyAgent, fetch, setGlobalDispatcher } from 'undici'
setGlobalDispatcher(new EnvHttpProxyAgent()); globalThis.fetch = fetch
import { core } from './ex/core.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
let usd = 0
const c = core({ key: 'added-by-proxy', charge: (_, x) => { usd += x }, guard: () => { if (usd > 0.2) throw new Error('stop') } })
const code = (f) => JSON.parse(readFileSync(`/tmp/oa/x-${f}.json`)).code
const opt = (...l) => l.map((x) => (typeof x === 'string' ? { value: x, label: x } : { value: x[0], label: x[1] }))
const DEV = `root = Col([intro, options, compare])\nintro = Col([Title("AI voice recorders and note takers"), Text("Three kinds: a card on the phone, a wearable, a phone app.")])\noptions = Row([Card([Title("Plaud Note"), Text("A thin card on the back of the phone.")]), Card([Title("Omi"), Text("A small open source wearable.")]), Card([Title("Pixel Recorder"), Text("An app that works offline.")])])\ncompare = Text("They differ in where the sound is processed.")`
const done = 'nothing is being written; the explanation was talked through', talk = 'the explanation is on screen and Sophia is talking through it'
const ctx = {
  empty: { page: '', title: '' },
  dev: { page: DEV, title: 'AI voice recorders and note takers', status: done, before: 'Person: show me some options about AI devices that record voice and take notes\nSophia: They differ mainly in where the sound is processed. Is that clear?' },
  omi: { page: DEV.replace('AI voice recorders and note takers', 'Omi, an open source wearable'), title: 'Omi, an open source wearable', earlier: [{ number: 1, title: 'AI voice recorders and note takers' }], status: done, before: 'Person: tell me about Omi\nSophia: Omi is a small wearable that listens and takes notes. Is that clear?' },
  writing: { page: 'root = Col([intro, arch])\nintro = Col([Title("Omi, software architecture"), Text("Firmware, app and backend.")])', title: 'Omi, software architecture', earlier: [{ number: 1, title: 'AI voice recorders and note takers' }, { number: 2, title: 'Omi, an open source wearable' }], status: '“Omi, software architecture” is being written, and parts of it are not on screen yet', before: 'Person: show me the architecture in detail\nSophia: I am putting it on the page.', handled: ['explain: show me the architecture in detail'] },
  moon: { page: code('moon'), title: 'Why the moon changes shape', earlier: [{ number: 1, title: 'How the heart pumps blood' }, { number: 2, title: 'Why sourdough rises' }], controls: { $p: { now: '4', options: opt(['0', 'New moon'], ['2', 'First quarter'], ['4', 'Full moon'], ['6', 'Last quarter']) } }, status: talk, before: 'Person: why does the moon change shape\nSophia: Half of the moon is always lit. We just see that half from different sides.' },
  save: { page: code('saving'), title: 'Saving 200 a month', earlier: [{ number: 1, title: 'Why the moon changes shape' }], controls: { $years: { now: 30, options: opt([10, '10'], [20, '20'], [30, '30'], [40, '40']) }, $rate: { now: 5, options: opt([3, '3'], [5, '5'], [7, '7']) } }, status: talk, before: 'Person: what does saving 200 a month become\nSophia: After thirty years at five percent it is about 166 thousand.' },
}
const E = 'everyday', T = 'technical'
// context, words, right actions (first is best), depth, sources, set or back, real
const cases = [
  ['empty', 'show me, explain me some options about AI devices that records voice and take notes', ['explain'], E, true, null, 1],
  ['dev', 'What about the Omni device? Can you explore and dive deeper into Omni', ['explain'], null, true, null, 1],
  ['omi', 'can you compare it to the others and let me understand the differences', ['explain', 'change_page'], null, true, null, 1],
  ['omi', "I think it's an open source project where you can actually customize the code. And I think you can connect it to agents and this kind of stuff, right", ['just_answer'], null, null, null, 1],
  ['omi', "Can you explain me little bit the Omi repository and can you like present me how architecturally it's made", ['explain'], T, true, null, 1],
  ['omi', 'can you explain me a little bit more in details, technically', ['explain', 'change_page'], T, true, null, 1],
  ['writing', "I don't see any difference than before", ['still_coming'], null, null, null, 1],
  ['writing', 'Okay, can you explain it to me', ['walk_through', 'go_on', 'still_coming'], null, null, null, 1],
  ['dev', "That's it", ['nothing', 'just_answer'], null, null, null, 1],
  ['dev', 'Yeah, comparison is clear. Thank you, Sophia. Can we switch to some', ['nothing'], null, null, null, 1],
  ['empty', 'Why does the moon change shape?', ['explain'], E, false],
  ['empty', 'How does TLS 1.3 set up a connection? I need the exact handshake.', ['explain'], T, null],
  ['empty', 'What does the new AI act in Europe mean for a small company?', ['explain'], null, true],
  ['empty', 'hi Sophia, can you hear me?', ['just_answer', 'nothing'], null, null],
  ['empty', 'How do I make a good risotto?', ['explain'], E, false],
  ['moon', 'And what does the first quarter look like?', ['move_control'], null, null, { $p: '2' }],
  ['moon', 'show me the new moon again', ['move_control'], null, null, { $p: '0' }],
  ['moon', 'wait, one second', ['pause'], null, null],
  ['moon', 'okay go on', ['go_on'], null, null],
  ['moon', 'can you go back to the heart?', ['go_back'], null, null, 1],
  ['moon', 'let me see the bread one once more', ['go_back'], null, null, 2],
  ['moon', 'So why is there no eclipse every month?', ['explain', 'change_page'], E, false],
  ['moon', 'the labels are too small, make them bigger', ['change_page'], null, null],
  ['moon', 'can you add the names of the phases in Italian?', ['change_page'], null, null],
  ['moon', 'is that the same everywhere on earth?', ['just_answer', 'explain'], null, null],
  ['moon', 'mhm', ['nothing', 'go_on'], null, null],
  ['moon', 'stop stop, that is not what I meant', ['pause', 'just_answer'], null, null],
  ['moon', 'start again from the beginning please, I was not listening', ['walk_through'], null, null],
  ['save', 'what if it is only twenty years?', ['move_control'], null, null, { $years: 20 }],
  ['save', 'and with seven percent?', ['move_control'], null, null, { $rate: 7 }],
  ['save', 'what does inflation do to it?', ['explain', 'change_page'], E, false],
  ['save', 'take the table out, I only want the chart', ['change_page'], null, null],
  ['save', 'which index funds in Italy have the lowest fees right now?', ['explain'], null, true],
  ['save', 'thank you, that was great', ['nothing', 'just_answer'], null, null],
  ['save', 'what does compound mean?', ['just_answer', 'explain'], null, null],
  ['save', 'hold on, my phone is ringing', ['pause'], null, null],
  ['writing', 'is it coming? the page is empty', ['still_coming'], null, null],
  ['writing', 'actually, show me the voice recorders again', ['go_back'], null, null, 1],
  ['omi', 'what protocol does the wearable use to send audio to the phone, and what is in each packet?', ['explain', 'just_answer'], T, true],
  ['omi', 'no Marco, I will be there in five minutes', ['nothing'], null, null],
]
// Written after the instructions were final, never used to change them.
const fresh = [
  ['empty', 'what are the best e-ink tablets for taking notes?', ['explain'], null, true],
  ['empty', 'I always wondered how a violin makes its sound', ['explain'], E, false],
  ['empty', 'explain to me how Raft elects a leader, with the timeouts', ['explain'], T, null],
  ['moon', 'and the last quarter, how is that one?', ['move_control'], null, null, { $p: '6' }],
  ['moon', 'one moment please, someone is at the door', ['pause'], null, null],
  ['moon', 'make the earth blue', ['change_page'], null, null],
  ['moon', 'yes please continue', ['go_on'], null, null],
  ['save', 'show me forty years', ['move_control'], null, null, { $years: 40 }],
  ['save', 'back to the moon please', ['go_back'], null, null, 1],
  ['save', 'how would that compare to paying off a mortgage early?', ['explain', 'change_page'], null, null],
  ['dev', 'how much does the Plaud cost at the moment?', ['just_answer', 'explain', 'change_page'], null, true],
  ['dev', 'tell me it all once more, slowly', ['walk_through'], null, null],
  ['writing', 'I still see nothing about the backend', ['still_coming'], null, null],
  ['omi', 'hmm, interesting, and then', ['nothing', 'go_on'], null, null],
  ['omi', 'how does the firmware buffer audio when bluetooth drops?', ['explain', 'just_answer'], T, true],
]
if (process.argv[3]) cases.splice(0, cases.length, ...fresh)
const runs = Number(process.argv[2] ?? 1), out = []
const jobs = cases.flatMap((x, i) => Array.from({ length: runs }, () => [x, i]))
async function one([[k, latest, want, depth, sources, target, real], i]) {
  const x = ctx[k]
  const d = await c.decide({ conversation: `${x.before ? `${x.before}\n` : ''}Person: ${latest}`, latest, ...x })
  const same = d.name === 'move_control' ? JSON.stringify(d.set) === JSON.stringify(target) : d.name === 'go_back' ? d.back === target : true
  out.push({ i, k, latest, real: !!real, want, got: d.name, right: want.includes(d.name) && same, best: want[0] === d.name, sure: d.sure, depth: depth && d.depth === depth, sources: sources == null ? null : d.sources === sources, d })
}
for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(one))
const n = (f, g = () => true) => `${out.filter((o) => g(o) && f(o)).length}/${out.filter(g).length}`
console.log('action right', n((o) => o.right), '| real', n((o) => o.right, (o) => o.real), '| first choice', n((o) => o.best), '| depth', n((o) => o.depth, (o) => o.depth !== null), '| sources', n((o) => o.sources, (o) => o.sources !== null))
for (const o of out) if (!o.right || o.depth === false || o.sources === false) console.log(o.right ? '  ' : 'X ', o.k, '|', o.latest.slice(0, 70), '| got', o.got, o.sure?.toFixed(2), 'want', o.want.join('/'), '|', o.d.depth, o.d.sources, JSON.stringify(o.d.set), o.d.back ?? '')
const ms = out.map((o) => o.d.ms).sort((a, b) => a - b); console.log('median ms', ms[ms.length >> 1], 'slowest', ms.at(-1), 'each $', (usd / out.length).toFixed(5), 'total $', usd.toFixed(4))
writeFileSync(`/tmp/v3/decide${process.argv[3] ?? ''}.json`, JSON.stringify(out, null, 1))
