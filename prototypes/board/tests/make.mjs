// From the written code to the finished screen, with a stand-in for the models and a real browser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { shut } from '../camera.mjs'
import { PLAIN } from '../kit.mjs'
import { maker } from '../make.mjs'

const fonts = JSON.parse(readFileSync(new URL('../fonts/list.json', import.meta.url)))
const set = JSON.parse(readFileSync(new URL('../public/icons.json', import.meta.url)))
let files
before(() => { files = createServer((q, r) => r.writeHead(200, { 'access-control-allow-origin': '*' }).end(readFileSync(new URL(`..${q.url}`, import.meta.url)))).listen(4763, '127.0.0.1') })
after(async () => { files.close(); await shut() })

const code = '<style>.p{color:#d8d8de}.x{padding:40px}</style><main class="x" data-part="Work"><h1>Today</h1><p class="p">Four boats wait.</p><button class="btn">Start</button></main><script>document.querySelector("button").onclick=(e)=>{e.target.textContent="Started"}</script>'
const job = { look: PLAIN, device: 'computer', direction: { name: 'One' }, facts: [], names: [] }
/** Runs one job. `edits` is what the one who looks would change. */
async function run(edits, more = {}) {
  const said = []
  const ask = {
    write: async (j, word) => { for (let i = 0; i < code.length; i += 60) word(code.slice(i, i + 60)) },
    plain: async (j, word) => word('Here it is:\n```html\n<!doctype html><html><head><title>x</title></head><body><button onclick="this.textContent=1">Go</button></body></html>\n```'),
    see: async ({ found, shot }) => { said.push({ asked: found.map((f) => f.kind), shot: shot.length > 1000 }); return { seen: 'A list.', ok: !edits.length, problem: edits.length ? 'The line is pale.' : null, edits } },
  }
  const r = await maker({ ask, fonts, set, address: 'http://localhost:4763' }).screen({ ...job, ...more }, (o) => said.push(o), new AbortController().signal)
  return { ...r, said }
}
test('a fault is found, repaired and gone', async () => {
  const r = await run([{ old: 'color:#d8d8de', new: 'color:var(--ink)' }])
  assert.equal(r.before, 1)
  assert.deepEqual(r.said.find((s) => s.asked).asked, ['pale'])
  assert.ok(r.said.find((s) => s.asked).shot, 'the one who looks gets a picture')
  assert.deepEqual(r.found.faults, [])
  assert.equal(r.seen.repaired, 1)
  assert.deepEqual(r.found.pressed, { works: 1, of: 1 })
  assert.ok(r.said.some((s) => s.stage === 'looking' && s.body), 'it can be seen before it is repaired')
})
test('a repair that makes it worse is not kept', async () => {
  const r = await run([{ old: '<h1>Today</h1>', new: '<h1 style="color:#eeeeee">Today</h1><p style="color:#eeeeee">More</p>' }])
  assert.equal(r.seen.repaired, 0)
  assert.equal(r.found.faults.length, 1)
  assert.ok(!r.body.includes('eeeeee'))
})
test('a page written without our instructions is measured and left as it is', async () => {
  const r = await run([], { plain: true })
  assert.match(r.html, /^<!doctype html>/)
  assert.match(r.html, /default-src 'none'/)
  assert.deepEqual(r.found.pressed, { works: 1, of: 1 })
  assert.ok(!r.said.some((s) => s.asked), 'nobody looks at it')
})

