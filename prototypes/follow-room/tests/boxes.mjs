// Can every thing in a drawing that has a prepared line really be pressed?
// PAGE=mail node tests/boxes.mjs plays a recorded page; LIVE="a question" writes a new one with the real models and costs money.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
const { chromium } = createRequire(new URL('../../../apps/studio/package.json', import.meta.url))('@playwright/test')
const open = { executablePath: process.env.CHROME, channel: process.env.CHROME ? undefined : 'chrome' }
const { PAGE, LIVE } = process.env
if (!PAGE && !LIVE) { console.error('Set PAGE=mail or PAGE=heart, or LIVE="a question", which costs money.'); process.exit(1) }
const b = await chromium.launch(open)
const p = await b.newPage({ viewport: { width: 1280, height: 860 } }); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
if (PAGE) {
  const CODE = readFileSync(new URL(`./pages/${PAGE}.txt`, import.meta.url), 'utf8')
  await p.route('**/api/write', (r) => r.fulfill({ body: CODE.split('\n').map((l) => JSON.stringify({ word: l + '\n' })).join('\n') + '\n{"done":true}\n', contentType: 'application/x-ndjson' }))
  await p.route('**/api/look', (r) => r.fulfill({ json: { ok: true, seen: '', problem: null, fix: null, ms: 1 } }))
  await p.route('**/api/decide', (r) => r.fulfill({ json: { name: 'explain', depth: 'everyday', sources: false, set: {}, ms: 1 } }))
}
await p.goto('http://localhost:4754/'); await p.fill('#words', LIVE ?? 'go'); await p.press('#words', 'Enter')
await p.waitForFunction(() => explained.notes.some((x) => /whole page is written|failed/.test(x.what)), null, { timeout: 110000 })
await p.waitForTimeout(LIVE ? 9000 : 2500)
const boxes = await p.evaluate(() => explained.page.boxes)
if (!boxes?.length) { console.log('MISS nothing on the page can be pressed'); process.exitCode = 1 }
for (const x of boxes) {
  // Two drawings can hold the same words, so every place with them is tried until the one in the right part was pressed.
  let got = null
  for (let i = 0; !(got?.prepared && got.part === x.part); i++) {
    const at = await p.evaluate(([x, i]) => { const same = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); const all = [...document.querySelectorAll('.shown svg text')].filter((t) => t.getBoundingClientRect().width && same(x.box).includes(same(t.textContent)) && same(t.textContent)); const t = [...all.filter((t) => same(t.textContent) === same(x.box)).reverse(), ...all][i]; if (!t) return null; t.scrollIntoView({ block: 'center' }); const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, [x, i])
    if (!at) break
    const n = await p.evaluate(() => explained.notes.length); await p.mouse.click(...at); await p.waitForTimeout(450)
    got = await p.evaluate((n) => explained.notes.slice(n).find((y) => /^Pressed/.test(y.what)), n) ?? { what: 'nothing was pressed' }
  }
  const good = got?.prepared && got.part === x.part
  if (!good) process.exitCode = 1
  console.log(good ? 'ok ' : 'MISS', PAGE ?? 'live', x.part, x.box, good ? '' : got?.what ?? 'not in the drawing')
}
if (LIVE) { console.log((await p.evaluate(() => explained.notes.filter((x) => !/^(Pressed|Answer)/.test(x.what)).map((x) => `${(x.t / 1000).toFixed(1)} ${x.what.slice(0, 170)}`))).join('\n')) }
await b.close()
