// Stand-in calls: a fake voice that speaks word by word and recorded pages, so no model is asked. One scenario at a time:
// node tests/standin.mjs lead | follow | press | same | free | through | ask | reread | done | research
// The server has to run on port 4754.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
const { chromium } = createRequire(new URL('../../../apps/studio/package.json', import.meta.url))('@playwright/test')
const open = { executablePath: process.env.CHROME, channel: process.env.CHROME ? undefined : 'chrome' }
const which = process.argv[2]
const CODE = readFileSync(new URL(`./pages/${process.env.PAGE ?? 'mail'}.txt`, import.meta.url), 'utf8')
const b = await chromium.launch({ ...open, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const p = await b.newPage({ viewport: { width: 1280, height: 860 } })
p.on('pageerror', (e) => console.log(which, 'PAGE ERROR', String(e).slice(0, 300)))
const pic = await p.evaluate(() => ['#cfe3f5', '#f5d9cf'].map((c) => { const n = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 }); const g = n.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1200, 800); return n.toDataURL('image/jpeg').split(',')[1] }))
const asked = []
const rules = [[/three tabs/, { name: 'change_design', picture: 'A' }], [/rename/, { name: 'change_design', picture: 'A' }], [/three directions/, { name: 'draw_designs', sources: /research/.test(which) }], [/what does this|explain me this/, { name: 'just_answer' }], [/go on/, { name: 'go_on' }], [/e-mail/, { name: 'explain' }]]
const box = (part, x) => ({ part, x0: x, y0: .05, x1: x + .15, y1: .15, change: `${part} reads right` })
await p.route('**/api/**', async (r) => {
  const u = new URL(r.request().url()).pathname, q = r.request().postDataJSON()
  const json = (o) => r.fulfill({ json: o })
  const nd = (l) => r.fulfill({ body: l.map((x) => JSON.stringify(x)).join('\n') + '\n', contentType: 'application/x-ndjson' })
  if (u !== '/api/look' && u !== '/api/allowed') asked.push([u, q])
  if (u === '/api/voice') return json({ sdp: 'm=video 9' })
  if (u === '/api/decide') return json({ set: {}, depth: 'everyday', sources: false, picture: null, all: false, part: 0, ms: 5, ...(rules.find(([w]) => w.test(q.latest))?.[1] ?? { name: 'nothing' }) })
  if (u === '/api/read') { await new Promise((f) => setTimeout(f, 1500)); return json({ notes: 'Most use blue. One stands out with print.', sources: [], ms: 1500 }) }
  if (u === '/api/act') return json({ ms: 9, actions: /tabs/.test(q.latest) ? [{ name: 'change_parts', args: { letter: 'A', changes: [box('left tab', .1), box('middle tab', .4), box('right tab', .7)] } }] : /rename/.test(q.latest) ? [{ name: 'change_parts', args: { letter: 'A', changes: [box('middle tab', .4)] } }] : [{ name: 'draw_pictures', args: { pictures: ['Lantern', 'Cup', 'Tiles'].map((title) => ({ title, description: title, like: null })) } }] })
  if (u === '/api/parts') return json({ ms: 1, parts: [] })
  if (u === '/api/check') return json({ ok: true, seen: `The tab reads “${/middle/.test(q.asked) ? 'Draft' : 'Plan'}”`, problem: null, ms: 1 })
  if (u === '/api/drawing') { await new Promise((f) => setTimeout(f, q.part ? 1800 : 300)); return nd([{ done: pic[q.part ? 1 : 0], ms: 700 }]) }
  if (u === '/api/write') return nd([...CODE.split('\n').map((l) => ({ word: l + '\n' })), { done: true }])
  return json({ ok: true, seen: '', problem: null, fix: null, ms: 1 })
})
await p.addInitScript(() => {
  window.sent = []
  class Fake extends EventTarget {
    connectionState = 'connected'; iceGatheringState = 'complete'; localDescription = { sdp: 'x' }
    addTrack() {} addTransceiver() {} getSenders() { return [] } close() {}
    async createOffer() { return {} } async setLocalDescription() {} async setRemoteDescription() { setTimeout(() => this.ch.onopen(), 50) }
    createDataChannel() {
      const t0 = performance.now()
      window.hear = (who, delta) => { const n = performance.now() - t0; this.ch.onmessage({ data: JSON.stringify({ type: `session.${who}_transcript.delta`, delta, start_ms: n, end_ms: n + 60 }) }) }
      window.handOver = () => this.ch.onmessage({ data: JSON.stringify({ type: 'session.delegation.created', delegation: { id: 'd' + Math.random() } }) })
      let words = []
      setInterval(() => { if (words.length) hear('output', words.shift() + ' ') }, 70)
      return (this.ch = { readyState: 'open', send: (s) => {
        const e = JSON.parse(s); sent.push({ ...e, t: Math.round(performance.now()), top: Math.round(document.getElementById('stage').scrollTop) })
        if (e.type === 'session.commentary.append') setTimeout(() => { words.push(...(e.content.startsWith('Say now: ') ? e.content.slice(9) : (/explain me this/.test(window.lastHeard ?? '') ? 'Across the top is the laptop and it hands over the message. '.repeat(8) : 'Yes, that is it, as you see there.')).split(' ')); window.queued = words.length }, 250)
        if (e.type === 'session.instructions.append') words = words.slice(0, 4)
      } })
    }
  }
  window.RTCPeerConnection = Fake
})
await p.goto('http://localhost:4754/')
await p.click('#talk'); await p.waitForTimeout(600); await p.evaluate(() => explained.on.joined())
const ev = (f, a) => p.evaluate(f, a)
const until = (w, ms = 20000) => p.waitForFunction((w) => sent.some((e) => e.content?.includes(w)), w, { timeout: ms }).then(() => true, () => { console.log(which, 'NEVER SENT:', w); return false })
const say = async (w) => { await ev((w) => { window.lastHeard = w; hear('input', w); handOver() }, w) }
const log = async (from = 0) => (await ev((from) => sent.filter((e) => e.t >= from).map((e) => `${(e.t / 1000).toFixed(1)} top ${e.top} ${e.type.split('.')[1]}: ${e.content?.slice(0, 150)}`), from)).join('\n')
const ok = (name, good, more = '') => console.log(good ? 'ok  ' : 'FAIL', which, '|', name, more)
const wheel = async (dy) => { await p.mouse.move(700, 400); for (let i = 0; i < Math.abs(dy) / 100; i++) { await p.mouse.wheel(0, Math.sign(dy) * 100); await p.waitForTimeout(16) } }
const toPart = async (part) => { const d = await ev((part) => { const e = [...document.querySelectorAll('.shown h1,.shown h2,.shown h3,.shown [class*=title],.shown *')].find((x) => x.childElementCount === 0 && x.textContent.trim() === part); return e.getBoundingClientRect().top - document.getElementById('stage').getBoundingClientRect().top - 30 }, part); await wheel(d) }
const titles = [...CODE.matchAll(/Title\("([^"]*)"/g)].map((m) => m[1])
const lineOf = (part, n = 0) => [...CODE.matchAll(/^\/\/ SAY (.*)$/gm)].map((m) => JSON.parse(m[1])).filter((x) => x.part === part)[n].say
const said = () => ev(() => sent.filter((e) => e.content?.startsWith('Say now: ')).map((e) => ({ t: e.t, top: e.top, c: e.content.slice(9) })))
const shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${which}-${n}.png` }) }
await until('greet them', 30000); await p.waitForTimeout(1500)
const S = {
  async lead() {
    await say('how does an e-mail travel'); await p.waitForFunction(() => explained.offered, null, { timeout: 60000 })
    const l = await said(); const want = [...CODE.matchAll(/^\/\/ SAY (.*)$/gm)].map((m) => JSON.parse(m[1]).say)
    ok('all lines in order', JSON.stringify(l.slice(-want.length - 1, -1).map((x) => x.c)) === JSON.stringify(want)); ok('page goes along', new Set(l.map((x) => x.top)).size > 2, l.map((x) => x.top).join(' '))
    const t = await ev(() => performance.now()); await wheel(-1500); await p.waitForTimeout(1500); await wheel(700); await p.waitForTimeout(4500)
    const more = await ev((t) => sent.filter((e) => e.t > t).map((e) => e.type), t); ok('quiet reading after the end: only silent notes', more.length > 0 && more.every((x) => x === 'session.thinking.append'), more.length)
    await shot(1)
  },
  async follow() {
    await say('how does an e-mail travel'); await until(lineOf('intro')); await p.waitForTimeout(700)
    await toPart(titles[2]); await p.waitForTimeout(300); const top = await ev(() => document.getElementById('stage').scrollTop); const t = await ev(() => performance.now())
    await until(lineOf('journey')); await p.waitForTimeout(700); await shot(1)
    const between = (await said()).filter((x) => x.t > t); ok('went to the section they stay on', between.at(-1)?.c === lineOf('journey'), `after ${between.length - 1} other line(s), ${((between.at(-1).t - t) / 1000).toFixed(1)} s`)
    await until(lineOf('route'), 60000); await p.waitForTimeout(500); await shot(2)
    ok('page never moved by itself', (await ev(() => document.getElementById('stage').scrollTop)) === top, top)
    ok('back button', await p.isVisible('#back'), await p.textContent('#back')); console.log(await log(t))
    await p.click('#back'); await p.waitForTimeout(900); ok('button leads back', (await ev(() => document.getElementById('stage').scrollTop)) !== top)
  },
  async press() {
    await say('how does an e-mail travel'); await until(lineOf('route')); await p.waitForTimeout(300); await toPart(titles[2]); await p.waitForTimeout(500)
    const t = await ev(() => performance.now())
    const opts = p.locator('.shown [role=radio], .shown [role=tab], .shown [class*=segment] button'); const n = await opts.count(); console.log('controls', n)
    if (!n) return console.log(await ev(() => [...document.querySelectorAll('.shown button,.shown input,.shown select')].map((x) => x.outerHTML.slice(0, 160)).join('\n')))
    for (const i of [1, 2, 3]) { await opts.nth(i).click(); await p.waitForTimeout(150) }
    await until(lineOf('journey', 3)); const l = (await said()).filter((x) => x.t > t); ok('three quick presses, one answer', l.at(-1).c === lineOf('journey', 3) && !l.some((x) => x.c === lineOf('journey', 1)), `${((l.at(-1).t - t) / 1000).toFixed(1)} s after the first press`)
    await p.waitForTimeout(600); await shot(1); console.log(await log(t))
    const t2 = await ev(() => performance.now()); await p.locator('.shown svg text', { hasText: 'Receiver' }).first().click(); await until('The destination host may be'); await p.waitForTimeout(300); await shot(2); console.log(await log(t2))
    await p.waitForFunction(() => explained.offered, null, { timeout: 60000 }); const all = (await said()).map((x) => x.c); ok('every line once', new Set(all).size === all.length)
    await p.waitForTimeout(3000); const t3 = await ev(() => performance.now()); await toPart(titles[1]); await p.locator('.shown svg text', { hasText: 'DNS resolver' }).first().click(); await until('It retrieves routing records'); console.log('after the end:', await log(t3))
  },
  async through() {
    await say('how does an e-mail travel'); await until(lineOf('intro')); const t = await ev(() => performance.now()); await wheel(2600); await wheel(-2600); await p.waitForTimeout(300)
    await until(lineOf('route')); const l = await ev((t) => sent.filter((e) => e.t > t).map((e) => e.content), t); ok('nothing about what was only passed', !l.some((x) => /Follow one message|actually guarantees/.test(x)), l.length); console.log(await log(t))
  },
  async same() {
    await say('how does an e-mail travel'); await until(lineOf('route'), 40000); await toPart(titles[2]); const opts = p.locator('.shown [role=radio], .shown [role=tab], .shown [class*=segment] button')
    const t = await ev(() => performance.now()); await opts.nth(0).click(); await until(lineOf('journey', 0)); await p.waitForTimeout(400); for (const i of [1, 0]) { await p.mouse.click(...(await opts.nth(i).boundingBox().then((r) => [r.x + r.width / 2, r.y + r.height / 2]))) }; await until(lineOf('journey', 2), 30000)
    const l = (await said()).map((x) => x.c); ok('a step she is on is not said twice', l.filter((x) => x === lineOf('journey', 0)).length === 1 && l.filter((x) => x === lineOf('journey', 1)).length === 1); console.log((await ev(() => explained.notes.filter((x) => /Press/.test(x.what)).map((x) => x.what))).join('\n'))
  },
  async free() {
    await say('how does an e-mail travel'); await until(lineOf('intro')); await p.waitForTimeout(500); await toPart(titles[1]); await p.waitForTimeout(700); await say('okay can you explain me this diagram'); await p.waitForFunction(() => explained.offered, null, { timeout: 70000 })
    const l = (await said()).map((x) => x.c); ok('a section she explained freely is not repeated', !l.includes(lineOf('route', 0)) && l.includes(lineOf('journey', 0)) && l.includes(lineOf('delivery', 0))); console.log(await ev(() => explained.notes.find((x) => /own words/.test(x.what))?.what))
  },
  async ask() {
    await say('how does an e-mail travel'); await until(lineOf('route')); await p.waitForTimeout(400); await toPart(titles[3]); await p.waitForTimeout(300)
    await ev(() => { const t = [...document.querySelectorAll('.shown *')].filter((x) => !x.childElementCount && x.textContent.length > 80 && !x.closest('svg')).at(-1).firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 30); getSelection().removeAllRanges(); getSelection().addRange(r) })
    await p.waitForTimeout(900); await say('what does this mean'); await until('nothing on the stage changes')
    console.log('decide view:', asked.findLast(([u]) => u === '/api/decide')[1].view); console.log((await log()).split('\n').slice(-6).join('\n'))
  },
  async reread() {
    await say('how does an e-mail travel'); await until(lineOf('journey'), 40000); await wheel(-3000); await p.waitForTimeout(400); const t = await ev(() => performance.now()); await p.waitForTimeout(9000)
    const l = (await said()).filter((x) => x.t > t + 3200); ok('she waits while they read again', l.length === 0, l.length); ok('button', await p.isVisible('#back'), await p.textContent('#back')); await shot(1)
    await p.click('#back'); ok('goes on', await until(lineOf('journey', 1), 9000)); console.log(await log(t))
  },
  async done() {
    await say('show me three directions'); await until('Finished, checked and on the board now'); await p.waitForTimeout(1500)
    const t = await ev(() => performance.now()); await say('put three tabs on top of A'); await p.waitForTimeout(1500); await say('rename the middle one'); await until('left tab in A, asked for', 9000); console.log(await log(t)); await p.waitForTimeout(5000); console.log('----'); console.log((await log(t)).split('\n').slice(-3).join('\n'))
    console.log((await ev(() => sent.filter((e) => /Finished/.test(e.content)).map((e) => e.content))).slice(1).join('\n\n'))
  },
  async research() { await say('research and show me three directions'); await until('Finished, checked and on the board now'); console.log(await log()); console.log(asked.find(([u]) => u === '/api/act')[1].notes) },
}
await S[which](); await b.close()
