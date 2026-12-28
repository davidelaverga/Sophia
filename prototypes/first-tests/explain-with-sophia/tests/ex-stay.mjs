import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
const A = `root = Col([intro, a])\nintro = Col([Title("How one works"), Text("Short.")])\n// SAY {"part":"intro","say":"One."}\na = Card([Text("First part of one")])\n// SAY {"part":"a","say":"Two."}\n`
const C = `// SAY {"part":"extra","say":"Changed."}\nroot = Col([intro, a, extra])\nextra = Text("Added by the change")\n`
const B = A.replace('How one works', 'How two works').replace('First part of one', 'Part of two')
await p.route('**/api/**', async (r) => {
  const u = new URL(r.request().url()).pathname, q = r.request().postDataJSON()
  if (u === '/api/decide') { const l = q.conversation.split('\n').at(-1); return r.fulfill({ json: { name: /add/.test(l) ? 'change_page' : /back/.test(l) ? 'go_back' : /nope/.test(l) ? 'nothing' : 'explain', back: q.earlier[0]?.number, set: {}, depth: 'everyday', sources: false, ms: 5 } }) }
  if (u === '/api/write') { await new Promise((f) => setTimeout(f, 1500)); console.log('write', q.question, 'on', (q.page ?? '').length, 'signs'); const t = q.page ? C : /two/.test(q.question) ? B : A
    return r.fulfill({ body: [{ reading: 'example.org', sources: [{ url: 'https://example.org/docs', title: 'example.org / docs' }] }, ...t.split('\n').map((l) => ({ word: l + '\n' })), { done: true }].map((x) => JSON.stringify(x)).join('\n') + '\n', contentType: 'application/x-ndjson' }).catch(() => {}) }
  return r.fulfill({ json: { ok: true, seen: '', problem: null, fix: null, ms: 1 } })
})
await p.goto('http://localhost:4752/')
const ask = async (t) => { await p.fill('#words', t); await p.press('#words', 'Enter') }
await ask('What is one?'); await p.waitForTimeout(500); await ask('add something'); await p.waitForTimeout(4000)
console.log('one has the change:', await p.evaluate(() => /extra = /.test(explained.kept[0].code) && /First part/.test(explained.kept[0].code)))
await ask('What is two?'); await p.waitForTimeout(3500)
console.log('kept:', await p.evaluate(() => explained.kept.map((e) => [e.id, e.title, e.writing])))
await p.screenshot({ path: 'x-stay.png' }); await ask('go back'); await p.waitForTimeout(1500); await p.screenshot({ path: 'x-stay2.png' })
console.log((await p.evaluate(() => explained.notes.map((n) => `${(n.t / 1000).toFixed(1)} ${n.what}`))).join('\n'))
await b.close()
