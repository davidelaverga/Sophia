// Puts the page together: what you bring, what the screens are for, one look for all of them, and the button that starts.
import { PLAIN, frame, icons } from '/kit.mjs'
import { bring, bringLink, chosen, follow, numberOf, onChange, refs, slots } from '/bring.js'
import { failed, onStyle, start, tuned, useLook } from '/screens.js'
import { lock, paintAll } from '/paint.js'
import { $, ask, el, fontAt, fonts, icon, plural, set, useFonts } from '/ui.js'

useFonts('Inter')
document.querySelectorAll('.icon-slot').forEach((s) => s.replaceWith(icon(s.dataset.ui)))

// ---------- bringing ----------
$('#choose').addEventListener('click', () => $('#files').click())
$('#files').addEventListener('change', (e) => { bring(e.target.files); e.target.value = '' })
$('#tray').addEventListener('submit', (e) => { e.preventDefault(); const typed = $('#link').value.trim(); if (!typed) { $('#link').focus(); return } bringLink(typed); $('#link').value = '' })
addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files ?? [])]
  if (files.length) { e.preventDefault(); bring(files) }
  else if (!/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && /^https?:\/\/\S+$/.test(e.clipboardData?.getData('text').trim() ?? '')) bringLink(e.clipboardData.getData('text').trim())
})
let over = 0
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.some((t) => t === 'Files' || t === 'text/uri-list')) { over++; $('#drop').hidden = false } })
addEventListener('dragleave', () => { over = Math.max(0, over - 1); if (!over) $('#drop').hidden = true })
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => {
  e.preventDefault()
  over = 0
  $('#drop').hidden = true
  const link = e.dataTransfer.getData('text/uri-list')
  if (e.dataTransfer.files.length) bring(e.dataTransfer.files)
  else if (/^https?:/.test(link)) bringLink(link.split('\n')[0].trim())
})

