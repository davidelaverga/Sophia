// How Sophia listens, acts and keeps the conversation going. Fixed rules decide when she speaks; what she says stays her own.
import { calling, end, start, steer, talking, tell } from '/call.js'
import * as P from '/pieces.js'
import * as B from '/brought.js'
import * as T from '/tell.js'
import { ask } from '/ui.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export const io = { say() {}, state() {}, view() {}, compare() {}, eye: null }
export const said = [] // the conversation: who, text, end; `done` once a line was acted on
export const log = []
const began = performance.now()
export const note = (what) => { log.push({ s: Math.round((performance.now() - began) / 100) / 10, what }) }
let lastSound = -1e9
let lastWord = -1e9
let voiced = '' // everything she has said, as it was heard
let told = -1e9 // when she was last asked to say something
let quiet = false // the person asked for a moment of quiet
let open = '' // what she offered or asked last
let deciding = 0
export const conversation = () => said.slice(-18).map((l) => `${l.who}: ${l.text.trim()}`).join('\n')
Object.assign(P.io, { note, conversation })

// ---------- what is open ----------
const offered = new Map() // how often each subject was offered
const count = (key) => { offered.set(key, (offered.get(key) ?? 0) + 1) }
/** What could be talked about while something is made: what waits for the person, then what was mentioned and not begun. */
export function agenda(but = null) {
  const out = []
  for (const p of P.pieces) if (p !== but && p.state === 'pick' && !p.settled && !p.changing.length) out.push({ key: `pick ${p.id}`, waits: true, words: `which of the three painted directions for “${p.title}” they like (${p.directions.map((d) => d.name).join(', ')})` })
  for (const p of P.pieces) for (const n of p.next) if (!P.pieces.some((x) => like(x.title, n.title)) && !out.some((x) => x.title && like(x.title, n.title))) out.push({ key: `next ${n.title.toLowerCase()}`, title: n.title, words: `the direction for “${n.title}”, which nobody has begun: ${n.question}` })
  for (const p of P.pieces) if (p !== but && p.state === 'ready' && !p.seen && p.kind === 'page') out.push({ key: `look ${p.id}`, waits: true, words: `how “${p.title}” feels now that it is built, and whether they want to try it` })
  return out
}
const like = (a, b) => { const x = (s) => s.toLowerCase().replace(/ (page|screen)$/, '').trim(); return x(a) === x(b) }
/** The sentence that keeps things going. Each subject is offered once; a choice that waits is not pushed right after a new wish. */
function onward(but) {
  const first = agenda(but).find((a) => !a.waits && !offered.get(a.key))
  if (!first) { open = ''; return 'If you have one real question about what is being made, ask it; otherwise leave room for them.' }
  count(first.key)
  open = `to talk meanwhile about ${first.words}`
  return `Then, in the same breath, offer one thing to talk about meanwhile, as a real question: ${first.words}; or something else, if they prefer. Then wait.`
}
const doing = (p) => `“${p.title || p.words.slice(0, 80)}”: ${p.state === 'reading' || p.reading ? p.reading ?? P.BUSY.reading : p.changing.length && p.state !== 'pick' ? 'being changed' : P.BUSY[p.state] ?? 'being changed'}, since ${P.since(p)} seconds`
const running = (but) => P.pieces.filter((p) => p !== but && P.busy(p)).map(doing)

