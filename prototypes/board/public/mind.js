// How Sophia listens, acts and keeps the conversation going. Fixed rules decide when she speaks; what she says stays her own.
import { calling, end, start, talking, tell } from '/call.js'
import * as P from '/pieces.js'
import { names } from '/brought.js'
import { ask } from '/ui.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export const io = { say() {}, state() {}, view() {}, compare() {}, eye: null, looks: () => '' }
export const said = [] // the conversation: who, text, end
export const log = []
const began = performance.now()
export const note = (what) => { log.push({ s: Math.round((performance.now() - began) / 100) / 10, what }) }
P.io.note = note
let lastSound = 0
let lastWord = 0
let told = 0 // when she was last asked to say something
let quiet = false // the person asked for a moment of quiet
let open = '' // what she offered or asked last
let deciding = 0
let upTo = 0 // the words before this were acted on
export const conversation = () => said.slice(-16).map((l) => `${l.who}: ${l.text.trim()}`).join('\n')
P.io.conversation = conversation

// ---------- what is open ----------
const offered = new Map() // how often each subject was offered
/** What could be talked about while something is made: first what waits for the person, then what was mentioned and not begun. */
export function agenda(but = null) {
  const out = []
  for (const p of P.pieces) if (p !== but && p.state === 'pick' && !p.changing.length) out.push({ key: `pick ${p.id}`, words: `which of the three painted directions for “${p.title}” they like (${p.directions.map((d) => d.name).join(', ')})` })
  for (const p of P.pieces) for (const n of p.next) if (!P.pieces.some((x) => like(x.title, n.title))) out.push({ key: `next ${n.title.toLowerCase()}`, title: n.title, words: `the direction for “${n.title}”, which nobody has begun: ${n.question}` })
  for (const p of P.pieces) if (p !== but && p.state === 'ready' && !p.seen && p.kind === 'page') out.push({ key: `look ${p.id}`, words: `how “${p.title}” feels now that it is built, and whether they want to try it` })
  return out.sort((a, b) => (offered.get(a.key) ?? 0) - (offered.get(b.key) ?? 0))
}
const like = (a, b) => { const x = (s) => s.toLowerCase().replace(/ (page|screen)$/, '').trim(); return x(a) === x(b) }
/** The sentence that keeps things going: what to offer next. */
function onward(but) {
  const [first] = agenda(but)
  if (!first) { open = 'to talk about anything else'; return 'Then ask in the same breath what else is on their mind for this app, or what they would like to think about meanwhile.' }
  offered.set(first.key, (offered.get(first.key) ?? 0) + 1)
  open = `to talk meanwhile about ${first.words}`
  return `Then, in the same breath, offer one thing to talk about meanwhile, as a real question: ${first.words}; or something else, if they prefer. Then wait.`
}
const running = (but) => P.pieces.filter((p) => p !== but && P.busy(p)).map((p) => `“${p.title || p.words}” is ${p.changing.length && p.state !== 'pick' ? 'being changed' : P.BUSY[p.state] ?? 'being changed'}`)