// ---------- one look for all screens ----------
const OWN = { ...PLAIN, colours: { ...PLAIN.colours, ground: '#f6f4fa', shell: '#ece7f6', accent: '#5546b8', second: '#e39a5b', good: '#2f7d4f', warn: '#9a6200', bad: '#b3362b' }, type: { ...PLAIN.type, head: 'Instrument Sans', text: 'Inter', note: 'calm headings, a little larger than the text' }, shape: { control: 9, panel: 14, line: 1, note: 'gently rounded' }, feel: 'calm, clear and friendly', detail: 'a fine double line under the title of the screen', avoid: ['loud colours', 'boxes inside boxes'] }
const joined = new Map() // looks that were made one, by what they were made of and what you said about them
let lead = null
function looksOf(c) { const all = [...c.looks]; const i = all.findIndex((r) => r.id === (lead ?? heardNow()?.lead)); if (i > 0) all.unshift(...all.splice(i, 1)); return all }
const keyOf = (looks) => JSON.stringify([looks.map((r) => r.id), heardNow()?.look_note ?? ''])
const single = (r) => ({ ...r.card.look, feel: r.card.feel })
async function sharedLook(looks) {
  const note = heardNow()?.look_note ?? ''
  if (!looks.length && !note) return OWN
  if (looks.length === 1 && !note) return single(looks[0])
  const k = keyOf(looks)
  const given = looks.length ? looks.map((r) => ({ n: numberOf(r), is: r.card.is, feel: r.card.feel, look: r.card.look })) : [{ is: 'Sophia’s own quiet look', feel: 'calm and clear', look: OWN }]
  if (!joined.has(k)) joined.set(k, ask('blend', { looks: given, note }).then((b) => ({ ...b.look, feel: b.feel }), (e) => { joined.delete(k); throw e }))
  return joined.get(k)
}
const SAMPLE = `<style>.s{height:100%;display:grid;grid-template-columns:31% 1fr}.s nav{background:var(--shell);color:var(--on-shell);padding:var(--s6) var(--s4);display:grid;align-content:start;gap:var(--s1)}.s nav h2{margin:0 var(--s3) var(--s4)}.s .row{min-height:var(--h)}.s nav .row[aria-current]{background:color-mix(in oklab,var(--shell),var(--on-shell) 14%)}.s main{padding:var(--s6) var(--s8);display:grid;align-content:start;gap:var(--s4)}.s main>div{display:flex;gap:var(--s2);align-items:center;flex-wrap:wrap}.s .tools{justify-content:space-between}.s li{border-top:var(--lw) solid var(--line);display:flex;align-items:center;gap:var(--s3);min-height:var(--row)}.s li span:nth-child(2){flex:1}</style>
<div class="s"><nav><h2>Sample</h2><a class="row" aria-current="true"><i data-icon="sun"></i>Today</a><a class="row"><i data-icon="users"></i>People</a><a class="row"><i data-icon="folder"></i>Files</a></nav>
<main><h1>Good morning</h1><p class="soft">This is how the look feels on buttons, lists and fields.</p><div><button class="btn">Save the plan</button><button class="btn quiet">Later</button><span class="chip on">Chosen</span><span class="chip warn">Late</span></div>
<label class="field"><i data-icon="search"></i><input placeholder="Search"></label><ul><li><span class="who">MR</span><span><b>Mira Roth</b> has a question</span><span class="soft small">10:20</span></li><li><span class="who">TK</span><span><b>Tarek Kaya</b> sent the plan</span><span class="soft small">09:05</span></li></ul></main></div>`
const sample = el('iframe', { sandbox: 'allow-scripts', title: 'The look on sample controls', tabindex: '-1' })
onStyle((m) => sample.contentWindow?.postMessage(m, '*'))
let shownLook = null
/** Shows the look on real controls before a single screen is written. */
async function drawShared(looks, layouts) {
  const box = $('#shared')
  const names = looks.map((r) => (r.kind === 'link' ? r.name : `“${r.card.is}”`))
  const k = keyOf(looks)
  if (!looks.length && !refs.length) { box.replaceChildren(); shownLook = null; return }
  const words = !looks.length ? 'Nothing you brought gives a look yet, so the screens take Sophia’s own quiet one.' : looks.length === 1 ? `The look comes from ${names[0]}.` : `One look out of ${names.length}. The first one leads.`
  const said = heardNow()?.look_note
  const title = el('div', { class: 'shared-title' }, el('h3', null, 'The look your screens will share'), el('p', { class: 'small soft' }, words, layouts.length ? ` The first direction follows the layout of ${layouts.map((r) => r.name).join(' and ')}.` : '', said ? ` Your words: ${said}` : ''),
    looks.length > 1 && el('div', { class: 'steps', role: 'group', 'aria-label': 'Which look leads' }, looks.map((r, i) => el('button', { type: 'button', 'aria-pressed': String(i === 0), onclick: () => { lead = r.id; update() } }, `${r.kind === 'link' ? r.name : r.card.is} leads`))))
  if (box.firstChild) box.firstChild.replaceWith(title)
  else box.append(title, sample)
  let l
  try { l = await sharedLook(looks) } catch (e) { title.append(el('p', { class: 'small bad' }, e.message)); return }
  if (keyOf(looksOf(chosen($('#wish').value))) !== k) return // something changed in the meantime
  useLook(l)
  const s = JSON.stringify(l)
  if (s !== shownLook) { shownLook = s; sample.srcdoc = frame({ look: l, body: icons(SAMPLE, set), fonts, at: fontAt, from: location.origin, title: 'Sample' }) }
}

