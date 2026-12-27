// The same drafts Astra wrote before, now looked at and repaired by Sol. Writing is replayed, looking is real.
import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
await Promise.all(process.argv.slice(2).map(async (id) => {
  const old = JSON.parse(readFileSync(`/tmp/oa/x-${id}.json`))
  const text = old.notes.find((n) => /The whole page is written/.test(n.what)).text
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
  const looks = []
  await p.route('**/api/write', (r) => r.fulfill({ body: JSON.stringify({ word: text }) + '\n' + JSON.stringify({ done: true }) + '\n', contentType: 'application/x-ndjson' }))
  await p.route('**/api/picture', (r) => r.fulfill({ json: { none: true } }))
  await p.route('**/api/decide', (r) => r.fulfill({ json: { name: 'explain', depth: 'technical', sources: false, set: {}, ms: 1 } }))
  await p.route('**/api/look', async (r) => { const q = r.request().postDataJSON(); const a = await r.fetch({ timeout: 90000 }); const j = await a.json(); looks.push({ part: q.part, picture: q.picture, statements: q.statements, ...j }); await r.fulfill({ json: j }) })
  await p.goto('http://localhost:4752/'); await p.fill('#words', { moon: 'Why does the moon change shape?', saving: 'What does saving 200 a month become?', heart: 'How does the heart pump blood?' }[id] ?? 'Explain the architecture of the Omi repository in technical detail, with a diagram.'); await p.press('#words', 'Enter')
  await p.waitForTimeout(1500); await p.waitForFunction(() => explained.looks.length && explained.looks.every(([, l]) => l.state !== 'looking'), null, { timeout: 150000 }).catch(() => console.log(id, 'too long'))
  writeFileSync(`/tmp/v3/replay-${id}.json`, JSON.stringify({ looks, notes: await p.evaluate(() => explained.notes) }))
  looks.forEach((l, i) => writeFileSync(`/tmp/v3/replay-${id}-${i}-${l.part}.jpg`, Buffer.from(l.picture.split(',')[1], 'base64')))
  for (const l of looks) console.log(id, l.part, l.ok ? 'right' : `FAULT ${l.problem}`, `| ${l.edits} edits, ${l.missed} missed, ${(l.ms / 1000).toFixed(1)} s`)
}))
await b.close()