// ---------- speaking ----------
/** `cue` is for her voice; `plain` is what stands on the page when nobody is in a call. */
function answer(plain, cue, id) {
  if (talking()) { told = performance.now(); note(`To say: ${cue}`); tell(cue, id, true) } else if (plain) { said.push({ who: 'Sophia', text: plain, end: 0 }); io.say(plain) }
}
const still = (ms) => performance.now() - Math.max(lastSound, lastWord) > ms
const news = [] // results that wait for a pause
P.io.news = (p, text, kind = '') => {
  note(`News: ${text}`)
  for (let i = news.length; i--;) if (p && news[i].p === p) news.splice(i, 1) // only the newest about a piece counts
  news.push({ p, text, kind })
  P.io.changed()
  if (!talking()) { news.splice(0); io.say(plainOf(p, text, kind)) }
}
const shown = (p) => P.at.focus === p.id || P.at.view === 'wall'
const plainOf = (p, text, kind) => (kind === 'painted' ? `“${p.title}” is painted again with your change.${/check says/.test(text) ? ` ${text.slice(text.indexOf('But a check')).replace('But a check', 'A check').replace(/ Say so honestly.*/, '')}` : ''}` : kind === 'pick' ? `The three directions for “${p.title}” are here. ${p.kind === 'picture' ? 'Which one do you take?' : 'Which one shall I build?'}` : kind === 'ready' ? `“${p.title}” is ready. Open it and try it. ${text.includes('not fully there') ? text.slice(text.indexOf('The check says')).replace(' Say so.', '') : ''}` : kind === 'changed' ? text.replace(/^.*What was changed: /, '').replace(/ They asked:.*?”\./, '').replace(' Say so honestly.', '') : kind === 'explained' ? `The explanation “${p.title}” is ready. Ask for it when you like.` : text)
/** What is still worth telling: a choice that was made meanwhile, or an explanation that they have already gone to, is not. */
const fresh = (n) => !(n.kind === 'pick' && (n.p.state !== 'pick' || n.p.settled)) && !(n.kind === 'explained' && (shown(n.p) || !T.know(n.p)?.untold)) && !(n.p && !P.pieces.includes(n.p))
/** Tells the results as soon as nobody is speaking. Several at once are told together. */
function pump() {
  if (!talking() || quiet || deciding || T.telling() || !news.length) return
  if (!still(1500) || (performance.now() - told < 5000 && lastSound < told)) return
  const all = news.splice(0).filter(fresh)
  if (!all.length) return
  const last = all.at(-1)
  for (const n of all) if (n.kind === 'pick') count(`pick ${n.p.id}`)
  const aside = last.p && !shown(last.p) ? ` They look at something else right now, and it stays in front: only mention it, and offer to show “${last.p.title}”.` : ''
  const go = last.kind === 'said' ? '' : last.kind === 'pick' ? (aside || 'Ask which one they like, and say in a few words which one you would take and why.') : last.kind === 'ready' ? (aside || 'Say it, and suggest one thing to look at or try on it.') : last.kind === 'explained' ? 'Say that it is ready, and ask whether to go there now.' : aside || 'Say it in one sentence.'
  if (last.kind === 'pick') open = `a choice between the paintings for “${last.p.title}”`
  if (last.kind === 'explained') open = `to go to the explanation “${last.p.title}”, which is on the board`
  answer('', `${all.map((n) => n.text).join(' ')}${last.kind === 'said' ? '' : ' Tell them now, short and natural.'} ${go}`)
}
/** When both have gone quiet while something is open, she takes up a subject, once. Someone who looks or reads is left alone. */
let nudged = 0
let touched = 0
for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now() }, { passive: true })
function nudge() {
  if (!talking() || quiet || deciding || T.telling() || T.stopped() || wanted || news.length || !said.some((l) => l.who === 'Person')) return
  if (nudged > lastWord || !still(running().length ? 18000 : 40000) || performance.now() - touched < 12000 || performance.now() - told < 15000) return
  const first = agenda().find((a) => !offered.get(a.key)) ?? agenda().find((a) => a.waits && shown(P.find(a.key.split(' ')[1])) && offered.get(a.key) < 2)
  if (!first) return
  nudged = performance.now()
  count(first.key)
  open = `to talk about ${first.words}`
  note('Both are quiet, so she takes up a subject')
  answer('', `It has been quiet for a while.${running().length ? ` Going on: ${running().join('; ')}.` : ''} Pick up the conversation in one natural sentence, about ${first.words}. Then wait.`)
}
setInterval(() => { pump(); nudge() }, 300)

/** What was really opened and read so far. She may only speak of these as read. */
const reads = [] // question, titles
P.io.known = (p, r) => { if (r.read.length) reads.push({ p, for: r.question ?? p?.words.slice(0, 60), titles: r.read.map((x) => x.title) }) }
const honest = () => `${reads.length ? `Really opened and read so far: ${reads.slice(-4).map((r) => `for “${r.p?.title || r.for}”: ${r.titles.join(', ')}`).join('; ')}.` : 'Nothing was opened or read for them so far: no link, no document, no code, no website.'}${B.names().length ? ` They brought: ${B.names().join('; ')}.` : ' They brought no link and no file.'}`
/** What stands on the board, for her to know. Only when something changed. */
let knows = ''
export function inform() {
  if (!talking()) return
  const f = P.focused()
  const v = f && P.shown(f)
  const now = [`On the board: ${P.pieces.map((p) => `“${p.title || p.words.slice(0, 80)}” (${P.stateOf(p)})`).join('; ') || 'nothing yet'}.`, f && `They look at “${f.title || f.words.slice(0, 80)}”${P.at.view === 'open' ? ', large' : P.at.view === 'wall' ? ', with all pieces side by side' : ''}.`, f?.lines.length && `Its brief: ${f.lines.map((l) => l.text).join('; ')}.`, v?.parts?.length && `Its parts: ${v.parts.join(', ')}.`, f?.mark && `They marked the part “${f.mark.name}”; “this” means it.`, honest()].filter(Boolean).join(' ')
  if (now === knows) return
  knows = now
  tell(`For you to know, say nothing about it: ${now}`)
}
setInterval(inform, 1200)

