// Stand-in calls: a fake voice that speaks word by word and recorded pages, so no model is asked. One scenario at a time:
// node tests/standin.mjs lead | follow | press | same | free | through | ask | reread | done | research | other
// and, for what went wrong once: late | older | rejoin | away | undone | whole | broken | half | once | during | areas | gone
// | halfway | shown | typed | offer | tail | silent | waiting | beside | news | taken | retry | unclear
// Every scenario ends with an error code when something is not as it should be.
// The server has to run on port 4754.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
const { chromium } = createRequire(new URL('../../../apps/studio/package.json', import.meta.url))('@playwright/test')
const open = { executablePath: process.env.CHROME, channel: process.env.CHROME ? undefined : 'chrome' }
const which = process.argv[2]
const small = ['late', 'older', 'rejoin', 'away', 'broken', 'half', 'once', 'during', 'gone', 'halfway', 'shown', 'typed', 'offer', 'tail', 'silent', 'waiting', 'beside', 'news'].includes(which)
/** A small page: words, a drawing, words. */
const page = (title) => `root = Col([intro,figure,end])
intro = Col([Title("${title}"),Text("What it is.")])
// SAY {"part":"intro","say":"${title}, first line, said in a few words."}
// SAY {"part":"intro","say":"${title}, second line, said in a few words.${which === 'rejoin' ? ' And on and on it goes.'.repeat(8) : ''}"}
figure = Col([Title("The drawing"),drawing])
drawing = Svg([Rect(0,0,300,100,"#eeeeee"),SvgText("Spring",150,55,14,"#333333","middle")],"0 0 300 100")
// SAY {"part":"figure","say":"${title}, third line, about the drawing."}
end = Col([Title("The end"),Text("What follows.")])
// SAY {"part":"end","say":"${title}, fourth line, said in a few words."}
// SAY {"part":"end","say":"${title}, last line, said in a few words."}
// BOX {"part":"figure","box":"Spring","say":"This is where the water comes out."}
// NEXT {"plan":${which === 'offer' ? '[{"title":"Deltas","about":"How they form."}]' : '[]'},"say":"Is it clear?"}`
const CODE = small ? page('Rivers') : readFileSync(new URL(`./pages/${process.env.PAGE ?? 'mail'}.txt`, import.meta.url), 'utf8')
const b = await chromium.launch({ ...open, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const p = await b.newPage({ viewport: { width: 1280, height: 860 } })
p.on('pageerror', (e) => ok('no fault in the page', false, String(e).slice(0, 300)))
const pic = await p.evaluate(() => ['#cfe3f5', '#f5d9cf'].map((c) => { const n = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 }); const g = n.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1200, 800); return n.toDataURL('image/jpeg').split(',')[1] }))
const ok = (name, good, more = '') => { if (!good) process.exitCode = 1; console.log(good ? 'ok  ' : 'FAIL', which, '|', name, more) }
const asked = []
const slow = (ms) => new Promise((f) => setTimeout(f, ms))
let looks = 0
const rules = [[/hold on/, { name: 'pause' }], [/why/, { name: 'just_answer' }], [/take it off|unclear/, { name: 'change_design', picture: 'A' }], [/draw one poster/, { name: 'draw_designs' }], [/red boat/, { name: 'change_design', picture: 'A' }], [/night/, { name: 'change_design', picture: 'A' }], [/blue|shorter/, { name: 'change_page' }], [/go back/, { name: 'go_back', back: 1 }], [/once more/, { name: 'walk_through' }], [/lakes|rivers/, { name: 'explain' }], [/three tabs/, { name: 'change_design', picture: 'A' }], [/rename/, { name: 'change_design', picture: 'A' }], [/three directions/, { name: 'draw_designs', sources: /research/.test(which) }], [/what does this|explain me this/, { name: 'just_answer' }], [/go on/, { name: 'go_on' }], [/e-mail/, { name: 'explain' }]]
const box = (part, x) => ({ part, x0: x, y0: .05, x1: x + .15, y1: .15, change: `${part} reads right` })
await p.route('**/api/**', async (r) => {
  const u = new URL(r.request().url()).pathname, q = r.request().postDataJSON()
  const json = (o) => r.fulfill({ json: o })
  const nd = (l) => r.fulfill({ body: l.map((x) => JSON.stringify(x)).join('\n') + '\n', contentType: 'application/x-ndjson' })
  if (u !== '/api/look' && u !== '/api/allowed') asked.push([u, q])
  if (u === '/api/look') asked.push(['look', q])
  if (u === '/api/voice') return json({ sdp: 'm=video 9', call: `call ${asked.length}` })
  if (u === '/api/allowed' && which === 'gone') return r.abort()
  if (u === '/api/decide' && which === 'during' && /poster/.test(q.latest)) await slow(1200)
  if (u === '/api/act' && /unclear/.test(q.latest)) return json({ ms: 9, actions: [] })
  if (u === '/api/act' && /take it off/.test(q.latest)) return json({ ms: 9, actions: [{ name: 'remove_pictures', args: { letters: ['A'] } }] })
  if (u === '/api/act' && /poster|boat|night/.test(q.latest)) return json({ ms: 9, actions: /poster/.test(q.latest) ? [{ name: 'draw_pictures', args: { pictures: [{ title: 'Poster', description: 'Poster', like: null }] } }] : /night/.test(q.latest) ? [{ name: 'change_whole_picture', args: { letter: 'A', change: 'make it night' } }] : [{ name: 'change_parts', args: { letter: 'A', changes: [box('boat', .4)] } }] })
  if (u === '/api/check' && which === 'taken') await slow(2500)
  if (u === '/api/check' && which === 'retry' && /boat/.test(q.asked)) return json({ ok: false, seen: 'no boat', problem: 'There is no boat.', ms: 1 })
  if (u === '/api/check' && which === 'undone' && /boat/.test(q.asked)) { await slow(1500); return json({ ok: false, seen: 'no boat', problem: 'There is no boat.', ms: 1 }) }
  // The first look at the drawing takes long, and its repair knows only the page before the change.
  if (u === '/api/look' && which === 'late' && looks++ === 0) { await slow(2500); return json({ ok: false, seen: '', problem: 'too pale', fix: 'drawing = Svg([Rect(0,0,300,100,"#0000ld")],"0 0 300 100")', ms: 1 }) }
  if (u === '/api/write' && small && !q.page) {
    const [, title = 'Rivers'] = q.question.match(/(Lakes|Rivers)/i) ?? []
    const all = page(title[0].toUpperCase() + title.slice(1)).split('\n').map((l) => ({ word: l + '\n' }))
    return nd(which === 'broken' ? [...all.slice(0, 5), { error: 'The spending limit is reached.' }] : [...all, { done: true }])
  }
  if (u === '/api/look' && which === 'halfway' && /#0000f/.test(q.statements)) { looks++; if (looks === 1) return json({ ok: false, seen: '', problem: 'too thin', fix: q.statements.replace('"#0000ff"', '"#0000fe"'), ms: 1 }) }
  if (u === '/api/write' && which === 'halfway') return nd(['// SAY {"part":"figure","say":"One moment."}', 'drawing = Svg([Rect(0,0,300,100,"#0000ff")],"0 0 300 100")', 'figure = Col([Title("The drawing"),drawing,Text("New words.")])', '// SAY {"part":"figure","say":"It is blue and has words."}'].map((l) => ({ word: l + '\n' })).concat({ done: true }))
  if (u === '/api/write' && small) {
    await slow(which === 'beside' ? 2500 : 400)
    if (which === 'half') return nd([{ word: 'intro = Col([Title("Broken"),Text("Half")])\n' }, { word: '\n' }, { error: 'The network is gone.' }])
    return nd([/blue/.test(q.question) ? { word: 'drawing = Svg([Rect(0,0,300,100,"#0000ff")],"0 0 300 100")\n// SAY {"part":"figure","say":"The drawing is blue now."}\n' } : { word: 'intro = Col([Title("Shorter"),Text("It.")])\n// SAY {"part":"intro","say":"It is shorter now."}\n' }, { done: true }])
  }
  if (u === '/api/decide') return json({ set: {}, depth: 'everyday', sources: false, picture: null, all: false, part: 0, ms: 5, ...(rules.find(([w]) => w.test(q.latest))?.[1] ?? { name: 'nothing' }) })
  if (u === '/api/read') { await slow(1500); return json({ notes: 'Most use blue. One stands out with print.', sources: [], ms: 1500 }) }
  if (u === '/api/act') return json({ ms: 9, actions: /tabs/.test(q.latest) ? [{ name: 'change_parts', args: { letter: 'A', changes: [box('left tab', .1), box('middle tab', .4), box('right tab', .7)] } }] : /rename/.test(q.latest) ? [{ name: 'change_parts', args: { letter: 'A', changes: [box('middle tab', .4)] } }] : [{ name: 'draw_pictures', args: { pictures: ['Lantern', 'Cup', 'Tiles'].map((title) => ({ title, description: title, like: null })) } }] })
  if (u === '/api/parts') return json({ ms: 1, parts: [] })
  if (u === '/api/check') return json({ ok: true, seen: `The tab reads “${/middle/.test(q.asked) ? 'Draft' : 'Plan'}”`, problem: null, ms: 1 })
  if (u === '/api/drawing') { await slow(q.part ? 1800 : 300); return nd([{ done: pic[q.part ? 1 : 0], ms: 700 }]) }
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
        if (e.type === 'session.commentary.append' && window.mute > 0) window.mute--
        else if (e.type === 'session.commentary.append') setTimeout(() => { words.push(...(e.content.startsWith('Say now: ') ? e.content.slice(9) : (/explain me this/.test(window.lastHeard ?? '') ? 'The client hands the message to a submission agent, and the transfer agent asks the DNS resolver and then talks to other providers. '.repeat(4) : /why is that$/.test(window.lastHeard ?? '') ? 'People began to write letters long before there were machines to carry them for us. '.repeat(6) : 'Yes, that is it, as you see there.')).split(' ')); window.queued = words.length }, 250)
        if (e.type === 'session.instructions.append') words = words.slice(0, 4)
      } })
    }
  }
  window.RTCPeerConnection = Fake
})
await p.goto('http://localhost:4754/')
const join = async () => { await p.click('#talk'); await p.waitForFunction(() => document.getElementById('talk').textContent === 'Leave the room'); await p.waitForFunction(() => explained.talking()); await p.evaluate(() => explained.on.joined()) }
if (which !== 'typed') await join()
const ev = (f, a) => p.evaluate(f, a)
const until = (w, ms = 20000) => p.waitForFunction((w) => sent.some((e) => e.content?.includes(w)), w, { timeout: ms }).then(() => true, () => { ok(`sent: ${w}`, false); return false })
const say = async (w) => { await ev((w) => { window.lastHeard = w; hear('input', w); handOver() }, w) }
const log = async (from = 0) => (await ev((from) => sent.filter((e) => e.t >= from).map((e) => `${(e.t / 1000).toFixed(1)} top ${e.top} ${e.type.split('.')[1]}: ${e.content?.slice(0, 150)}`), from)).join('\n')
const wheel = async (dy) => { await p.mouse.move(700, 400); for (let i = 0; i < Math.abs(dy) / 100; i++) { await p.mouse.wheel(0, Math.sign(dy) * 100); await p.waitForTimeout(16) } }
const toPart = async (part) => { const d = await ev((part) => { const e = [...document.querySelectorAll('.shown h1,.shown h2,.shown h3,.shown [class*=title],.shown *')].find((x) => x.childElementCount === 0 && x.textContent.trim() === part); return e.getBoundingClientRect().top - document.getElementById('stage').getBoundingClientRect().top - 30 }, part); await wheel(d) }
const titles = [...CODE.matchAll(/Title\("([^"]*)"/g)].map((m) => m[1])
const lineOf = (part, n = 0) => [...CODE.matchAll(/^\/\/ SAY (.*)$/gm)].map((m) => JSON.parse(m[1])).filter((x) => x.part === part)[n].say
const said = () => ev(() => sent.filter((e) => e.content?.startsWith('Say now: ')).map((e) => ({ t: e.t, top: e.top, c: e.content.slice(9) })))
const shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${which}-${n}.png` }) }
if (which !== 'typed') { await until('greet them', 30000); await p.waitForTimeout(1500) }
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
    if (!n) return ok('there are controls', false, await ev(() => [...document.querySelectorAll('.shown button,.shown input,.shown select')].map((x) => x.outerHTML.slice(0, 160)).join('\n')))
    for (const i of [1, 2, 3]) { await opts.nth(i).click(); await p.waitForTimeout(150) }
    await until(lineOf('journey', 3)); const l = (await said()).filter((x) => x.t > t); ok('three quick presses, one answer', l.at(-1).c === lineOf('journey', 3) && !l.some((x) => x.c === lineOf('journey', 1)), `${((l.at(-1).t - t) / 1000).toFixed(1)} s after the first press`)
    await p.waitForTimeout(600); await shot(1); console.log(await log(t))
    const t2 = await ev(() => performance.now()); await p.locator('.shown svg text', { hasText: 'Receiver' }).first().click(); await until('The destination host may be'); await p.waitForTimeout(300); await shot(2); console.log(await log(t2))
    await p.waitForFunction(() => explained.offered, null, { timeout: 60000 }); const all = (await said()).map((x) => x.c); ok('every line once', new Set(all).size === all.length)
    await p.waitForTimeout(3000); const t3 = await ev(() => performance.now()); await toPart(titles[1]); await p.locator('.shown svg text', { hasText: 'DNS resolver' }).first().click(); await until('It retrieves routing records'); console.log('after the end:', await log(t3))
  },
  async through() {
    await say('how does an e-mail travel'); await until(lineOf('intro')); const t = await ev(() => performance.now()); await p.mouse.move(700, 400); await p.mouse.wheel(0, 2600); await p.waitForTimeout(150); await p.mouse.wheel(0, -2600); await p.waitForTimeout(300)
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
  async other() {
    await say('how does an e-mail travel'); await until(lineOf('intro')); await p.waitForTimeout(500); await toPart(titles[1]); await p.waitForTimeout(700); await say('why is that'); await until(lineOf('route'), 30000); ok('an answer about something else takes no lines away', (await said()).some((x) => x.c === lineOf('route')) && !(await ev(() => explained.notes.some((x) => /own words/.test(x.what)))))
  },
  async ask() {
    await say('how does an e-mail travel'); await until(lineOf('route')); await p.waitForTimeout(400); await toPart(titles[3]); await p.waitForTimeout(300)
    await ev(() => { const t = [...document.querySelectorAll('.shown *')].filter((x) => !x.childElementCount && x.textContent.length > 80 && !x.closest('svg')).at(-1).firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 30); getSelection().removeAllRanges(); getSelection().addRange(r) })
    await p.waitForTimeout(900); await say('what does this mean'); await until('nothing on the stage changes')
    ok('marked words are known when they ask', /Marked words, meant by “this”: “.{10,}”/.test(asked.findLast(([u]) => u === '/api/decide')[1].view)); console.log((await log()).split('\n').slice(-6).join('\n'))
  },
  async reread() {
    await say('how does an e-mail travel'); await until(lineOf('journey'), 40000); await wheel(-3000); await p.waitForTimeout(400); const t = await ev(() => performance.now()); await p.waitForTimeout(9000)
    const l = (await said()).filter((x) => x.t > t + 3200); ok('she waits while they read again', l.length === 0, l.length); ok('button', await p.isVisible('#back'), await p.textContent('#back')); await shot(1)
    await p.click('#back'); ok('goes on', await until(lineOf('journey', 1), 9000)); console.log(await log(t))
  },
  async done() {
    await say('show me three directions'); await until('Finished, checked and on the board now'); await p.waitForTimeout(1500)
    const t = await ev(() => performance.now()); await say('put three tabs on top of A'); await p.waitForTimeout(1500); await say('rename the middle one'); await until('left tab in A (asked for', 9000); await until('middle tab in A (asked for', 9000)
    const l = (await ev((t) => sent.filter((e) => e.t > t && e.type === 'session.commentary.append' && /Finished/.test(e.content)).map((e) => e.content), t))
    ok('the change that came later is not called done with the others', l.length === 2 && !/middle tab in A \(asked/.test(l[0]) && /not there yet: middle tab/.test(l[0]), l.join('\n     '))
  },
  async research() { await say('research and show me three directions'); await until('Finished, checked and on the board now'); ok('what was read goes along to the drawing', /Most use blue/.test(asked.find(([u]) => u === '/api/act')[1].notes)); console.log(await log()) },
  // ---- what went wrong once
  async late() {
    await say('explain rivers'); await until('Rivers, first line'); await say('make the drawing blue'); await until('The drawing is blue now', 20000); await p.waitForTimeout(3500)
    const code = await ev(() => explained.page.code); ok('a late repair does not undo the change', code.includes('#0000ff') && !code.includes('#0000ld')); ok('and the drawing was looked at again', looks > 1, looks)
  },
  async older() {
    await say('explain rivers'); await until('Is it clear?', 40000); await say('now explain lakes'); await until('Lakes, second line', 40000); await say('go back to the other one'); await until('is on the stage again'); await p.waitForTimeout(900)
    await say('make this shorter'); await until('It is shorter now'); const [a, b] = await ev(() => explained.kept.map((e) => e.code)); ok('the one on screen is changed, not the newest', a.includes('Shorter') && b.includes('Lakes') && !b.includes('Shorter'))
    const d = asked.filter(([u]) => u === '/api/decide').at(-1)[1]; ok('and it is the one that is described', d.page.includes('Rivers') && !d.page.includes('Lakes')); await p.waitForTimeout(3000)
    await ev(() => document.querySelectorAll('#list button')[1].click()); await p.waitForTimeout(1500); await say('go on'); ok('the half told one goes on where it stopped', await until('Lakes, third line')); ok('without what was said', (await said()).filter((x) => x.c.includes('Lakes, first line')).length === 1)
  },
  async rejoin() {
    await say('explain rivers'); await until('Rivers, second line'); await p.waitForTimeout(200); await p.click('#talk'); await p.waitForFunction(() => document.getElementById('talk').textContent === 'Join the room')
    await p.click('#talk'); await p.waitForTimeout(500); await ev(() => explained.on.joined()); await p.waitForTimeout(2500); await say('go on'); ok('goes on after coming back', await until('Rivers, third line')); await until('Is it clear?')
    const l = (await said()).map((x) => x.c); ok('the line that was cut short comes again, the one before it does not', l.filter((x) => x.includes('second line')).length === 2 && l.filter((x) => x.includes('first line')).length === 1)
    const ended = asked.filter(([u]) => u === '/api/ended'); ok('the server hears which call ended', ended.length === 1 && /^call/.test(ended[0][1].call))
  },
  async away() {
    await say('draw one poster'); await until('Finished, checked'); await p.waitForTimeout(1500); await say('explain rivers'); await until('Rivers, first line'); await ev(() => document.querySelector('#list .boards').click()); await p.waitForTimeout(5000)
    const n = (await said()).length; await p.waitForTimeout(2000); ok('she waits while they are at the board', (await said()).length === n); await ev(() => document.querySelectorAll('#list button')[1].click()); ok('and goes on when they come back through the list', await until('Rivers, third line'))
  },
  async undone() {
    await say('draw one poster'); await until('Finished, checked'); await p.waitForTimeout(1200); const t = await ev(() => performance.now()); await say('add a red boat'); await p.waitForSelector('.chips [aria-label="Undo boat"]'); await p.click('.chips [aria-label="Undo boat"]'); await p.waitForTimeout(5000)
    ok('what was undone is not reported', !(await ev((t) => sent.filter((e) => e.t > t && e.type === 'session.commentary.append').map((e) => e.content), t)).some((x) => /boat/.test(x))); ok('and not made again', asked.filter(([u, q]) => u === '/api/drawing' && q.part).length === 1 && (await ev(() => explained.board.pictures.get('A').layers.length)) === 0)
  },
  async whole() {
    await say('draw one poster'); await until('Finished, checked'); await p.waitForTimeout(1200); await say('make it night'); await until('the change to all of A (asked'); await p.waitForTimeout(1200); await say('add a red boat'); await until('boat in A (asked')
    const b = await ev(() => explained.board.pictures.get('A')); ok('both can be undone', b.layers.length === 1 && b.earlier.length === 1 && (await p.locator('.chips [aria-label^="Undo"]').count()) === 2)
    await p.waitForTimeout(1200); await say('make it night again'); await until('Changing all of A'); ok('the change to all of it is known', /the whole picture: make it night/.test(JSON.stringify(asked.filter(([u]) => u === '/api/act').at(-1)[1].board)))
    await p.waitForTimeout(2500); await p.locator('.chips [aria-label="Undo the change to the whole picture"]').click(); await p.locator('.chips [aria-label="Undo the change to the whole picture"]').click(); ok('what goes with it is named', await until('The person undid the change to the whole picture, boat'))
  },
  async broken() {
    await say('explain rivers'); await until('could not be written'); await p.waitForTimeout(6000); ok('she does not say that it is there', !(await ev(() => sent.map((e) => e.content))).some((x) => /That is on the page now|Is it clear/.test(x)))
  },
  async half() {
    await say('explain rivers'); await until('Rivers, second line'); await say('make this shorter'); await until('the page is as it was'); ok('the page is as it was', await ev(() => explained.page.code.includes('Rivers') && !explained.page.code.includes('Broken'))); ok('and the rest is still said', (await until('Rivers, third line')) && (await until('Rivers, last line')))
  },
  async once() {
    await say('explain rivers'); await until('Is it clear?', 40000); await p.waitForTimeout(1500); await say('make this shorter'); await until('It is shorter now'); await p.waitForTimeout(3500); const t = await ev(() => performance.now()); await say('walk me through it once more'); await p.waitForFunction((t) => sent.some((e) => e.t > t && /last line/.test(e.content)), t, { timeout: 30000 })
    const l = (await said()).filter((x) => x.t > t).map((x) => x.c); ok('all of it, in the order of the page', ['first line', 'second line', 'shorter now', 'third line', 'fourth line', 'last line'].every((w, i) => l[i]?.includes(w)), l.join(' | '))
  },
  async during() {
    await ev(() => { window.lastHeard = 'draw one poster'; hear('input', 'draw one poster'); handOver() }); await p.waitForTimeout(1500); await ev(() => hear('input', ' with a red boat')); await until('Finished, checked'); await ev(() => handOver()); await until('boat in A (asked')
    ok('words said while a request is worked out are the next request', asked.filter(([u]) => u === '/api/decide').at(-1)[1].latest === 'with a red boat', asked.filter(([u]) => u === '/api/decide').at(-1)[1].latest)
  },
  async areas() {
    await say('draw one poster'); await until('Finished, checked'); const r = await p.locator('.big').boundingBox(); const names = []
    for (const x of [.1, .6]) { await p.mouse.move(r.x + r.width * x, r.y + 40); await p.mouse.down(); await p.mouse.move(r.x + r.width * (x + .2), r.y + 140, { steps: 4 }); await p.mouse.up(); names.push(await ev(() => explained.board.selected[0]?.name)) }
    ok('two marked areas are two places', names[0] && names[1] && names[0] !== names[1], names.join(', '))
  },
  async halfway() {
    await say('explain rivers'); await until('Is it clear?', 40000); await p.waitForTimeout(1500); await say('make the drawing blue'); await until('It is blue and has words', 20000); await p.waitForTimeout(1000)
    const code = await ev(() => explained.page.code); ok('a repair does not take away the rest of the change', code.includes('New words') && code.includes('#0000fe')); ok('and only the whole of it was looked at', looks === 2 && asked.filter(([u, q]) => u === 'look' && /#0000f/.test(q.statements)).every(([, q]) => q.statements.includes('New words')), looks)
  },
  async shown() {
    await say('explain rivers'); await until('Is it clear?', 40000); await p.waitForTimeout(1500); await wheel(200); await p.waitForTimeout(3800); await say('make the drawing blue'); ok('she speaks about a change to what was told before', await until('The drawing is blue now', 9000))
  },
  async typed() {
    const type = async (w) => { await p.fill('#words', w); await p.press('#words', 'Enter') }; const reads = (w) => p.waitForFunction((w) => document.getElementById('said').textContent.includes(w), w, { timeout: 15000 }).then(() => true, () => false)
    await type('explain rivers'); ok('it is read without a call', await reads('second line')); await join(); await p.waitForTimeout(4500); const l = (await said()).map((x) => x.c)
    ok('joining comes first, the explanation waits', l.length === 1 && /welcome them back.*ask whether to go on/.test(l[0]), l.join(' | ')); await say('go on'); ok('then it goes on', await until('Rivers, third line')); await until('Is it clear?', 20000)
    await p.waitForTimeout(800); await p.click('#talk'); await p.waitForFunction(() => document.getElementById('talk').textContent === 'Join the room'); await type('why is that so'); ok('a typed question is not left without a word', await reads('by voice'))
  },
  async offer() {
    await say('explain rivers'); await until('Is it clear?', 40000); await p.waitForTimeout(1500); await say('walk me through it once more'); await p.waitForTimeout(1800); await say('hold on'); await p.waitForTimeout(1500); await say('go on')
    await p.waitForTimeout(800); ok('an old offer does not stand in the way', asked.filter(([u]) => u === '/api/decide').at(-1)[1].offered === false); await p.waitForFunction(() => sent.filter((e) => e.content === 'Say now: Is it clear?').length === 2, null, { timeout: 30000 }).then(() => ok('and it is made again at the end', true), () => ok('and it is made again at the end', false))
  },
  async tail() {
    await say('explain rivers'); await until('Rivers, first line'); await p.waitForFunction(() => /first line, said in a few words/.test(explained.lines.filter((l) => l.who === 'Sophia').at(-1)?.text)); await p.waitForTimeout(300); await ev(() => hear('input', 'I see, that is interesting')); await until('Is it clear?', 40000)
    ok('a line they answered to is not said again', (await said()).filter((x) => x.c.includes('first line')).length === 1)
  },
  async silent() {
    await say('explain rivers'); await until('Rivers, first line'); await ev(() => { window.mute = 1 }); await until('Rivers, third line', 40000); const l = (await said()).map((x) => x.c); ok('a line that was not spoken comes again', l.filter((x) => x.includes('second line')).length === 2 && l.findIndex((x) => x.includes('third line')) > l.findLastIndex((x) => x.includes('second line')))
  },
  async waiting() {
    await say('explain rivers'); await until('Rivers, first line'); await p.waitForTimeout(300); await say('hold on'); await p.waitForTimeout(2500); const n = (await said()).length; await p.locator('.shown svg text', { hasText: 'Spring' }).first().click(); ok('a press is answered while the rest waits', await until('This is where the water comes out', 8000)); await p.waitForTimeout(5000); ok('and the rest still waits', (await said()).length === n + 1, (await said()).slice(n).map((x) => x.c).join(' | '))
  },
  async beside() {
    await say('explain rivers'); await until('Is it clear?', 40000); await p.waitForTimeout(1200); await say('make the drawing blue'); await until('The change has started'); await say('now explain lakes'); await until('Lakes, last line', 40000); ok('a change is made beside a new subject', await ev(() => explained.kept[0].code.includes('#0000ff') && explained.kept[1].code.includes('Lakes'))); ok('and she tells it', await until('is changed and can be opened', 20000))
  },
  async news() {
    await say('draw one poster'); await until('Finished, checked'); await p.waitForTimeout(1200); await say('explain rivers'); await until('Rivers, first line'); await ev(() => explained.report('The boat is red.')); await until('It comes later'); await ev(() => document.querySelector('#list .boards').click()); ok('news of the board is told at the board', await p.waitForFunction(() => sent.some((e) => e.type === 'session.commentary.append' && e.content === 'The boat is red.'), null, { timeout: 8000 }).then(() => true, () => false))
  },
  async taken() {
    await say('draw one poster'); await p.waitForFunction(() => explained.board.pictures.get('A')?.base); await say('take it off'); await until('Taken off the board'); await say('draw one poster'); await p.waitForTimeout(2000); ok('a letter is not given twice', (await ev(() => [...explained.board.pictures.keys()].join())) === 'B')
    await until('Finished, checked', 9000); await p.waitForTimeout(1500); ok('what was taken off is not called done', (await ev(() => sent.filter((e) => /Finished, checked/.test(e.content)).length)) === 1)
  },
  async retry() {
    await say('draw one poster'); await until('Finished, checked'); await p.waitForTimeout(1200); await say('add a red boat'); await p.waitForFunction(() => explained.notes.some((n) => n.what === 'Trying once more')); await p.waitForTimeout(300); await p.click('.chips [aria-label="Undo boat"]'); await p.waitForTimeout(3500)
    ok('undo during a second try takes both away', await ev(() => { const a = explained.board.pictures.get('A'); return !a.layers.length && !a.jobs.length }))
  },
  async unclear() { await say('draw one poster'); await until('Finished, checked'); await p.waitForTimeout(1200); await say('something unclear'); ok('she asks when nothing could be made of it', await until('It is not clear what should change')) },
  async gone() { ok('without the server the call ends by itself', await p.waitForFunction(() => document.getElementById('talk').textContent === 'Join the room', null, { timeout: 16000 }).then(() => true, () => false)) },
}
await S[which](); await b.close()
