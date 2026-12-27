// The voice is a stand-in: it speaks each line it gets after a moment; the test interrupts it.
import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
const CODE = `root = Col([intro, steps, end])
intro = Text("Short answer.")
// SAY {"part":"intro","say":"Line one."}
// SAY {"part":"intro","say":"Line two."}
$phase = "0"
steps = Card([SegmentedControl($phase, [{value: "0", label: "A"}, {value: "1", label: "B"}]), Text("Phase " + $phase)])
// SAY {"part":"steps","say":"Line three.","set":{"$phase":"0"}}
// SAY {"part":"steps","say":"Line four.","set":{"$phase":"1"}}
end = Text("The end.")
// SAY {"part":"end","say":"Line five."}
// NEXT {"plan":[{"title":"Inside","about":"How does it work inside?"}],"say":"Shall we look inside?"}
`
const calls = []
await p.route('**/api/**', async (r) => {
  const u = new URL(r.request().url()).pathname; const body = r.request().postDataJSON(); calls.push(u)
  if (u === '/api/voice') return r.fulfill({ json: { sdp: 'm=video 9' } })
  if (u === '/api/decide') return r.fulfill({ json: { name: /wait/.test(body.latest) ? 'pause' : /go on/.test(body.latest) ? 'go_on' : /what does/.test(body.latest) ? 'just_answer' : /yes/.test(body.latest) ? 'go_deeper' : 'explain', set: {}, part: 0, depth: 'everyday', sources: false, ms: 5 } })
  if (u === '/api/write') return r.fulfill({ body: CODE.split('\n').map((l) => JSON.stringify({ word: l + '\n' })).join('\n') + '\n' + JSON.stringify({ done: true }) + '\n', contentType: 'application/x-ndjson' })
  return r.fulfill({ json: { ok: true, seen: '', problem: null, fix: null, ms: 1 } })
})
await p.addInitScript(() => {
  window.sent = []
  class Fake extends EventTarget {
    connectionState = 'connected'; iceGatheringState = 'complete'; localDescription = { sdp: 'x' }
    addTrack() {} addTransceiver() {} getSenders() { return [] } close() {}
    async createOffer() { return {} } async setLocalDescription() {} async setRemoteDescription() { setTimeout(() => this.ch.onopen(), 50) }
    createDataChannel() {
      const t0 = performance.now()
      window.hear = (who, delta) => { const n = performance.now() - t0; this.ch.onmessage({ data: JSON.stringify({ type: `session.${who}_transcript.delta`, delta, start_ms: n, end_ms: n + 200 }) }) }
      window.handOver = () => this.ch.onmessage({ data: JSON.stringify({ type: 'session.delegation.created', delegation: { id: 'd' + Math.random() } }) })
      return (this.ch = { readyState: 'open', send: (s) => { const e = JSON.parse(s); sent.push(e); if (e.content?.startsWith('Say now: ')) { const w = e.content.slice(9); [300, 700, 1100].forEach((d, i) => setTimeout(() => window.hear('output', i ? ' …' : w), d)) } } })
    }
  }
  window.RTCPeerConnection = Fake
})
await p.goto('http://localhost:4752/')
await p.click('#talk'); await p.waitForTimeout(400)
const until = (w) => p.waitForFunction((w) => sent.some((e) => e.content?.includes(w)), w, { timeout: 30000 })
await p.evaluate(() => { hear('input', 'Explain steps'); handOver(); handOver() })
await until('Line two'); await p.waitForTimeout(200); await p.evaluate(() => hear('input', 'mhm'))
await until('Line three'); await p.waitForTimeout(500); await p.evaluate(() => hear('input', 'wait, wait a second')); await p.evaluate(() => handOver())
await p.waitForTimeout(6000); const held = await p.evaluate(() => sent.filter((e) => e.content?.includes('Line')).length)
await p.evaluate(() => { hear('input', 'go on please'); handOver() })
await until('Shall we look inside?'); await p.waitForTimeout(1500)
await p.evaluate(() => { hear('input', 'what does it mean'); handOver() }); await until('come back to your offer'); await p.evaluate(() => hear('output', 'It means this. Shall we look inside?')); await p.waitForTimeout(1200)
const before = await p.evaluate(() => sent.length)
await p.evaluate(() => { hear('input', 'yes'); handOver() }); await p.waitForFunction((n) => sent.slice(n).some((e) => e.content === 'Say now: Line one.'), before, { timeout: 12000 }).catch(async () => console.log('NO SECOND PAGE', await p.evaluate(() => explained.notes.slice(-8).map((n) => n.what))))
console.log('second page:', await p.evaluate(() => explained.kept.map((e) => e.part?.title ?? 'overview')))
console.log('lines while paused:', held)
console.log((await p.evaluate(() => sent.map((e) => `${e.type.split('.')[1]}: ${e.content}`))).join('\n'))
console.log('--'); console.log((await p.evaluate(() => explained.notes.map((n) => `${(n.t / 1000).toFixed(1)} ${n.what}`))).join('\n')); console.log(calls.join(' '))
await p.click('#talk'); await p.waitForTimeout(2200); console.log(await p.textContent('#said'), await p.evaluate(() => explained.lines.length)); await p.screenshot({ path: '/tmp/oa/x-voice.png' })
await b.close()