// ---------- your words, as Sophia understands them ----------
const sources = (a) => [a.from ?? []].flat().filter((n) => n > 0)
const wish = $('#wish')
const reads = new Map()
const wordsKey = () => JSON.stringify([wish.value.trim(), refs.filter((r) => r.state === 'ready').map((r) => r.id)])
/** What was understood, if it still belongs to what is written there now. */
function heardNow() { const h = reads.get(wordsKey()); return h && !h.then ? h : null }
async function understand() {
  const k = wordsKey()
  if (!reads.has(k)) {
    const about = (r) => (r.kind === 'document' ? r.about : `It feels ${r.card.feel} Its idea: ${r.card.idea ?? ''} Its layout: ${r.card.layout.idea}`)
    const list = refs.map((r, i) => r.state === 'ready' && { n: i + 1, kind: r.kind, name: r.name, is: r.card?.is ?? r.is, about: about(r), url: r.kind === 'document' ? null : r.thumb }).filter(Boolean)
    reads.set(k, ask('read', { wish: wish.value.trim(), refs: list }).then((h) => { reads.set(k, { ...h, lead: refs[h.lead - 1]?.id ?? null }); return reads.get(k) }, (e) => { reads.delete(k); throw e }))
  }
  const h = await reads.get(k)
  if (k !== wordsKey()) return null // something was written or brought in the meantime
  if (!h.followed) { h.followed = true; follow(h.take) }
  return h
}
function drawHeard(state) {
  const h = heardNow()
  const box = $('#heard')
  if (!h) return box.replaceChildren(...(state ? [el('p', { class: 'soft small' }, state)] : []))
  const line = (a, i) => el('li', null,
    el('textarea', { rows: 1, 'aria-label': `Instruction ${i + 1}`, value: a.text, onchange: (e) => { const t = e.target.value.trim(); if (t) a.text = t; else h.asks.splice(i, 1); drawHeard(); update(true) } }),
    ...sources(a).map((n) => el('small', { class: 'from', title: `From reference ${n}` }, String(n))),
    el('button', { class: 'round', type: 'button', 'aria-label': `Leave out instruction ${i + 1}`, onclick: () => { h.asks.splice(i, 1); drawHeard(); update(true) } }, icon('x')))
  box.replaceChildren(el('h3', null, 'What I understood'), el('p', { class: 'soft small' }, h.asks.length ? 'Correct a line or take it out. Every screen is checked against this list.' : 'No single instructions, so the three directions are free. Say what you want to see, keep or leave out.'),
    el('ol', null, h.asks.map(line)), h.pages.length > 1 ? el('p', { class: 'small' }, el('b', null, 'Pages: '), `${h.pages.join(', ')}. Every direction shows all of them.`) : '', h.missing ? el('p', { class: 'small missing' }, h.missing) : '', ...h.guess.map((g) => el('p', { class: 'small guess' }, g)),
    el('button', { class: 'text', type: 'button', onclick: () => { h.asks.push({ text: '', from: [] }); drawHeard(); $('#heard ol li:last-child textarea').focus() } }, 'Add a line'))
}