// ---------- explanations ----------
Object.assign(T.io, {
  note, talking, tell: (text, id, aloud) => { if (aloud) told = performance.now(); tell(text, id, aloud) }, steer, conversation, changed: () => P.io.changed(),
  deciding: () => deciding > 0 || Boolean(quiet && !T.telling()), on: (piece) => P.at.focus === piece.id && P.at.view !== 'wall', print: (t) => io.say(t),
  sound: () => ({ last: lastSound, word: lastWord }), voiced: () => voiced, spoke: (text) => said.push({ who: 'Sophia', text, end: 0 }),
  asked: (text) => type(text), want: (piece, part) => deeper(P.find(piece.id), part, true),
  ended: (piece, offer) => { open = offer; const p = P.find(piece.id); if (p) p.seen = true },
})
function deeper(p, part, pressed = false) {
  if (T.know(p)?.writing || !P.deeper(p, part)) { answer('This page is still being written. The next part can follow after it.', 'This explanation is still being written. Say so in one sentence, and that the next part can follow after it.'); return false }
  if (pressed) { settled(); said.push({ who: 'Person', text: `Go deeper: ${part.title}`, end: 0, done: true, typed: true }); answer('', `They pressed “Go deeper: ${part.title}”. ${goes(p)} Say in a few words that you go into it. Then wait for your lines.`) }
  return true
}
const goes = (p) => (p.reads ? 'You read up on this part first, then its page is written, and you lead through it. That takes about half a minute.' : 'Its page is being written, and in about fifteen seconds you begin to lead through it.')

// ---------- listening ----------
let turn = Promise.resolve()
/** One request at a time, so that each knows what the one before it started. */
export function handle(id = null, words = null) {
  deciding++
  const mine = turn.then(() => heard(id, words)).catch((e) => { note(`Failed: ${e.message}`); answer(`That did not work. ${e.message}`, `That did not work: ${e.message} Say so in one sentence.`, id) }).finally(() => { deciding-- })
  turn = mine
  return mine
}
/** Something written. It is a request of its own and never breaks into a sentence that is being spoken. Links in it are opened. */
export function type(text) {
  const { refs, words } = B.links(text)
  if (refs.length) note(`Brought a link: ${refs.map((r) => r.name).join(', ')}`)
  const left = words.replace(/[\s.,:;]+/g, ' ').trim()
  if (refs.length && left.split(' ').length < 3) { said.push({ who: 'Person', text: `(brings the link ${refs.map((r) => r.name).join(', ')})`, end: 0, done: true, typed: true }); return }
  const line = { who: 'Person', text: refs.length ? `${words} (${refs.map((r) => r.name).join(', ')})` : words, end: 0, done: true, typed: true }
  said.push(line)
  T.interrupt()
  if (talking()) tell(`The person wrote this to you: “${line.text}”. It is being handled; wait for what you are told.`)
  return handle(null, line.text)
}
const long = (t) => t.trim().split(/\s+/).length > 7
/** The person's last words: back to the last thing Sophia really answered. What she has answered herself is only context. */
export function request() {
  const lines = said.filter((l) => !l.typed)
  const out = []
  let later = null
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]
    if (l.who === 'Person') {
      if (l.done || (later && later.over && later.start - l.end > 4000)) break
      out.unshift(l)
      later = { start: l.start ?? 0, over: false }
    } else if (later && long(l.text)) later.over = true
  }
  return out
}
/** What the decision has to know. */
function state(latest) {
  const f = P.focused()
  const k = f?.kind === 'explain' ? T.know(f) : null
  const topic = k ?? T.know(P.pieces.findLast((p) => p.kind === 'explain') ?? {})
  return {
    conversation: conversation(), latest, view: P.at.view, focus: f && `${f.key} “${f.title || f.words.slice(0, 80)}”`, marked: f?.mark?.name, offered: open, told: T.stopped(), brought: B.names(), running: running().join('; '),
    recent: P.recent, left: topic?.left ?? [], controls: k?.controls ?? {},
    pieces: P.pieces.map((p) => ({ key: p.key, title: p.title || p.words.slice(0, 80), state: P.stateOf(p), kind: p.kind, busy: P.busy(p), versions: p.kind !== 'explain' && ['pick', 'painting'].includes(p.state) ? 1 + Math.max(0, ...p.directions.map((x) => x?.before?.length ?? 0)) : p.versions.length, ...(['pick', 'painting', 'stopped'].includes(p.state) && !p.versions.length && p.directions.length && { paintings: p.directions.map((x) => x?.name ?? '') }) })),
  }
}
async function heard(id, words) {
  // A request can arrive in the middle of a sentence. What comes after the pause for breath belongs to it.
  if (id) for (let i = 0; i < 40 && performance.now() - lastWord < 800; i++) await wait(100)
  const mine = words === null ? request() : []
  const latest = (words ?? mine.map((l) => l.text.trim()).join(' ')).trim()
  if (!latest) { note('Nothing new was said'); return tell('This is already taken care of. If you were given a line, say it. Otherwise say nothing more.', id) }
  for (const l of mine) l.done = true
  quiet = false
  T.wake()
  const d = await ask('decide', state(latest)).catch((e) => { for (const l of mine) l.done = false; throw e })
  note(`Heard: “${latest}”. Understood: ${d.name}${d.piece ? `, ${d.piece}` : ''}${d.painting ? `, painting ${d.painting.n + 1}` : ''}${d.several ? ', several wishes' : ''}${d.needs ? ', needs a source' : ''}${d.uses ? ', uses what was brought' : ''}${d.research ? ', research' : ''} (${d.ms} ms, ${Math.round((d.sure ?? 0) * 100)}%)`)
  if (d.name === 'nothing') { for (const l of mine) l.done = false; if (!talking()) answer('Tell me a little more.', ''); return tell('Nothing was asked yet. If they broke off, wait and listen. If you were explaining, your next line follows.', id) }
  if (d.several) {
    const { wishes } = await ask('split', { latest, conversation: conversation() })
    if (wishes.length > 1) {
      const done = []
      for (const w of wishes) done.push(await act(await ask('decide', state(w)), w))
      const does = done.filter((x) => x?.did)
      open = ''
      if (does.length) return answer(does.map((x) => x.plain).join(' '), `${does.map((x) => x.did).join(' ')} ${done.filter((x) => x?.cue).map((x) => x.cue).join(' ')} Say in one or two natural sentences what you are doing now, all of it. ${onward(null)}`, id)
      const one = done.find((x) => x?.cue)
      if (one) return answer(one.plain, one.cue, id)
      return tell('It is done; your lines follow.', id)
    }
  }
  open = ''
  const r = await act(d, latest)
  if (r?.did) answer(r.plain, `${r.did} Say that in one natural sentence, as something you are doing right now.${r.waits ? ` ${onward(r.but)}` : ''}`, id)
  else if (r) answer(r.plain, r.cue, id)
  else tell('It is done; your lines follow. Say nothing else.', id)
}