// The person's own instructions: every finished screen says which ones it keeps, and a finished screen can be changed by words.
const asks = [{ text: 'Say how many boats wait', from: 0 }, { text: 'No search field', from: 0 }]
const words = (edits, judge = async () => ({ asks: [{ n: 1, kept: 'yes', where: 'The line below the title.' }, { n: 2, kept: 'no', where: 'It has one.' }] })) => maker({ ask: { judge, change: async () => ({ did: 'The title is longer.', edits, ms: 1 }) }, fonts, set, address: 'http://localhost:4763' })
test('every instruction gets its answer, also on a page without our rules', async () => {
  const judge = async ({ asks: given, shot }) => { assert.ok(shot.length > 1000); return { asks: [{ n: 2, kept: 'yes', where: 'There is none.' }, { n: given.length + 5, kept: 'yes', where: 'Made up.' }] } }
  const ask = { judge, plain: async (j, word) => word('<!doctype html><html><head><title>x</title></head><body><p>Four boats wait.</p></body></html>') }
  const r = await maker({ ask, fonts, set, address: 'http://localhost:4763' }).screen({ ...job, plain: true, asks }, () => {}, new AbortController().signal)
  assert.deepEqual(r.kept, [{ text: asks[0].text, kept: null, where: '' }, { text: asks[1].text, kept: 'yes', where: 'There is none.' }])
})
test('a check of the instructions that fails does not spoil the screen', async () => {
  const r = await words([{ old: '<h1>Today</h1>', new: '<h1>Today at the harbour</h1>' }], async () => { throw new Error('no answer') }).change({ ...job, asks, code, words: 'A longer title' })
  assert.equal(r.kept, null)
  assert.match(r.body, /Today at the harbour/)
})
test('a change keeps the rest of the screen and the look, and is measured again', async () => {
  const r = await words([{ old: '<h1>Today</h1>', new: '<h1 style="--accent:#ff0000;margin:0">Today at the harbour</h1>' }]).change({ ...job, asks, code, words: 'A longer title' })
  assert.match(r.code, /Today at the harbour/)
  assert.ok(!r.code.includes('--accent:#ff0000'), 'the look stays the same for all screens')
  assert.ok(r.code.includes('Four boats wait.'))
  assert.equal(r.found.faults[0].kind, 'pale')
  assert.deepEqual(r.kept.map((k) => [k.text, k.kept]), [['A longer title', 'yes']], 'what they said last is what is checked')
})
test('a change that does not fit says so and leaves the screen alone', async () => {
  const r = await words([{ old: '<h1>Tomorrow</h1>', new: '<h1>x</h1>' }]).change({ ...job, asks, code, words: 'Another title' })
  assert.equal(r.body, null)
  assert.match(r.did, /another way/)
})

// Several pages in one screen: each is opened, photographed and measured, and the links between them work.
const two = '<style>.box{padding:40px}</style><section data-page="Home"><div class="box" data-part="Goals"><h1>Good morning</h1><p id="l"></p><button class="btn" onclick="d.showModal()">Add</button><button class="btn quiet" data-go="Sign in">Sign out</button></div></section><section data-page="Sign in"><div class="box" data-part="Door"><h1>Come in</h1><p style="color:#d8d8de">Pale words</p><button class="btn" data-go="Home">Continue</button></div></section><dialog id="d"><h2>A new goal</h2><form method="dialog"><button class="btn">Close</button></form></dialog><script>l.innerHTML=["sun","layers"].map((x)=>`<i data-icon="${x}"></i>`).join("")</script>'
const inspect = (code, more) => maker({ ask: {}, fonts, set, address: 'http://localhost:4763' }).inspect(maker({ ask: {}, fonts, set, address: 'http://localhost:4763' }).whole(code, PLAIN, 'x'), { ...job, ...more })
test('every page is opened and measured, and all of its buttons work', async () => {
  const r = await inspect(two, { pages: ['Home', 'Sign-in'], press: true })
  assert.deepEqual(r.shots.map((s) => s.page), ['Home', 'Sign-in'])
  assert.notEqual(r.shots[0].shot, r.shots[1].shot)
  assert.deepEqual(r.faults.map((f) => [f.kind, f.page]), [['pale', 'Sign-in']])
  assert.deepEqual(r.parts.filter((p) => p.w > 0).map((p) => p.name).sort(), ['Door', 'Goals'])
  assert.equal(r.pressed.works, r.pressed.of)
})
test('a page that is missing is a fault', async () => {
  const r = await inspect('<section data-page="Home"><h1>Hi</h1></section>', { pages: ['Home', 'Sign in'] })
  assert.ok(r.faults.some((f) => f.kind === 'missing page' && /Sign in/.test(f.what)))
})
test('icons from a script are drawn, a dialog stands in the middle and a bare button rule does not undress the ready buttons', async () => {
  const { open } = await import('../camera.mjs')
  const m = maker({ ask: {}, fonts, set, address: 'http://localhost:4763' })
  const r = await open(m.whole(`<style>button{background:none}</style>${two}`, PLAIN, 'x'), { width: 1440, height: 900, fonts: 'http://localhost:4763/fonts/' }, async (p) => p.run('(()=>{const n=document.querySelectorAll("#l svg.i path, #l svg.i circle").length;const b=getComputedStyle(document.querySelector(".btn")).backgroundColor;d.showModal();const q=d.getBoundingClientRect();return{n,b,x:Math.round(q.x+q.width/2),y:Math.round(q.y+q.height/2)}})()'))
  assert.ok(r.n > 2)
  assert.notEqual(r.b, 'rgba(0, 0, 0, 0)')
  assert.deepEqual([Math.abs(r.x - 720) < 3, Math.abs(r.y - 450) < 3], [true, true])
})
test('the check of a change sees every page, and how it looked before', async () => {
  let got = null
  const ask = { judge: async (o) => { got = o; return { asks: [] } }, change: async () => ({ did: 'x', edits: [{ old: 'Good morning', new: 'Good evening' }], ms: 1 }) }
  await maker({ ask, fonts, set, address: 'http://localhost:4763' }).change({ ...job, pages: ['Home', 'Sign in'], redo: [{ n: 3 }], seen: [{ n: 1, url: 'a' }, { n: 2, url: 'b' }, { n: 3, url: 'c' }], asks: [{ text: 'The style of both pictures', from: [1, 2] }], code: two, words: 'evening' })
  assert.equal(got.shots.length, 2)
  assert.ok(got.was.length > 1000 && got.was !== got.shot)
  assert.deepEqual(got.asks.map((a) => a.text), ['evening'])
})