// ---------- three directions, planned while you are still reading ----------
const plans = new Map()
const say = (t) => { if ($('#ready').textContent !== t) $('#ready').textContent = t }
const asksOf = () => (heardNow()?.asks ?? []).filter((a) => a.text.trim())
const pagesOf = () => (heardNow()?.pages ?? []).slice(0, 4)
const redoOf = (c) => c.redos.map((r) => ({ n: numberOf(r), name: r.name, is: r.card.is, words: r.words || r.card.holds || `${r.card.names.join(', ')}. ${r.card.idea ?? ''}` }))
/** The pictures that a writer sees: first the ones that give the look, then the ideas. Never the old design that is to be replaced. */
const showing = (c) => [...new Set([...looksOf(c), ...c.ideas, ...c.layouts])].filter((r) => !c.redos.includes(r) || r.takes.look).slice(0, 5).map((r) => ({ n: numberOf(r), url: r.thumb, idea: c.ideas.includes(r) }))
const ideasOf = (c) => c.ideas.map((r) => ({ n: numberOf(r), is: r.card.is, idea: r.card.idea }))
const planKey = (c) => JSON.stringify([wish.value.trim(), asksOf(), keyOf(looksOf(c)), c.layouts.map((r) => r.id), c.ideas.map((r) => r.id), c.redos.map((r) => r.id), pagesOf(), c.own, c.facts.map((f) => f.text)])
async function planned(c) {
  const k = planKey(c)
  if (!plans.has(k)) {
    const body = { wish: wish.value.trim(), asks: asksOf(), pages: pagesOf(), redo: redoOf(c), pictures: showing(c), ideas: ideasOf(c), own: c.own, facts: c.facts, words: c.words, layouts: c.layouts.map((r) => r.card.layout) }
    plans.set(k, sharedLook(looksOf(c)).then((look) => ask('plan', { ...body, look })).catch((e) => { plans.delete(k); throw e }))
  }
  return plans.get(k)
}
let timer = null
let making = null
const reading = () => refs.filter((r) => r.state === 'reading').length
async function prepare() {
  if (making || wish.value.trim().length < 8) return
  try {
    if (!heardNow()) { say('Reading your words …'); drawHeard('Reading your words …') }
    if (!(await understand()) || making || reading()) return
    drawHeard()
    const c = chosen(wish.value)
    drawShared(looksOf(c), c.layouts)
    say('Planning three directions …')
    const p = await planned(c)
    if (planKey(chosen(wish.value)) === planKey(c) && !making) say(`Three directions are planned: ${p.directions.map((d) => d.name).join(', ')}.`)
  } catch (e) { if (!making) say(e.message) }
}
/** Something changed. `quiet` leaves the list of instructions as it is on the screen. */
function update(quiet) {
  clearTimeout(timer)
  const c = chosen(wish.value)
  if (heardNow() || !wish.value.trim()) drawShared(looksOf(c), c.layouts)
  else if (c.looks.length) drawShared(looksOf(c).slice(0, 1), c.layouts) // until the words are read, the first look stands for all
  drawIdeas(c)
  if (quiet !== true) drawHeard()
  $('#make').disabled = Boolean(making) || !wish.value.trim() || !asksReady()
  if (making) return
  if (reading()) return say(`Still reading ${plural(reading(), 'reference')} …`)
  say(!wish.value.trim() ? 'Say what to make. Bringing something first is optional.' : '')
  timer = setTimeout(prepare, quiet === true ? 900 : 1800)
}
const asksReady = () => !reading()
onChange(() => update())
function drawIdeas(c) {
  const ideas = wish.value.trim() ? [] : [...new Set(c.docs.map((r) => r.wish.trim()).filter(Boolean))]
  $('#ideas').replaceChildren(...ideas.map((w) => el('button', { type: 'button', class: 'idea', onclick: () => { wish.value = w; update(); wish.focus() } }, `From your document: ${w}`)))
}
wish.addEventListener('input', () => update())

// ---------- how it is made ----------
let direct = false // without paintings, Astra writes three screens at once
let without = false
function drawWho() {
  const one = (on, words, press) => el('button', { type: 'button', class: 'switch', 'aria-pressed': String(on), onclick: () => { press(); drawWho() } }, icon(on ? 'check' : 'plus'), words)
  $('#who').replaceChildren(one(direct, 'Skip the paintings and write three screens at once', () => { direct = !direct; without = false }), ...(direct ? [one(without, 'Also once without our instructions, to compare', () => { without = !without })] : []))
  $('#make').textContent = direct ? 'Make the screens' : 'Paint three directions'
}

