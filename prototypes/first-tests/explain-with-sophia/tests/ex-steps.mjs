// Plays every step of the interactive figures of finished answers, as a person would, without any model.
import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
await Promise.all(process.argv.slice(2).map(async (id) => {
  const { code } = JSON.parse(readFileSync(`/tmp/oa/x-${id}.json`))
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 } })
  p.on('pageerror', (e) => console.log(id, 'ERR', String(e).slice(0, 200)))
  await p.route('**/api/write', (r) => r.fulfill({ body: JSON.stringify({ word: code + '\n' }) + '\n{"done":true}\n', contentType: 'application/x-ndjson' }))
  await p.route('**/api/decide', (r) => r.fulfill({ json: { name: 'explain', depth: 'technical', sources: false, set: {}, ms: 1 } }))
  await p.route('**/api/look', (r) => r.fulfill({ json: { ok: true, seen: '', problem: null, fix: null, ms: 1 } }))
  await p.goto('http://localhost:4752/'); await p.fill('#words', 'x'); await p.press('#words', 'Enter'); await p.waitForTimeout(2500)
  await p.addStyleTag({ content: '#stage{height:auto!important;overflow:visible!important}' })
  const seen = []
  const shoot = async (n) => { await p.waitForTimeout(350); const svg = p.locator('.shown svg[viewBox]:not([class*=lucide])').filter({ has: p.locator('text') }).last(); const s = await svg.screenshot({ path: `/tmp/v3/step-${id}-${n}.png` }); seen.push(createHash('md5').update(s).digest('hex').slice(0, 6)) }
  const radios = p.locator('.shown [role=radio], .shown [role=tab]'); const n = await radios.count()
  for (let i = 0; i < n; i++) { await radios.nth(i).click(); await shoot(i) }
  const sl = p.locator('.shown input[type=range], .shown [role=slider]').first()
  if (!n && await sl.count()) { await sl.focus(); await shoot('a'); for (const k of ['Home', 'End']) { await p.keyboard.press(k); await shoot(k) } }
  console.log(id, 'steps', seen.length, 'different drawings', new Set(seen).size)
}))
await b.close()
