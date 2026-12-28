// Overview, offer, yes, another part, no: the way through a topic, with stand-ins for the models.
import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const p = await b.newPage({ viewport: { width: 1280, height: 860 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
const page = (t, next) => `root = Col([intro, a])\nintro = Col([Title("${t}"), Text("Words about ${t}.")])\n// SAY {"part":"intro","say":"Line."}\na = Text("More.")\n// SAY {"part":"a","say":"End."}\n// NEXT ${JSON.stringify(next)}\n`
const plan = ['One', 'Two', 'Three'].map((title) => ({ title, about: `What is ${title}?` }))
const asked = []
await p.route('**/api/**', async (r) => {
  const u = new URL(r.request().url()).pathname, q = r.request().postDataJSON()
  if (u === '/api/decide') { asked.push([q.latest, q.offered, q.left.map((x) => x.title).join()]); const l = q.latest; return r.fulfill({ json: { name: /^yes|two/.test(l) ? 'go_deeper' : /^no/.test(l) ? 'no_more' : /BLE/.test(l) ? 'just_answer' : /back/.test(l) ? 'go_back' : 'explain', back: 1, part: /two/.test(l) ? q.left.findIndex((x) => x.title === 'Two') : /else/.test(l) ? null : 0, set: {}, depth: 'everyday', sources: false, ms: 5 } }) }
  if (u === '/api/write') { console.log('write', JSON.stringify({ q: q.question, part: q.topic?.part.title, after: q.topic?.after?.title, told: q.topic?.told.length, done: q.topic?.plan.filter((x) => x.done).map((x) => x.title) })); const t = q.topic ? `Part ${q.topic.part.title}` : q.question
    return r.fulfill({ body: page(t, q.topic ? { say: q.topic.after ? `Next ${q.topic.after.title}?` : 'That was all.' } : { plan, say: 'Shall we go into One?' }).split('\n').map((l) => JSON.stringify({ word: l + '\n' })).join('\n') + '\n' + JSON.stringify({ done: true }) + '\n', contentType: 'application/x-ndjson' }) }
  return r.fulfill({ json: { ok: true, seen: '', problem: null, fix: null, ms: 1 } })
})
await p.goto('http://localhost:4752/')
const ask = async (t) => { await p.fill('#words', t); await p.press('#words', 'Enter') }
const offers = (n) => p.waitForFunction((n) => explained.notes.filter((x) => /^Sophia offers/.test(x.what)).length === n, n, { timeout: 15000 })
await ask('Topic A'); await offers(1); await ask('what does BLE mean'); await p.waitForTimeout(300); await ask('yes'); await offers(2)
await ask('no thanks'); await p.waitForTimeout(400); await ask('Topic B'); await offers(3); await ask('back to A'); await p.waitForTimeout(700); await ask('yes, go into two'); await offers(4)
await p.screenshot({ path: '/tmp/v3/deep.png' })
await p.click('.deeper >> nth=0'); await offers(5); await p.waitForTimeout(300)
console.log(JSON.stringify(asked)); console.log(await p.evaluate(() => [explained.kept.map((e) => e.title), [...document.querySelectorAll('#list li')].map((l) => l.className + ':' + l.textContent), document.querySelectorAll('.offer').length]))
console.log((await p.evaluate(() => explained.notes.filter((n) => /offers|Something|fail/.test(n.what)).map((n) => n.what))).join('\n'))
await b.close()