// ---------- making ----------
/** What a person would write next to the same references. */
function takes(c) {
  const of = (rs) => [...new Set(rs.map((r) => (r.kind === 'picture' ? 'the picture' : r.kind === 'link' ? 'the website' : 'the document')))].join(' and ')
  const all = [c.looks.length && `the look from ${of(c.looks)}`, c.layouts.length && `the layout from ${of(c.layouts)}`, c.docs.length && `the facts from ${of(c.docs)}`].filter(Boolean)
  return all.length ? `Take ${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]}.` : ''
}
/** One thing at a time, and all of it can be stopped. */
async function busy(work) {
  if (making) return
  clearTimeout(timer)
  making = new AbortController()
  const { signal } = making
  $('#make').disabled = true
  $('#stop').hidden = false
  lock(true)
  try { await work(signal) } catch (e) { say(signal.aborted ? 'Stopped.' : e.message) } finally {
    making = null
    $('#stop').hidden = true
    $('#make').disabled = !wish.value.trim()
    lock(false)
  }
}
/** Everything that painting and building need, as it stands on the page now. */
async function gather(signal) {
  const text = wish.value.trim()
  if (!heardNow()) say('Reading your words …')
  // A document whose look was asked for is looked at first.
  while (!(await understand()) || reading()) { signal.throwIfAborted(); await new Promise((r) => setTimeout(r, 150)) }
  drawHeard()
  const c = chosen(wish.value)
  const asks = asksOf()
  say(plans.has(planKey(c)) ? 'Starting …' : 'Planning three directions …')
  const looks = looksOf(c)
  const [base, plan] = await Promise.all([sharedLook(looks), planned(c)])
  signal.throwIfAborted()
  const seen = [...new Set([...looks, ...c.layouts, ...c.ideas, ...c.redos])]
  const pages = pagesOf()
  return { text, c, asks, base, plan, seen, pages: pages.length ? pages : ['Screen'], understood: heardNow() ?? null,
    colours: seen.flatMap((r) => (r.colours ?? []).map((x) => x.hex)),
    shared: { wish: text, asks, pages, redo: redoOf(c), ideas: ideasOf(c), own: c.own, seen: seen.slice(0, 6).map((r) => ({ n: numberOf(r), url: r.thumb })), product: plan.product, device: plan.device, facts: c.facts, words: c.words, names: c.names, pictures: showing(c) } }
}
/** Keeps a round in the folder of this test, so that it can be looked at again later. */
const keep = (r, more) => ask('keep', { pages: r.pages, wish: r.text, understood: r.understood, asks: r.asks, product: r.plan.product, plan: r.plan, look: r.base, facts: r.c.facts, brought: refs.filter((x) => x.state === 'ready').map((x) => ({ kind: x.kind, name: x.name, is: x.card?.is ?? x.is, takes: x.takes, card: x.card })), pictures: r.seen.map((x) => x.thumb), ...more })
/** Lets Astra write the screens of a round. */
async function build(r, jobs, plan, signal, asked = performance.now()) {
  useLook(r.base)
  const look = tuned(r.base)
  say('')
  const going = start({ asked, plan, jobs, asks: r.asks, facts: r.c.facts, colours: r.colours, shared: { ...r.shared, look } }, signal)
  $('#screens').scrollIntoView({ behavior: 'smooth', block: 'start' })
  const screens = await going
  await keep(r, { look, missing: failed(), screens })
  say(`${failed().length ? `${plural(failed().length, 'screen')} did not arrive, the reason stands below it. ` : ''}Everything is kept in the folder “runs” of this test.`)
}
$('#make').addEventListener('click', () => busy(async (signal) => {
  const asked = performance.now()
  const r = await gather(signal)
  if (direct) {
    const jobs = r.plan.directions.map((direction, i) => ({ id: `astra-${i + 1}`, model: 'astra', direction }))
    const doc = r.c.docs.find((x) => x.pdf)
    if (without) jobs.push({ id: 'astra-plain', model: 'astra', plain: true, takes: r.asks.length ? '' : takes(r.c), pictures: r.seen.slice(0, 3).map((x) => ({ n: numberOf(x), url: x.thumb, idea: r.c.ideas.includes(x) })), pdf: doc && { name: doc.name, data: doc.pdf } })
    return build(r, jobs, r.plan, signal, asked)
  }
  say('')
  const pick = (direction, paintings) => busy((s) => build(r, [{ id: `astra-${r.plan.directions.indexOf(direction) + 1}`, number: r.plan.directions.indexOf(direction) + 1, model: 'astra', direction, paintings }], { ...r.plan, directions: [direction] }, s))
  const going = paintAll({ plan: r.plan, pages: r.pages, shared: r.shared, pick }, signal)
  $('#paintings').scrollIntoView({ behavior: 'smooth', block: 'start' })
  await keep(r, { paintings: await going })
}))
$('#stop').addEventListener('click', () => making?.abort())

drawWho()
slots()
update()
