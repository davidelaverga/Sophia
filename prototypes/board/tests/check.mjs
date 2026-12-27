// Every rule of the check has to find its planted fault, and a sound screen has to pass. No model.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, after } from 'node:test'
import { open, shut } from '../camera.mjs'
import { measuring, pressing } from '../check.mjs'
import { PLAIN, frame, icons, values } from '../kit.mjs'

const fonts = JSON.parse(readFileSync(new URL('../fonts/list.json', import.meta.url)))
const set = JSON.parse(readFileSync(new URL('../public/icons.json', import.meta.url)))
const at = (f) => `data:font/woff2;base64,${readFileSync(new URL(`../fonts/${f}`, import.meta.url)).toString('base64')}`
const v = values(PLAIN)
const ask = (body, more = {}) => open(frame({ look: PLAIN, body: icons(body, set), fonts, at }), { width: 1440, height: 900, fonts: 'data:' }, async (p) => ({ ...(await p.run(measuring({ width: 1440, height: 900, palette: Object.values(v.colours), families: [v.head, v.text, v.mono], ...more }))), pressed: await p.run(pressing), errors: p.errors }))
after(shut)

const SOUND = `<style>main{display:grid;grid-template-columns:240px 1fr;height:100%}nav{background:var(--shell);color:var(--on-shell);padding:var(--s4)}section{padding:var(--s6);display:grid;gap:var(--s4);align-content:start}.list{height:300px}</style>
<main><nav data-part="Menu"><button class="row" aria-current="true"><i data-icon="inbox"></i>Today</button><button class="row"><i data-icon="calendar"></i>Week</button></nav>
<section data-part="Work"><h1>Today</h1><p class="soft">Four things wait for you before the ferry leaves at noon.</p><div class="panel scroll list" data-part="List">${Array.from({ length: 14 }, (_, i) => `<label class="row"><input type="checkbox">Call supplier ${i + 1}<span class="chip warn">Late</span></label>`).join('')}</div>
<p data-fact="1">14 people work here</p><button class="btn">Add a task</button></section></main>
<script>for(const b of document.querySelectorAll('nav button'))b.onclick=()=>{for(const x of document.querySelectorAll('nav button'))x.removeAttribute('aria-current');b.setAttribute('aria-current','true');document.querySelector('h1').textContent=b.textContent}</script>`
const facts = [{ text: '14 people work in the harbour office', quote: 'our fourteen (14) people' }]

test('a sound screen passes', async () => {
  const r = await ask(SOUND, { facts, names: ['Harbour & Co'] })
  assert.deepEqual(r.faults, [])
  assert.deepEqual(r.signs, [])
  assert.deepEqual(r.parts.map((p) => p.name), ['Menu', 'Work', 'List'])
  assert.deepEqual(r.facts, [1])
  assert.ok(r.pressed.works >= 16, `${r.pressed.works} of ${r.pressed.of} controls answer`)
})
const planted = {
  cut: '<div style="width:120px;height:20px;overflow:hidden;white-space:nowrap">These words are much longer than their box</div>',
  shortened: '<button class="btn" style="width:90px"><span class="line1">Send the invoice to everyone</span></button>',
  covered: '<div style="position:relative"><p>Read me if you can</p><div style="position:absolute;inset:0;background:var(--accent)"></div></div>',
  'covered#text over text': '<div style="position:relative;height:30px"><p style="position:absolute;top:0">First line of words</p><p style="position:absolute;top:2px">Second line of words</p></div>',
  pale: '<p style="color:#c9c9d2">Hardly there</p>',
  'pale#on a coloured box beside it': '<div style="position:relative;height:40px"><div style="position:absolute;inset:0;background:#ffd84d"></div><p style="position:absolute;color:#fff">White on yellow</p></div>',
  'pale#faded': '<div style="opacity:.35"><p>Faded words</p></div>',
  outside: '<p style="position:absolute;top:905px">Below the fold</p>',
  'empty part': '<div data-part="Nothing" style="height:0"></div>',
  'no name': '<button class="tool"><i data-icon="bell"></i></button>',
  icon: '<p>Hello <i data-icon="not-an-icon"></i></p>',
  'borrowed name': '<p>Welcome to Harbour &amp; Co</p>',
  'changed fact': '<p data-fact="1">17 people work here</p>',
}
for (const [name, html] of Object.entries(planted)) test(`finds: ${name}`, async () => {
  const r = await ask(html, { facts, names: ['Harbour & Co'] })
  assert.ok(r.faults.some((f) => f.kind === name.split('#')[0]), JSON.stringify(r.faults))
})
const signs = {
  'coloured stripe on one side': '<div style="border-left:4px solid var(--accent);border-radius:8px;padding:20px;width:300px">A note</div>',
  'gradient text': '<h1 style="background:linear-gradient(90deg,#f00,#00f);-webkit-background-clip:text;color:transparent">Big words</h1>',
  glass: '<div style="backdrop-filter:blur(8px);width:200px;height:50px">See through</div>',
  emoji: '<p>🚀 Launch</p>',
  'small capitals above a heading': '<p style="text-transform:uppercase;font-size:11px">Overview</p><h2>Your week</h2>',
  'card inside a card': '<div class="panel" style="padding:20px"><div class="panel" style="padding:40px;width:400px;height:120px">In</div></div>',
  'row of big numbers': `<div style="display:flex">${[12, 48, 7].map((n) => `<div style="width:200px;height:90px"><b style="font-size:32px;display:block">${n}</b><span>open tasks</span></div>`).join('')}</div>`,
  'row of equal cards': `<div style="display:flex;gap:9px">${[1, 2, 3].map((n) => `<div class="panel" style="width:240px;height:140px"><i data-icon="star"></i><h3>Fast ${n}</h3><p>Words</p></div>`).join('')}</div>`,
  'another colour': '<p style="color:#0a7a3a;background:#ffd1ea">Pink</p>',
  'another typeface': '<p style="font-family:Courier">Typed</p>',
  'tiny text': '<p style="font-size:9px">Small print</p>',
}
for (const [name, html] of Object.entries(signs)) test(`notices: ${name}`, async () => {
  const r = await ask(html)
  assert.ok(r.signs.some((s) => s.kind === name), JSON.stringify(r.signs))
})
test('notices a script that stops', async () => {
  const r = await ask('<p>Hello</p><script>missing.thing()</script>')
  assert.equal(r.errors.length, 1)
})
test('a cell on a coloured row is read against the row', async () => {
  const r = await ask('<table><thead style="background:#16324a;color:#fff"><tr><th style="color:#fff">Vessel</th></tr></thead></table>')
  assert.deepEqual(r.faults, [])
})
test('the same number may be written in another way', async () => {
  const given = [{ text: 'Replace the bolts by 8 January.', quote: '' }, { text: 'The round starts at 7:45.', quote: '' }, { text: 'Varnish the deck, five coats.', quote: '' }, { text: 'The price is €38,400.', quote: '' }]
  const r = await ask('<p data-fact="1">08 Jan</p><p data-fact="2">07:45</p><p data-fact="3">5 coats</p><p data-fact="4">38.400 €</p><p data-fact="1 2">by 8 January, 7:45</p>', { facts: given })
  assert.deepEqual(r.faults, [])
  assert.deepEqual(r.facts, [1, 2, 3, 4])
})