// Building from a painting: its interface is taken out first, and the empty place stands behind the page it belongs to.
test('a painting is cleared once for every page, and each place stands behind its own page', async () => {
  const seen = []
  const cleared = []
  const ask = {
    paint: async (o) => { cleared.push([o.like, o.clean]); return { picture: `${o.like}EMPTY` } },
    write: async (j, word) => { seen.push(j.paintings.map((p) => p.place)); word(two.replace('<section data-page="Sign in">', '<section data-page="Sign in" style="display:none">')) },
    see: async (o) => { seen.push(o.paintings.length); return { seen: 'x', ok: true, problem: null, edits: [] } },
  }
  const said = []
  const m = maker({ ask, fonts, set, address: 'http://localhost:4763' })
  await m.screen({ ...job, pages: ['Home', 'Sign in'], paintings: [{ page: 'Home', painting: 'AAAA' }, { page: 'Sign in', painting: 'BBBB' }] }, (o) => said.push(o), new AbortController().signal)
  assert.deepEqual(cleared, [['AAAA', true], ['BBBB', true]])
  assert.deepEqual(seen, [['AAAAEMPTY', 'BBBBEMPTY'], 2])
  assert.deepEqual(said.filter((s) => s.stage || s.places).slice(0, 2), [{ stage: 'clearing' }, { places: { Home: 'AAAAEMPTY', 'Sign in': 'BBBBEMPTY' } }])
  const html = m.whole(two, PLAIN, 'x', { Home: 'AAAA', 'Sign in': 'BBBB' })
  assert.match(html, /\[data-page="Home"\]\{background:url\(data:image\/jpeg;base64,AAAA\)/)
  assert.match(m.whole(code, PLAIN, 'x', { Planner: 'AAAA' }), /body\{background:url\(data:image\/jpeg;base64,AAAA\)/)
})
test('a page that its writer has hidden with a style is shown when it is opened, and a draft shows only the page of its frame', async () => {
  const hidden = two.replace('<section data-page="Sign in">', '<section data-page="Sign in" style="display:none">')
  const r = await inspect(hidden, { pages: ['Home', 'Sign in'] })
  assert.ok(r.parts.some((p) => p.name === 'Door' && p.w > 0))
  const { open } = await import('../camera.mjs')
  const { frame } = await import('../kit.mjs')
  const html = frame({ look: PLAIN, body: '', fonts, at: (f) => `http://localhost:4763/fonts/${f}`, from: 'http://localhost:4763', page: 'Sign in' })
  const show = (draft) => `(async()=>{postMessage({draft:${JSON.stringify(draft)}},'*');await new Promise((r)=>setTimeout(r,120));return [...document.querySelectorAll('[data-page]')].filter((p)=>p.offsetParent||p.getClientRects().length).map((p)=>p.dataset.page+':'+p.innerText.trim().slice(0,7))})()`
  const drafts = await open(html, { width: 1440, height: 900, fonts: 'http://localhost:4763/fonts/' }, async (p) => [await p.run(show('<section data-page="Home">Early</section>')), await p.run(show('<section data-page="Home">Early</section><section data-page="Sign in" style="display:none">Come in</section>'))])
  assert.deepEqual(drafts, [['Sign in:'], ['Sign in:Come in']])
})