// ---------- speaking ----------
/** `cue` is for her voice; `plain` is what stands on the page when nobody is in a call. */
function answer(plain, cue, id) {
  if (talking()) { told = performance.now(); note(`To say: ${cue}`); tell(cue, id, true) } else { said.push({ who: 'Sophia', text: plain, end: 0 }); io.say(plain) }
}
const still = (ms) => performance.now() - Math.max(lastSound, lastWord) > ms
const news = [] // results that wait for a pause
P.io.news = (p, text, kind = '') => {
  note(`News: ${text}`)
  for (let i = news.length; i--;) if (news[i].p === p) news.splice(i, 1) // only the newest about a piece counts
  news.push({ p, text, kind })
  // What is ready comes to the front only when nothing else is being looked at. Otherwise it waits below, and she mentions it.
  const f = P.focused()
  if ((kind === 'pick' || kind === 'ready') && P.at.view !== 'open' && (!f || (P.busy(f) && !f.versions.length))) P.at.focus = p.id
  P.io.changed()
  if (!talking()) { news.splice(0); io.say(plainOf(p, text, kind)); if (kind === 'explained') tour(p) }
}
const plainOf = (p, text, kind) => (kind === 'painted' ? `Direction ${p.last + 1} of “${p.title}” is painted again with your change.` : kind === 'pick' ? `The three directions for “${p.title}” are here. Which one shall I build?` : kind === 'ready' ? `“${p.title}” is ready. Open it and try it. ${text.includes('not fully there') ? text.slice(text.indexOf('The check says')).replace(' Say so.', '') : ''}` : kind === 'changed' ? text.replace(/^.*What was changed: /, '').replace(/ They asked:.*?”\./, '').replace(' Say so honestly.', '') : kind === 'explained' ? `Here is “${p.title}”.` : text)
/** Tells the results as soon as nobody is speaking. Several at once are told together. */
function pump() {
  if (!talking() || quiet || deciding || touring || !news.length) return
  if (!still(1500) || (performance.now() - told < 5000 && lastSound < told)) return
  const all = news.splice(0)
  const last = all.at(-1)
  if (last.kind === 'explained') { if (all.length > 1) answer('', `Say now, in one or two sentences: ${all.slice(0, -1).map((n) => n.text).join(' ')}`); return tour(last.p) }
  const go = last.kind === 'pick' ? 'Ask which one they like, and say in a few words which one you would take and why.' : last.kind === 'ready' ? 'Say it, and suggest one thing to look at or try on it.' : 'Say it in one sentence.'
  if (last.kind === 'pick') open = `a choice between the paintings for “${last.p.title}”`
  answer('', `${all.map((n) => n.text).join(' ')} Tell them now, short and natural. ${go}${running().length ? ` Still going on: ${running().join('; ')}.` : ''}`)
}
/** When both have gone quiet while work runs or something is open, she takes up the next subject, once. */
let nudged = 0
let touched = 0
for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now() }, { passive: true })
function nudge() {
  if (!talking() || quiet || deciding || touring || news.length || !said.some((l) => l.who === 'Person')) return
  const busy = running()
  if (nudged > lastWord || !still(busy.length ? 14000 : 30000) || performance.now() - touched < 12000 || performance.now() - told < 12000) return
  const [first] = agenda()
  if (!first && !busy.length) return
  nudged = performance.now()
  note('Both are quiet, so she takes up the next subject')
  answer('', `It has been quiet for a moment.${busy.length ? ` Going on: ${busy.join('; ')}.` : ''} Pick up the conversation in one or two natural sentences. ${onward()}`)
}
setInterval(() => { pump(); nudge() }, 300)

/** What stands on the board, for her to know. Only when something changed. */
let knows = ''
export function inform() {
  if (!talking()) return
  const f = P.focused()
  const v = f && P.shown(f)
  const now = [`On the board: ${P.pieces.map((p) => `“${p.title || p.words}” (${P.stateOf(p)})`).join('; ') || 'nothing yet'}.`, f && `They look at “${f.title}”${P.at.view === 'open' ? ', open large' : P.at.view === 'wall' ? ', with all pieces side by side' : ''}.`, f?.lines.length && `Its brief: ${f.lines.map((l) => l.text).join('; ')}.`, v?.parts?.length && `Its parts: ${v.parts.join(', ')}.`, f?.mark && `They marked the part “${f.mark.name}”; “this” means it.`, names().length && `They brought: ${names().join('; ')}.`].filter(Boolean).join(' ')
  if (now === knows) return
  knows = now
  tell(`For you to know, say nothing about it: ${now}`)
}
setInterval(inform, 1200)

// ---------- explaining ----------
let touring = null
let paused = null
/** Leads through an explanation, part by part, with the part she speaks about marked. */
async function tour(p, from = p.told ?? 0) {
  if (!p.says?.length) return
  touring = p
  paused = null
  P.at.focus = p.id
  P.io.changed()
  note(`Explains “${p.title}” from part ${from + 1}`)
  for (let i = from; i < p.says.length; i++) {
    p.lit = p.says[i].part
    p.told = i
    P.io.changed()
    if (talking()) {
      const asked = performance.now()
      told = asked
      tell(`Say now: ${p.says[i].say}`, null, true)
      while (touring === p && !(lastSound > asked + 300 && still(1000)) && performance.now() - asked < 45000 && !(lastSound < asked && performance.now() - asked > 9000)) await wait(100)
    } else { io.say(p.says[i].say); for (let t = 0; t < 1200 + p.says[i].say.length * 45 && touring === p; t += 100) await wait(100) }
    if (touring === p && P.at.focus !== p.id) touring = null
    if (touring !== p) { paused = p; break } // they said something, or stopped it
  }
  if (!paused) p.told = 0
  if (touring === p) touring = null
  p.lit = null
  if (!paused) { open = p.deeper?.length ? `to go deeper into ${p.deeper.join(' or ')}` : ''; p.seen = true }
  P.io.changed()
}
/** Words that were already acted on by a press do not count as a new request. */
export const settled = () => { upTo = said.length }
export const tourOf = () => touring
export const stopTour = () => { touring = null }
export const handleTour = (p) => tour(p, 0)

