// Puts the page together: what you bring, what the screens are for, one look for all of them, and the button that starts.
import { PLAIN, frame, icons } from '/kit.mjs'
import { bring, bringLink, chosen, onChange, refs, slots } from '/bring.js'
import { MODEL, onStyle, start, tuned, useLook } from '/screens.js'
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
const joined = new Map() // looks that were made one, by what they were made of
let lead = null
function looksOf(c) { const all = [...c.looks]; const i = all.findIndex((r) => r.id === lead); if (i > 0) all.unshift(...all.splice(i, 1)); return all }
const keyOf = (looks) => looks.map((r) => r.id).join('+')
const single = (r) => ({ ...r.card.look, feel: r.card.feel })
async function sharedLook(looks) {
  if (!looks.length) return OWN
  if (looks.length === 1) return single(looks[0])
  const k = keyOf(looks)
  if (!joined.has(k)) joined.set(k, ask('blend', { looks: looks.map((r) => ({ is: r.card.is, feel: r.card.feel, look: r.card.look })) }).then((b) => ({ ...b.look, feel: b.feel }), (e) => { joined.delete(k); throw e }))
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
  const title = el('div', { class: 'shared-title' }, el('h3', null, 'The look your screens will share'), el('p', { class: 'small soft' }, words, layouts.length ? ` The first direction follows the layout of ${layouts.map((r) => r.name).join(' and ')}.` : ''),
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

// ---------- three directions, planned while you are still reading ----------
const plans = new Map()
const wish = $('#wish')
const say = (t) => { if ($('#ready').textContent !== t) $('#ready').textContent = t }
const planKey = (c) => JSON.stringify([wish.value.trim(), keyOf(looksOf(c)), c.layouts.map((r) => r.id), c.facts.map((f) => f.text)])
async function planned(c) {
  const k = planKey(c)
  if (!plans.has(k)) plans.set(k, sharedLook(looksOf(c)).then((look) => ask('plan', { wish: wish.value.trim(), look, facts: c.facts, words: c.words, layouts: c.layouts.map((r) => r.card.layout) })).catch((e) => { plans.delete(k); throw e }))
  return plans.get(k)
}
let timer = null
let making = null
const reading = () => refs.filter((r) => r.state === 'reading').length
async function prepare() {
  const c = chosen(wish.value)
  if (making || !refs.some((r) => r.state === 'ready') || wish.value.trim().length < 8) return
  say('Planning three directions …')
  try { const p = await planned(c); if (planKey(chosen(wish.value)) === planKey(c) && !making) say(`Three directions are planned: ${p.directions.map((d) => d.name).join(', ')}.`) } catch (e) { if (!making) say(e.message) }
}
function update() {
  clearTimeout(timer)
  const c = chosen(wish.value)
  drawShared(looksOf(c), c.layouts)
  drawIdeas(c)
  $('#make').disabled = Boolean(making) || !wish.value.trim() || !writers.size
  if (making) return
  if (reading()) return say(`Still reading ${plural(reading(), 'reference')} …`)
  say(refs.length ? '' : 'Bring at least one reference first, or start without one.')
  timer = setTimeout(prepare, 1300)
}
onChange(update)
function drawIdeas(c) {
  const ideas = [...new Set([...c.docs.map((r) => r.wish), 'the main screen of a team workspace app'].map((w) => w.trim()).filter((w) => w && w.toLowerCase() !== wish.value.trim().toLowerCase()))]
  $('#ideas').replaceChildren(...ideas.map((w) => el('button', { type: 'button', class: 'idea', onclick: () => { wish.value = w; update(); wish.focus() } }, w === 'the main screen of a team workspace app' ? w : `From your document: ${w}`)))
}
wish.addEventListener('input', update)

// ---------- who writes ----------
const writers = new Set(['sol', 'astra'])
let without = true
function drawWho() {
  const pick = (words, on, press) => el('button', { type: 'button', class: 'switch', 'aria-pressed': String(on), onclick: () => { press(); drawWho(); update() } }, icon(on ? 'check' : 'plus'), words)
  $('#who').replaceChildren(...Object.entries(MODEL).map(([k, w]) => pick(w, writers.has(k), () => writers[writers.has(k) ? 'delete' : 'add'](k))), pick('Also once without our instructions', without, () => { without = !without }))
}

// ---------- making ----------
/** What a person would write next to the same references. */
function takes(c) {
  const of = (rs) => [...new Set(rs.map((r) => (r.kind === 'picture' ? 'the picture' : r.kind === 'link' ? 'the website' : 'the document')))].join(' and ')
  const all = [c.looks.length && `the look from ${of(c.looks)}`, c.layouts.length && `the layout from ${of(c.layouts)}`, c.docs.length && `the facts from ${of(c.docs)}`].filter(Boolean)
  return all.length ? `Take ${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]}.` : ''
}
$('#make').addEventListener('click', async () => {
  if (making) return
  clearTimeout(timer)
  making = new AbortController()
  const { signal } = making
  const asked = performance.now()
  const c = chosen(wish.value)
  const text = wish.value.trim()
  update()
  try {
    say(plans.has(planKey(c)) ? 'Starting …' : 'Planning three directions …')
    const looks = looksOf(c)
    const [base, plan] = await Promise.all([sharedLook(looks), planned(c)])
    useLook(base)
    const look = tuned(base)
    const seen = [...new Set([...looks, ...c.layouts])]
    const jobs = plan.directions.flatMap((direction, i) => [...writers].map((model) => ({ id: `${model}-${i + 1}`, model, direction, fast: model === 'sol' && i === 0 })))
    const doc = c.docs.find((r) => r.pdf)
    if (without) for (const model of writers) jobs.push({ id: `${model}-plain`, model, plain: true, takes: takes(c), pictures: seen.flatMap((r) => [r.thumb, r.whole].filter(Boolean)).slice(0, 3), pdf: doc && { name: doc.name, data: doc.pdf } })
    say('')
    const going = start({ asked, plan, jobs, facts: c.facts, colours: seen.flatMap((r) => (r.colours ?? []).map((x) => x.hex)), shared: { wish: text, product: plan.product, device: plan.device, look, facts: c.facts, words: c.words, names: c.names, pictures: looks.slice(0, 3).map((r) => r.thumb) } }, signal)
    $('#stop').hidden = false
    $('#screens').scrollIntoView({ behavior: 'smooth', block: 'start' })
    const screens = await going
    // Everything is kept in the folder of this test, so that it can be looked at again later.
    if (screens.length) await ask('keep', { wish: text, product: plan.product, plan, look, facts: c.facts, brought: refs.filter((r) => r.state === 'ready').map((r) => ({ kind: r.kind, name: r.name, is: r.card?.is ?? r.is, takes: r.takes, card: r.card })), screens, pictures: seen.map((r) => r.thumb) })
    say('Everything is kept in the folder “runs” of this test.')
  } catch (e) { say(signal.aborted ? 'Stopped.' : e.message) } finally {
    making = null
    $('#stop').hidden = true
    $('#make').disabled = !wish.value.trim() || !writers.size
  }
})
$('#stop').addEventListener('click', () => making?.abort())

drawWho()
slots()
update()