// ---------- what has to be read first ----------
let wanted = null // a request that waits for the link or the file it speaks of
B.io.arrived = (r) => {
  P.io.changed()
  inform()
  if (r.state === 'reading') return
  if (wanted && r.state === 'ready') {
    const w = wanted
    wanted = null
    B.enough()
    note(`“${r.name}” is there, so the request goes on: ${w.latest}`)
    deciding++
    turn = turn.then(() => act({ ...w.d, needs: false, uses: true }, w.latest)).then((x) => { if (x) answer(x.plain, `“${r.name}” is open now. ${x.did ? `${x.did} Say in one natural sentence that you have it and what you do with it now.` : x.cue}`) }).catch((e) => answer(`That did not work. ${e.message}`, `That did not work: ${e.message} Say so in one sentence.`)).finally(() => { deciding-- })
    return
  }
  if (r.state === 'error') return P.io.news(null, `They brought “${r.name}”, but it could not be opened: ${r.error} Say so in one sentence, and what they can do instead.`, talking() ? 'said' : '')
  if (P.pieces.some((p) => P.busy(p) && p.reads?.uses)) return // it was waited for, and what is being made says so
  if (talking()) P.io.news(null, `They brought “${r.name}”${r.is ? `, ${r.is}` : ''}. It is open and you can use it from now on. Say in one short sentence that you have it. If it is not clear from the conversation what for, ask what you should take from it.`, 'said')
}
/** Looks something up for an answer that is spoken. The answer comes as soon as it was read. */
function lookUp(d, latest) {
  const what = d.uses ? 'what they brought' : 'the web'
  P.study(latest, { uses: d.uses, web: d.research && !d.uses, short: true }).then((r) => {
    if (!r) return P.io.news(null, 'Nothing could be opened for their question. Say so plainly, and ask them to paste the link or attach the file.', 'said')
    P.io.known(null, { ...r, question: latest.slice(0, 80) })
    if (!talking()) { said.push({ who: 'Sophia', text: r.notes, end: 0 }); return io.say(`${r.notes} Read: ${r.read.map((x) => x.title).join(', ') || 'nothing that helped'}.`) }
    P.io.news(null, `Now you have read ${r.read.map((x) => x.title).join(', ') || 'what was there, and nothing helped'}. They asked: “${latest.slice(0, 300)}”. What stands there: ${r.notes.slice(0, 1200)} Answer their question now from this, in two to four sentences, and name in passing where it stands.`, 'said')
  }, (e) => P.io.news(null, `Looking it up did not work: ${e.message} Say so.`, talking() ? 'said' : ''))
  return { did: `You are opening ${what} now to answer this. The answer follows in about ten seconds; you do not know it yet.`, plain: 'I am looking that up, one moment.' }
}