// ---------- listening ----------
let turn = Promise.resolve()
/** One request at a time, so that each knows what the one before it started. */
export function handle(id = null) {
  deciding++
  const mine = turn.then(() => heard(id)).catch((e) => { note(`Failed: ${e.message}`); answer(`That did not work. ${e.message}`, `That did not work: ${e.message} Say so in one sentence.`, id) }).finally(() => { deciding-- })
  turn = mine
  return mine
}
export function type(text) {
  said.push({ who: 'Person', text, end: 0 })
  lastWord = performance.now()
  touring = null
  if (talking()) tell(`The person wrote this to you: “${text}”. It is being handled; wait for what you are told.`)
  return handle()
}
async function heard(id) {
  // A request can arrive in the middle of a sentence. What comes after the pause for breath belongs to it.
  if (id) for (let i = 0; i < 40 && performance.now() - lastWord < 800; i++) await wait(100)
  const latest = said.slice(upTo).filter((l) => l.who === 'Person').map((l) => l.text.trim()).join(' ').trim()
  if (!latest) { note('Nothing new was said'); return tell('This is already taken care of. If you have just answered, say nothing more.', id) }
  const before = upTo
  upTo = said.length
  quiet = false
  const f = P.focused()
  const d = await ask('decide', {
    conversation: conversation(), latest, view: P.at.view, focus: f && `${f.key} “${f.title}”`, marked: f?.mark?.name, offered: open, told: Boolean(paused),
    pieces: P.pieces.map((p) => ({ key: p.key, title: p.title || p.words, state: P.stateOf(p), kind: p.kind, busy: P.busy(p), versions: p.versions.length, ...(['pick', 'painting', 'stopped'].includes(p.state) && !p.versions.length && p.directions.length && { paintings: p.directions.map((x) => x?.name ?? '') }) })),
  })
  note(`Heard: “${latest}”. Understood: ${d.name}${d.piece ? `, ${d.piece}` : ''}${d.painting ? `, painting ${d.painting.n + 1}` : ''}${d.several ? ', several wishes' : ''} (${d.ms} ms, ${Math.round((d.sure ?? 0) * 100)}%)`)
  if (d.name === 'nothing') { upTo = Math.min(upTo, before); return tell('Nothing was asked yet. If they broke off, wait and listen.', id) }
  if (d.several) {
    const { wishes } = await ask('split', { latest, conversation: conversation() })
    if (wishes.length > 1) {
      const done = []
      for (const w of wishes) { const x = await ask('decide', { conversation: conversation(), latest: w, view: P.at.view, focus: f && `${f.key} “${f.title}”`, marked: f?.mark?.name, pieces: P.pieces.map((p) => ({ key: p.key, title: p.title || p.words, state: P.stateOf(p), kind: p.kind, busy: P.busy(p), versions: p.versions.length, ...(p.state === 'pick' && { paintings: p.directions.map((y) => y?.name ?? '') }) })) }); done.push(await act(x, w)) }
      const cues = done.filter((x) => x?.did)
      open = ''
      return answer(cues.map((x) => x.plain).join(' '), `${cues.map((x) => x.did).join(' ')} Say in one or two natural sentences what you are doing now, all of it. ${onward(null)}`, id)
    }
  }
  const r = await act(d, latest)
  open = ''
  if (r?.did) answer(r.plain, `${r.did} Say that in one natural sentence, as something you are doing right now.${r.waits ? ` ${onward(r.but)}` : ''}`, id)
  else if (r) answer(r.plain, r.cue, id)
}
const pieceOf = (d) => P.pieces.find((p) => p.key === d.piece) ?? P.focused()
/** Does what was asked. Returns what began (`did`), or what she should say (`cue`). */
async function act(d, latest) {
  const p = pieceOf(d)
  const f = P.focused()
  if (d.name === 'make') {
    const base = d.belongs ? (p?.kind === 'page' && p.picked !== null ? p : P.pieces.findLast((x) => x.kind === 'page' && x.picked !== null)) : null
    const { p: made, title } = P.make(latest, { belongs: base })
    if (P.at.view === 'open') io.view('room')
    await Promise.race([title, wait(6000)])
    return { did: `“${made.title || 'The new page'}” has begun: the brief is being written on the board, and then three directions are painted, which takes about half a minute. Nothing can be seen of them yet.`, plain: `I have begun with “${made.title || 'the new page'}”. The brief comes first, then three directions to choose from, in about half a minute.`, waits: true, but: made }
  }
  if (d.name === 'explain') {
    const deeper = paused || f?.kind === 'explain' ? (f?.kind === 'explain' ? f : paused) : null
    const about = p?.kind === 'page' && !deeper ? p : null
    const made = P.explain(latest, { about, deeper: deeper && /deeper|more|further|detail|yes|sure|ok/i.test(latest) ? { title: deeper.deeper?.find((t) => latest.toLowerCase().includes(t.toLowerCase())) ?? deeper.deeper?.[0] ?? latest, said: deeper.says.map((s) => s.say).join(' '), from: deeper.id } : null })
    if (P.at.view === 'open') io.view('room')
    return { did: `You are drawing a page on the board that explains this: ${latest}. It takes about a minute, and then you lead through it.`, plain: 'I am drawing it on the board. It takes about a minute.', waits: true, but: made }
  }
  if (d.name === 'go_on' && paused) { const x = paused; setTimeout(() => tour(x), 60); return null }
  if (d.name === 'wait') { quiet = true; stopTour(); return { cue: 'They want a moment. Say at most “of course”, then be quiet until they speak again.', plain: 'Of course. Take your time.' } }
  if (!p || d.name === 'talk') {
    const busy = running()
    return { cue: `Nothing has to be made for this. Answer yourself in one to three sentences, with an opinion of your own, from what you see on the board and what was said.${busy.length ? ` Going on meanwhile: ${busy.join('; ')}.` : ''} If they told you how something should be that is not begun yet, take it further with one good question, or offer to begin with it.`, plain: 'I answer questions by voice: press “Talk with Sophia”. Or tell me what to make or change.' }
  }
  if (d.name === 'pick') {
    const at = d.painting
    const x = at ? P.pieces.find((y) => y.key === at.piece) : p
    if (!at || !x?.directions[at.n]?.picture64) return { cue: 'It is not clear which painting they choose. Ask for the number in a few words.', plain: 'Which one do you mean, 1, 2 or 3?' }
    choose(x, at.n)
    return { did: `You are building “${x.directions[at.n].name}” for “${x.title}” now, as a page that works. It takes about a minute.`, plain: `I am building “${x.directions[at.n].name}”. It takes about a minute and a half.`, waits: true, but: x }
  }
  if (d.name === 'change') {
    const at = d.painting && P.pieces.find((y) => y.key === d.painting.piece) === p ? d.painting.n : null
    const how = P.change(p, latest, { painting: at })
    if (P.at.view !== 'wall') P.at.focus = p.id
    if (how === 'which') return { cue: 'It is not clear which of the three paintings they mean. Ask for the number in a few words.', plain: 'Which of the three do you mean?' }
    return how === 'waits' ? { did: `“${p.title}” is still ${P.BUSY[p.state] ?? 'being made'}. The change they asked for is noted and is made as soon as the page is there: ${latest}.`, plain: `Noted. I change it as soon as “${p.title}” is there.`, waits: true, but: p }
      : { did: `You are applying the change to ${how === 'painting' ? `a painting of “${p.title}”` : `“${p.title}”`} now: ${latest}. It takes about ${how === 'painting' ? 'twenty' : 'fifteen'} seconds and is not there yet.`, plain: `I am changing “${p.title}” now.`, waits: true, but: p }
  }
  if (d.name === 'repaint') { P.repaint(p, latest); P.at.focus = p.id; return { did: `Three new directions for “${p.title}” are being painted. It takes about half a minute.`, plain: `I am painting three new directions for “${p.title}”.`, waits: true, but: p } }
  if (d.name === 'show') {
    P.at.focus = p.id
    if (d.view === 'wall' || d.view === 'room') io.view(d.view)
    else if (d.view === 'open' && p.versions.length) io.view('open')
    else { if (P.at.view === 'open') io.view('room'); if (d.view === 'before' && p.now > 0) io.compare(p, true); if (d.view === 'paintings') p.paintings = true }
    P.io.changed()
    return { cue: `It is shown now: ${d.view === 'wall' ? 'all pieces side by side' : d.view === 'room' ? 'the whole room' : d.view === 'before' ? (p.now > 0 ? `“${p.title}” before and now, with a slider between them` : `“${p.title}”; it has only one version`) : `“${p.title}”${d.view === 'open' && p.versions.length ? ', large, and they can press things' : ''}`}. Say one short thing you notice, and wait.`, plain: 'Here it is.' }
  }
  if (d.name === 'undo') {
    if (!P.goTo(p, p.now - 1)) return { cue: `“${p.title}” has no earlier version. Say so in a few words.`, plain: 'There is no earlier version.' }
    return { cue: `“${p.title}” is back at version ${p.now + 1}; the later one is kept too. Say so in one short sentence.`, plain: `“${p.title}” is back at version ${p.now + 1}.` }
  }
  if (d.name === 'keep') { p.kept = true; p.seen = true; save(); return { cue: `“${p.title}” is kept, in the folder of this test. Say so in a few words. ${onward(p)}`, plain: `“${p.title}” is kept.` } }
  if (d.name === 'stop') { const x = P.busy(p) ? p : P.pieces.findLast(P.busy) ?? p; stopTour(); P.stop(x); return { cue: `The work on “${x.title}” has stopped, and what was there is kept. Say so in a few words, and ask how to go on.`, plain: `I stopped “${x.title}”.` } }
  return { cue: 'Answer in one or two sentences yourself.', plain: 'Tell me what to make or change.' }
}
/** A painting is chosen, by voice or with a press. */
export function choose(p, n) { P.at.focus = p.id; return P.pick(p, n) }
/** Something the person pressed instead of saying it. She hears about it and goes on from there. */
export function pressed(did, but, waits = true) {
  note(`Pressed: ${did}`)
  if (talking()) answer('', `${did} Say that in one natural sentence, as something you are doing right now.${waits ? ` ${onward(but)}` : ''}`)
}

