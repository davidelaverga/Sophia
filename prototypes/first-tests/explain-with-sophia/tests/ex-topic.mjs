// One topic with the real models: the overview, then one part for each further line of words.
import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const [id, ...words] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
p.on('pageerror', (e) => console.log(id, 'ERR', String(e).slice(0, 300)))
// REPLAY=n: the first n pages come from an earlier run, so only the new ones cost anything.
const replay = Number(process.env.REPLAY ?? 0)
let wrote = 0
// The page as it stood after its repairs.
const finished = (o) => [o.page.code, ...o.steps.map((x) => `// SAY ${JSON.stringify(x)}`), o.notes.filter((x) => /^The whole page is written/.test(x.what)).at(-1).text.split('\n').findLast((l) => /NEXT/.test(l)), ''].join('\n')
await p.route('**/api/write', async (r) => {
  const n = wrote++
  if (n >= replay) return r.continue()
  const o = JSON.parse(readFileSync(`/tmp/oa/t-${id}-${n}.json`))
  await r.fulfill({ body: [{ notes: o.page.notes, sources: o.page.sources }, { word: finished(o) }, { done: true }].map((x) => JSON.stringify(x)).join('\n') + '\n', contentType: 'application/x-ndjson' })
})
await p.route('**/api/look', (r) => (wrote <= replay ? r.fulfill({ json: { ok: true, seen: '', problem: null, fix: null, ms: 1 } }) : r.continue()))
await p.goto('http://localhost:4752/')
for (const [n, w] of words.entries()) {
  await p.fill('#words', w); await p.press('#words', 'Enter')
  await p.waitForFunction((n) => explained.notes.some((x) => /failed|did not work/i.test(x.what)) || (explained.notes.filter((x) => /^The whole page is written/.test(x.what)).length > n && explained.looks.every(([, l]) => l.state !== 'looking')), n, { timeout: 170000 }).catch(() => console.log(id, 'waited too long'))
  if (n < replay) continue
  const o = await p.evaluate(() => ({ notes: explained.notes, shots: explained.shots, page: { ...explained.page }, topic: explained.page.topic, steps: explained.steps }))
  writeFileSync(`/tmp/oa/t-${id}-${n}.json`, JSON.stringify(o, null, 1))
}
const o = await p.evaluate(() => ({ notes: explained.notes, topic: explained.page.topic }))
await p.addStyleTag({ content: '#stage{height:auto!important;overflow:visible!important} body{height:auto} .entry:last-child{min-height:0}' })
await p.waitForTimeout(500)
for (const [n, e] of (await p.locator('.entry').all()).entries()) await e.screenshot({ path: `/tmp/oa/t-${id}-${n}.png` })
await p.locator('#list').screenshot({ path: `/tmp/oa/t-${id}-list.png` })
console.log('=====', id, JSON.stringify(o.topic)); for (const x of o.notes) if (!/^Line/.test(x.what)) console.log((x.t / 1000).toFixed(1), x.what.slice(0, 220), x.ms ? `(${(x.ms / 1000).toFixed(1)} s)` : '')
await b.close()