// ---------- acting ----------
const pieceOf = (d) => P.pieces.find((p) => p.key === d.piece) ?? P.focused()
/** Brings a piece to the front. An explanation is looked at large, everything else on the board. */
function front(p, view = p.kind === 'explain' ? 'open' : 'room') { P.at.focus = p.id; io.view(view); P.io.changed() }
/** Does what was asked. Returns what began (`did`), or what she should say (`cue`), or nothing when her lines follow by themselves. */
async function act(d, latest) {
  const p = pieceOf(d)
  const f = P.focused()
  if (d.needs && !(await Promise.race([B.readable(), wait(200)]))?.length && !B.all.some((r) => r.state === 'reading') && ['make', 'explain', 'talk', 'go_deeper', 'repaint', 'ask_back', 'still_coming'].includes(d.name)) {
    wanted = { d: d.name === 'ask_back' || d.name === 'still_coming' ? { ...d, name: 'talk' } : d, latest }
    B.want('Paste the link or attach the file here, and Sophia reads it for her answer.')
    return { cue: 'To answer this you have to read something of theirs that you do not have yet. Nothing was started. Ask them in one friendly sentence to paste the link or attach the file; the place for it is open on the right. Say that you go on as soon as it is there.', plain: 'I need to read that first. Paste the link or attach the file on the right, and I go on as soon as it is there.' }
  }
  const reads = d.uses || d.research ? { uses: d.uses, web: d.research && !(d.uses && d.name !== 'make'), depth: d.depth } : null
  if (d.name === 'ask_back') return { cue: 'It is still open what they want to have. Nothing was started. Ask one short, natural question about it: what it is for, or what it should do for the people who use it. Do not suggest a subject, and do not list what you can do.', plain: 'Gladly. What is it for, and who will use it?' }
  if (d.name === 'make') {
    const at = d.painting && P.pieces.find((x) => x.key === d.painting.piece)
    const from = d.belongs && at?.directions[d.painting.n]?.picture64 ? d.painting.n : null
    const base = d.belongs ? (from !== null ? at : p?.kind === 'page' && p.picked !== null ? p : P.pieces.findLast((x) => x.kind === 'page' && x.picked !== null)) : null
    if (from !== null) at.settled = true // they go on from this one, so the choice is no longer open
    const { p: made, title } = P.make(latest, { belongs: base, from, reads })
    io.view('room')
    if (!reads) await Promise.race([title, wait(6000)])
    const on = from !== null ? ` It goes on from the painting “${at.directions[from].name}”.` : ''
    return { did: `${reads ? `You are reading ${reads.uses ? 'what they brought' : 'up on it on the web'} first; that takes about twenty seconds. After that` : `“${made.title || 'The new piece'}” has begun:`} the brief is written on the board and three directions are painted, which takes about half a minute.${on} Nothing can be seen of them yet.`, plain: reads ? 'I read up on it first. Then the brief comes, and three directions to choose from.' : `I have begun with “${made.title || 'the new piece'}”. The brief comes first, then three directions to choose from, in about half a minute.`, waits: true, but: made }
  }
  if (d.name === 'explain') {
    const about = !reads && p && p.kind !== 'explain' && p === f ? p : null
    const made = P.explain(latest, { about, depth: d.depth, reads })
    front(made)
    return { did: `${reads ? `You are reading ${reads.uses ? 'what they brought' : 'up on it on the web'} for this first, about twenty seconds. Then a` : 'A'} page is being written on the board that explains it: first the overview, then part by part if they like. You lead through it as soon as its first part is there; until then you do not know what stands in it.`, plain: reads ? 'I read up on it first, then I put it on the board.' : 'I am putting it on the board. The first part comes in a few seconds.', but: made }
  }
  if (d.name === 'go_deeper') {
    const x = p?.kind === 'explain' ? p : P.pieces.findLast((y) => y.kind === 'explain')
    const k = T.know(x)
    const part = d.part === null ? { title: latest.slice(0, 60), about: latest } : k.left[d.part] ?? k.left[0]
    front(x)
    if (!deeper(x, part)) return null
    return { did: `You go into “${part.title}” now. ${goes(x)}`, plain: `I go into “${part.title}”.` }
  }
  if (d.name === 'move_control' && f?.kind === 'explain') { T.move(f, d.set); return { cue: 'The control has moved. Look at the page and say in one or two sentences what is seen now and why.', plain: 'There, have a look.' } }
  if (d.name === 'tell_again' && p?.kind === 'explain') { front(p); T.retell(p); return talking() ? null : { plain: `Once more, “${p.title}”.`, cue: '' } }
  if (d.name === 'go_on') { const x = f?.kind === 'explain' ? f : P.pieces.findLast((y) => y.kind === 'explain'); if (x) { front(x); if (T.goOn(x)) return null } return { cue: 'Everything on this page has been said. Say so in a few words and ask what they would like next.', plain: 'That was everything on this page.' } }
  if (d.name === 'wait') { quiet = true; T.hush(); return { cue: 'They want a moment. Say at most “of course”, then be quiet until they speak again.', plain: 'Of course. Take your time.' } }
  if (d.name === 'still_coming') {
    const busy = running()
    return { cue: busy.length ? `Being made right now: ${busy.join('; ')}. Tell them how far it is, in one or two sentences.` : `Nothing is being made right now.${P.pieces.length ? ` What was made last is finished: “${P.pieces.at(-1).title}” (${P.stateOf(P.pieces.at(-1))})${P.pieces.at(-1) === f ? ', and it is in front of them' : ', and it is on the board'}. If they mean this, say that it is there.` : ''} If they expected something else, say plainly that it was not begun, and ask whether to begin with it now.`, plain: busy.length ? `Being made: ${busy.join('; ')}.` : P.pieces.length ? `“${P.pieces.at(-1).title}” is finished and on the board. Nothing else is being made right now.` : 'Nothing is being made right now. Tell me what to begin with.' }
  }
  if (!p || d.name === 'talk') {
    if (d.uses || d.research) return lookUp(d, latest)
    const busy = running()
    const k = f?.kind === 'explain' ? T.know(f) : null
    const ex = P.pieces.filter((x) => x.kind === 'explain').map((x) => `“${x.title}” explains: ${(T.know(x)?.words ?? '').slice(0, 300)}${x.read?.length ? ` It rests on ${x.read.map((y) => y.title).slice(0, 6).join(', ')}` : ' It rests on general knowledge; no code, link or document was read for it'}`)
    return { cue: `Nothing was started by this, so do not say that you begin with anything. Answer yourself in one to three sentences, with an opinion of your own, from what you see on the board and what was said. ${honest()}${f && !k && f.directions.length ? ` The painted directions of “${f.title}”: ${f.directions.map((x, i) => `${i + 1} “${x.name}”: ${x.idea}`).join(' ')}` : ''}${ex.length && !k ? ` ${ex.join(' ')}.` : ''}${busy.length ? ` Going on meanwhile: ${busy.join('; ')}.` : ''}${k?.view ? ` ${k.view} If they say “this” or “here”, they mean that.` : ''}${k?.notes ? ` What was read for this page: ${k.notes.slice(0, 500)}` : ''} If they told you how something should be that is not begun yet, take it further with one good question, or offer to begin with it.`, plain: 'I answer questions by voice: press “Talk with Sophia”. Or tell me what to make, explain or change.' }
  }
  if (d.name === 'pick') {
    const at = d.painting
    const x = at ? P.pieces.find((y) => y.key === at.piece) : p
    if (!at || !x?.directions[at.n]?.picture64) return { cue: 'It is not clear which painting they choose. Ask for the number in a few words.', plain: 'Which one do you mean, 1, 2 or 3?' }
    front(x)
    choose(x, at.n)
    return chosen(x, at.n)
  }
  if (d.name === 'change') {
    front(p, P.at.view === 'wall' ? 'wall' : P.at.view === 'open' && p === f ? 'open' : undefined)
    if (p.kind === 'explain') {
      if (!T.know(p)?.pages.some((x) => x.code)) return { cue: `“${p.title || 'The explanation'}” is still being written, so nothing was changed yet. Say so in one sentence.`, plain: 'It is still being written.' }
      P.rewrite(p, latest)
      return { did: `The change to the explanation “${p.title}” has started: ${latest}. It is not on the page yet; your lines about it follow. Do not say that it is there.`, plain: 'I am changing it.' }
    }
    const at = d.painting && P.pieces.find((y) => y.key === d.painting.piece) === p ? d.painting.n : null
    const how = P.change(p, latest, { painting: at })
    if (how === 'which') return { cue: 'It is not clear which of the three paintings they mean. Ask for the number in a few words.', plain: 'Which of the three do you mean?' }
    return how === 'waits' ? { did: `“${p.title}” is still ${P.BUSY[p.state] ?? 'being made'}. The change they asked for is noted and is made as soon as it is there: ${latest}.`, plain: `Noted. I change it as soon as “${p.title}” is there.`, waits: true, but: p }
      : { did: `You are applying the change to ${how === 'painting' ? `a painting of “${p.title}”` : `“${p.title}”`} now: ${latest}. It takes about ${how === 'painting' || p.kind === 'picture' ? 'thirty' : 'fifteen'} seconds and is not there yet.${how === 'painting' || p.kind === 'picture' ? ' Only this part is painted again, everything else stays.' : ''}`, plain: `I am changing “${p.title}” now.`, waits: true, but: p }
  }
  if (d.name === 'repaint') {
    front(p)
    P.repaint(p, latest, { reads })
    return { did: `${reads ? 'You are reading up on it first, about twenty seconds. Then three' : 'Three'} new directions for “${p.title}” are being painted. That takes about half a minute.`, plain: `${reads ? 'I read up on it first, then I paint' : 'I am painting'} three new directions for “${p.title}”.`, waits: true, but: p }
  }
  if (d.name === 'show') return show(p, d)
  if (d.name === 'undo') {
    if (['pick', 'painting'].includes(p.state)) { const n = P.unpaint(p); return n === null ? { cue: 'Nothing was changed in these paintings. Say so in a few words.', plain: 'Nothing was changed there.' } : { cue: `Painting ${n + 1} of “${p.title}” is as it was before the last change. Say so in one short sentence.`, plain: `Painting ${n + 1} is as it was.` } }
    if (!P.goTo(p, p.now - 1)) return { cue: `“${p.title}” has no earlier version. Say so in a few words.`, plain: 'There is no earlier version.' }
    return { cue: `“${p.title}” is back at version ${p.now + 1}; the later one is kept too. Say so in one short sentence.`, plain: `“${p.title}” is back at version ${p.now + 1}.` }
  }
  if (d.name === 'keep') { p.kept = true; p.seen = true; save(); return { cue: `“${p.title}” is kept, in the folder of this test. Say so in a few words.`, plain: `“${p.title}” is kept.` } }
  if (d.name === 'stop') { const x = P.busy(p) ? p : P.pieces.findLast(P.busy) ?? p; P.stop(x); return { cue: `The work on “${x.title || x.words.slice(0, 60)}” has stopped, and what was there is kept. Say so in a few words, and ask how to go on.`, plain: `I stopped “${x.title || x.words.slice(0, 60)}”.` } }
  return { cue: 'Answer in one or two sentences yourself. Nothing was started.', plain: 'Tell me what to make or change.' }
}
/** Shows what is there. Nothing is made again for it. */
function show(p, d) {
  if (p.kind === 'explain' && !['wall', 'room'].includes(d.view)) {
    const k = T.know(p)
    const at = T.where(p)
    front(p)
    if (!k?.pages.some((x) => x.code)) return { cue: `“${p.title || p.words.slice(0, 80)}” is in front again. It is not there yet: ${p.reading ?? 'its page is being written'}, since ${P.since(p)} seconds. Say so in one sentence; you lead through it as soon as its first part is there.`, plain: 'Here it is. It is still being written.' }
    if (k.untold) { T.goOn(p); return talking() ? null : { plain: 'Here it is.', cue: '' } }
    if (at) { T.hold(p); open = 'to go on with the explanation where the two of you had stopped'; return { cue: `The same explanation “${p.title}” is in front again, nothing was drawn anew. You had stopped in the middle, before this: “${at.line}”. Say in one short sentence where you were, and ask whether to go on.`, plain: 'Here it is. We stopped in the middle. Shall I go on?' } }
    T.hold(p)
    open = k.left.length ? `to go deeper into “${k.left[0].title}”, or to go through the explanation once more` : 'to go through the explanation once more'
    return { cue: `The same explanation “${p.title}” is in front again, nothing was drawn anew. All of it was explained. Say in one short sentence that it is there, and ask what they want to look at${k.left.length ? `, or whether to go deeper into “${k.left[0].title}”` : ''}.`, plain: 'Here it is.' }
  }
  P.at.focus = p.id
  const wide = d.view === 'open' && (p.versions.length || p.kind === 'explain')
  io.view(d.view === 'wall' ? 'wall' : wide ? 'open' : 'room')
  if (d.view === 'before' && p.now > 0) io.compare(p, true)
  p.paintings = d.view === 'paintings' && p.versions.length > 0
  if (d.view === 'open' && !wide && d.painting && p.directions[d.painting.n]?.picture64) { io.painting(p, d.painting.n); return { cue: `The painting “${p.directions[d.painting.n].name}” is large now. Say one short thing you notice, and wait.`, plain: 'Here it is.' } }
  P.io.changed()
  if (p.state === 'pick') count(`pick ${p.id}`)
  const what = d.view === 'wall' ? 'all pieces side by side' : d.view === 'room' ? 'the whole room' : d.view === 'before' ? (p.now > 0 ? `“${p.title}” before and now, with a slider between them` : `“${p.title}”; it has only one version`) : `“${p.title || p.words.slice(0, 80)}”${wide ? ', large, and they can press things' : ''}`
  return { cue: `In front of them now: ${what}. ${P.busy(p) ? `It is not finished: ${doing(p)}. Say what can be seen already and what is still coming.` : p.state === 'pick' ? `Its three paintings are all there: ${p.directions.map((x, i) => `${i + 1} “${x.name}”`).join(', ')}. Say that they are there, and one short thing you notice.` : 'Say one short thing you notice.'} Then wait and let them look. Do not press them to choose.`, plain: 'Here it is.' }
}
const chosen = (x, n) => (x.kind === 'picture' ? { cue: `“${x.directions[n].name}” is chosen for “${x.title}”. Say so warmly in one sentence, and ask whether something in it should be different.`, plain: `“${x.directions[n].name}” it is. Say what should be different, or keep it.` } : { did: `You are building “${x.directions[n].name}” for “${x.title}” now, as a page that works. It takes about a minute.`, plain: `I am building “${x.directions[n].name}”. It takes about a minute.`, waits: true, but: x })
/** A painting is chosen, by voice or with a press. */
export function choose(p, n) { P.at.focus = p.id; return P.pick(p, n) }
export function chose(p, n) { const r = chosen(p, n); settled(); note(`Pressed: chose painting ${n + 1} of “${p.title}”`); if (r.did) answer(r.plain, `They pressed it: ${r.did} Say that in one natural sentence.${r.waits ? ` ${onward(p)}` : ''}`); else answer(r.plain, r.cue) }
/** Something the person pressed instead of saying it. She hears about it and goes on from there. */
export function pressed(did, but, waits = true) {
  note(`Pressed: ${did}`)
  if (talking()) answer('', `${did} Say that in one natural sentence, as something you are doing right now.${waits ? ` ${onward(but)}` : ''}`)
}
/** They went to a piece by hand. An explanation goes on where it was; everything else is left to them. */
export function went(p) {
  if (p.kind !== 'explain') { front(p); return }
  front(p)
  const k = T.know(p)
  if (T.where(p) || k?.untold) T.goOn(p)
}
/** Words that were already acted on by a press do not count as a new request. */
export const settled = () => { for (const l of said) l.done = true }