// ---------- the call ----------
export const save = () => ask('keep', { ...P.keepable(), said, log }).catch((e) => note(`Not kept: ${e.message}`))
const on = {
  note,
  state: (s) => io.state(s),
  joined() {
    knows = ''
    inform()
    told = performance.now()
    tell(P.pieces.length ? 'Welcome them back in one short sentence, name what stands on the board, and take up what is open.' : 'Greet them in one warm, short sentence and ask openly what the two of you should work on today. Name no examples.', null, true)
  },
  task(id) { note('She handed over a request'); handle(id) },
  words(who, e) {
    lastSound = performance.now()
    if (who === 'Person') { lastWord = lastSound; if (touring && !/^\W*((m+h*m*|uh-?huh|ah+|oh+|yes|yeah|ok|okay|right|sure|wow|nice|cool|sì|ja)\W*)*$/i.test(e.delta)) touring = null }
    const last = said.at(-1)
    // Words after a request that was already acted on are a line of their own, or they would never be read.
    if (last?.who === who && said.length > upTo && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
    else said.push({ who, text: e.delta, end: e.end_ms })
    io.say(said.at(-1).text.trim(), who)
  },
  ended(why) { touring = null; io.state('off', why); note('The call ended'); if (said.length) save() },
}
export async function call() { if (calling()) return end(on); await start(on, io.eye) }
/** Hears whether sound is really coming out, because words can arrive before they are spoken. */
const sound = document.getElementById('sound')
sound?.addEventListener('playing', () => {
  const ctx = new AudioContext()
  const meter = ctx.createAnalyser()
  ctx.createMediaStreamSource(sound.srcObject).connect(meter)
  const data = new Float32Array(meter.fftSize)
  const t = setInterval(() => {
    if (!calling()) { clearInterval(t); ctx.close(); return }
    meter.getFloatTimeDomainData(data)
    if (data.some((v) => Math.abs(v) > 0.01)) { lastSound = performance.now(); io.speaking?.() }
  }, 60)
})
export const inside = { on, said, log, news, get touring() { return touring }, get deciding() { return deciding }, get open() { return open } }
