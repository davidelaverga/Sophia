import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const list = JSON.parse(readFileSync(process.argv[2]))
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
await Promise.all(list.map(async ([id, ...qs]) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
  p.on('pageerror', (e) => console.log(id, 'ERR', String(e).slice(0, 300)))
  p.on('console', (m) => m.type() === 'error' && console.log(id, 'CON', m.text().slice(0, 200)))
  await p.goto('http://localhost:4752/')
  for (const [n, q] of qs.entries()) {
    await p.fill('#words', q); await p.press('#words', 'Enter')
    await p.waitForTimeout(1500); await p.waitForFunction((n) => explained.notes.some((x) => /failed|did not work/i.test(x.what)) || ((explained.notes.filter((x) => /^(The change is written|The whole page is written|Decided: (move|just|go|pause))/.test(x.what)).length > n) && explained.looks.every(([, l]) => l.state !== 'looking')), n, { timeout: 150000 }).catch(() => console.log(id, 'waited too long'))
  }
  const o = await p.evaluate(() => ({ notes: explained.notes, code: explained.page.code, shots: explained.shots, vars: explained.page.vars }))
  await p.addStyleTag({ content: '#stage{height:auto!important;overflow:visible!important} body{height:auto}' })
  await p.waitForTimeout(400); await p.locator('#view').screenshot({ path: `/tmp/oa/x-${id}.png` })
  writeFileSync(`/tmp/oa/x-${id}.json`, JSON.stringify(o, null, 1))
  o.shots.forEach((s, i) => writeFileSync(`/tmp/oa/x-${id}-look${i}.jpg`, Buffer.from(s.split(',')[1], 'base64')))
  console.log('=====', id); for (const x of o.notes) console.log((x.t / 1000).toFixed(1), x.what.slice(0, 230), x.ms ? `(${(x.ms / 1000).toFixed(1)} s)` : '', x.set && Object.keys(x.set).length ? JSON.stringify(x.set) : '', x.fix ? `FIX ${x.fix.slice(0, 200)}` : '')
}))
await b.close()
