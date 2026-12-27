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