// ---------- the call ----------
export const save = () => ask('keep', { ...P.keepable(), said, log, reads, brought: B.all.map(({ kind, name, state, error, is, link }) => ({ kind, name, state, error, is, link })) }).catch((e) => note(`Not kept: ${e.message}`))
const on = {
  note,
  state: (s) => io.state(s),
  joined() {
    knows = ''
    inform()
    told = performance.now()
    tell(P.pieces.length ? 'Welcome them back in one short English sentence, name what stands on the board, and wait.' : 'Say in English: greet them in one warm, short sentence and ask openly what the two of you should work on. Name no examples and nothing you can do. Then wait.', null, true)
  },
  task(id) { note('She handed over a request'); handle(id) },
  words(who, e) {
    lastSound = performance.now()
    if (who === 'Person') lastWord = lastSound
    else voiced += e.delta
    // What was written in between does not break a sentence, and words after a request that was acted on are a line of their own.
    const last = said.findLast((l) => !l.typed)
    if (last?.who === who && !last.done && e.start_ms - last.end < 1500) Object.assign(last, { text: last.text + e.delta, end: e.end_ms })
    else said.push({ who, text: e.delta, start: e.start_ms, end: e.end_ms })
    const line = said.findLast((l) => !l.typed).text.trim()
    // “Mhm” and “okay” are listening, not interrupting.
    if (who === 'Person' && !/^\W*((m+h*m*|uh-?huh|ah+|oh+|yes|yeah|ok|okay|right|sure|wow|nice|cool|sì|ja)\W*)*$/i.test(line)) T.interrupt()
    io.say(line, who)
  },
  ended(why) { T.hold(); io.state('off', why); note('The call ended'); for (const l of said) l.end = -1e9; if (said.length) save() },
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
export const inside = { on, said, log, news, reads, act, get deciding() { return deciding }, get open() { return open }, get wanted() { return wanted } }
