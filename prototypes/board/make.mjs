// One screen from the wish to the finished piece: written, measured, looked at, repaired, measured again.
import { open } from './camera.mjs'
import { measuring, pressing } from './check.mjs'
import { adopt, clean, frame, icons, keepLook, values } from './kit.mjs'
import { DEVICE, mend, sources } from './models.mjs'
import { items } from './room.mjs'

export function maker({ ask, fonts, set, address }) {
  const at = (f) => `${address}/fonts/${f}`
  /** Opens the screen, takes a picture and measures it. Pressing comes last, because it changes things. */
  async function inspect(html, { device, look, names = [], facts = [], pages = [], plain = false, press = false }) {
    const d = DEVICE[device]
    const v = look && values(look)
    return open(html, { ...d, fonts: `${address}/fonts/` }, async (p) => {
      // Every page is opened, photographed and measured by itself.
      const several = !plain && pages.length > 1
      const there = several ? await p.run('[...new Set([...document.querySelectorAll("[data-page]")].map((e) => e.dataset.page))]') : []
      const same = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
      const open1 = several ? pages.filter((n) => there.some((t) => same(t, n))) : []
      const measured = []
      for (const page of open1.length ? open1 : [null]) {
        if (page) await p.run(`go(${JSON.stringify(page)})`)
        const shot = await p.shot({ quality: 88 })
        measured.push({ page, shot, ...(await p.run(measuring({ ...d, scrolls: plain ? 'down' : false, palette: v ? Object.values(v.colours) : [], families: v ? [v.head, v.text, v.mono] : [], names, facts }))) })
      }
      const named = (key) => measured.flatMap((x) => x[key].map((o) => (x.page ? { ...o, page: x.page } : o)))
      const r = { ...measured[0], page: undefined, faults: [...several ? pages.filter((n) => !open1.includes(n)).map((n) => ({ kind: 'missing page', part: null, text: '', what: `the page “${n}” is not there` })) : [], ...named('faults')], signs: named('signs').slice(0, 14), parts: named('parts'), texts: measured.reduce((s, x) => s + x.texts, 0), controls: measured.reduce((s, x) => s + x.controls, 0), facts: [...new Set(measured.flatMap((x) => x.facts))] }
      const shot = measured[0].shot
      const shots = measured.map(({ page, shot }) => ({ page, shot }))
      let pressed = null
      if (press) for (const page of open1.length ? open1 : [null]) {
        if (page) await p.run(`document.querySelectorAll('dialog[open]').forEach((d)=>d.close());go(${JSON.stringify(page)})`).catch(() => {})
        const one = await p.run(pressing).catch(() => null)
        if (one) pressed = { works: (pressed?.works ?? 0) + one.works, of: (pressed?.of ?? 0) + one.of }
      }
      return { ...r, shot, shots, pressed, faults: [...r.faults, ...[...new Set(p.errors)].slice(0, 3).map((e) => ({ kind: 'script', part: null, text: '', what: e }))] }
    })
  }
  const placesOf = (job) => job.places ?? (job.paintings ? Object.fromEntries(job.paintings.map((p) => [p.page, p.place])) : null)
  const whole = (body, look, title, places) => frame({ look, body: icons(body, set), fonts, at, from: address, title, places })
  const olds = (job) => ({ pictures: (job.seen ?? []).filter((p) => (job.redo ?? []).some((r) => r.n === p.n) || job.asks?.some((a) => sources(a).includes(p.n))), redo: job.redo })

  /** `tell` hears every stage. Returns what is worth keeping. */
  async function screen(job, tell, signal) {
    const s = performance.now()
    const ms = () => Math.round(performance.now() - s)
    const times = {}
    let text = ''
    const word = (w) => { times.first ??= ms(); text += w; tell({ word: w }) }
    if (job.plain) {
      await ask.plain(job, word, signal)
      times.written = ms()
      const html = adopt({ html: icons(clean0(text), set), fonts, at, from: address })
      const found = await inspect(html, { device: job.device, plain: true, press: true })
      times.done = ms()
      tell({ done: { html, found: tidy(found), times } })
      const kept = await judged(job, clean0(text), found.shots, tell, signal)
      return { html, found, times, kept }
    }
    if (job.paintings?.some((p) => !p.place)) {
      // The painting becomes the place behind the page: the same picture without its interface.
      tell({ stage: 'clearing' })
      job = { ...job, paintings: await Promise.all(job.paintings.map(async (p) => ({ ...p, place: p.place ?? (await ask.paint({ like: p.painting, clean: true, device: job.device }, signal)).picture }))) }
      times.cleared = ms()
      tell({ places: placesOf(job) })
    }
    await ask.write(job, word, signal)
    times.written = ms()
    let code = keepLook(clean(text))
    const found = await inspect(whole(code, job.look, undefined, placesOf(job)), job)
    times.checked = ms()
    tell({ stage: 'looking', body: icons(code, set), ms: times.checked }) // it already works, so it can be shown
    const first = found
    // While Sophia looks, every control is pressed once. If nothing is repaired, that was the last look.
    const pressing = inspect(whole(code, job.look, undefined, placesOf(job)), { ...job, press: true }).catch(() => found)
    let last = null
    let seen = null
    try {
      seen = await ask.see({ ...job, found: found.faults, code, shot: found.shot, shots: found.shots, ...olds(job) }, signal)
      times.seen = ms()
      const m = mend(code, seen.edits)
      m.code = keepLook(m.code)
      if (m.done) {
        const again = await inspect(whole(m.code, job.look, undefined, placesOf(job)), { ...job, press: true })
        // A repair is only kept when it does not make things worse.
        if (again.faults.length <= first.faults.length) { code = m.code; last = again; seen.repaired = m.done }
      }
    } catch (e) { if (signal?.aborted) throw e; seen = { seen: '', ok: null, problem: `She could not look at it: ${e.message}`, edits: [] } }
    last ??= await pressing
    times.done = ms()
    const done = { body: icons(code, set), code, found: tidy(last), shot: last.shot, before: first.faults.length, seen: { seen: seen.seen, ok: seen.ok, problem: seen.problem, repaired: seen.repaired ?? 0 }, times }
    tell({ done })
    const kept = await judged(job, code, last.shots, tell, signal)
    return { ...done, kept, first: first.faults }
  }
  /** Goes every way through a prototype as a person would, and measures each state it meets. */
  async function walk(code, job) {
    const { plan } = job
    const v = values(job.look)
    const html = whole(code, job.look, plan.title, job.places)
    const met = new Map() // state -> its picture and faults
    const errors = new Set()
    const go = (w) => open(html, { ...DEVICE.proto, fonts: `${address}/fonts/` }, async (p) => {
      const state = () => p.run('document.querySelector("#flow")?.dataset.state ?? null')
      const look = async () => {
        const id = await state()
        if (!id || met.has(id)) return
        met.set(id, null)
        await p.run('new Promise((r) => setTimeout(r, 420))')
        const shot = await p.shot({ quality: 82 })
        const m = await p.run(measuring({ ...DEVICE.proto, palette: Object.values(v.colours), families: [v.head, v.text, v.mono] }))
        // Some states go on by themselves; what was seen then belongs to neither.
        if ((await state()) !== id) met.delete(id)
        else met.set(id, { shot, faults: m.faults.map((f) => ({ ...f, page: id })), parts: m.parts })
      }
      await look()
      const steps = []
      for (const s of w.steps) {
        // A state that came by itself is seen here for the first time: it gets its picture before the button is pressed.
        await p.run(`(${step})(${JSON.stringify({ ...s, only: true })})`).then((r) => r.ok && look()).catch(() => {})
        const r = await p.run(`(${step})(${JSON.stringify(s)})`).catch((e) => ({ ok: false, why: e.message }))
        steps.push({ ...s, ...r })
        if (!r.ok && !r.pressed) break
        await look()
      }
      for (const e of p.errors) errors.add(e)
      return { name: w.name, ok: steps.length === w.steps.length && steps.every((x) => x.ok), steps }
    })
    const walks = await Promise.all(plan.walks.map(go))
    const states = plan.states.map((x) => x.id).filter((id) => met.get(id)).map((id) => ({ id, ...met.get(id) }))
    const missing = plan.states.map((x) => x.id).filter((id) => !met.has(id) && walks.some((w) => w.steps.some((s) => s.then === id)))
    const faults = [...missing.map((id) => ({ kind: 'state not reached', page: id, part: null, text: '', what: `no way through it leads to “${id}”` })), ...states.flatMap((x) => x.faults), ...[...errors].slice(0, 3).map((e) => ({ kind: 'script', part: null, text: '', what: e }))]
    return { walks, states, faults, bad: walks.reduce((n, w) => n + w.steps.filter((x) => !x.ok).length * 10 + (w.ok ? 0 : 10), 0) + faults.length }
  }
  const views = (w, most = 4) => { const hurt = w.states.filter((x) => x.faults.length); return [...new Set([w.states[0], ...hurt, ...w.states])].filter(Boolean).slice(0, most).map((x) => ({ page: x.id, shot: x.shot })) }
  /** Repairs a prototype until its ways work, twice at most. What makes it worse is not kept. */
  async function mended(code, w, job, rounds, signal) {
    let seen = null
    for (let i = 0; i < rounds && (w.bad || !i); i++) {
      try {
        const a = await ask.fix({ wish: job.wish, plan: job.plan, code, found: w.faults, walks: w.walks, shots: views(w, 5) }, signal)
        const m = mend(code, a.edits)
        seen = { seen: a.seen, ok: a.ok || !w.bad, problem: a.problem, repaired: seen?.repaired ?? 0 }
        if (!m.done) break
        const next = keepLook(m.code)
        const again = await walk(next, job)
        if (again.bad <= w.bad) { code = next; w = again; seen.repaired += m.done }
      } catch (e) { if (signal?.aborted) throw e; seen ??= { seen: '', ok: null, problem: `It could not be looked at: ${e.message}`, repaired: 0 }; break }
    }
    return { code, w, seen }
  }
  const walked = (w) => ({ ways: w.walks.map((x) => ({ name: x.name, ok: x.ok, steps: x.steps.map(({ press, then, ok, why }) => ({ press, then, ok, why })) })), states: w.states.map((x) => ({ id: x.id, shot: x.shot })), faults: w.faults, parts: [...new Set(w.states.flatMap((x) => x.parts.map((y) => y.name)))] })
  /** A prototype: its flow is settled first, then it is written, and then every way through it is walked. */
  async function prototype(job, tell, signal) {
    const s = performance.now()
    const ms = () => Math.round(performance.now() - s)
    const times = {}
    const told = { states: 0, learnings: 0 }
    let clearing = null
    const plan = await ask.plan(job, (t) => {
      const one = (k) => { if (told[k]) return; const m = t.match(new RegExp(`"${k}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`)); if (m) { told[k] = true; tell({ [k]: JSON.parse(m[1]) }) } }
      one('title'); one('goal')
      if (job.painting && !clearing && /"place"\s*:\s*true/.test(t)) clearing = ask.paint({ like: job.painting, clean: true, device: 'proto' }, signal).then((r) => r.picture, () => null)
      for (const o of items(t, 'states').slice(told.states)) tell({ state: o, n: told.states++ })
      for (const o of items(t, 'learnings').slice(told.learnings)) tell({ learning: o, n: told.learnings++ })
    }, signal)
    if (job.before?.title) plan.title = job.before.title
    times.planned = ms()
    tell({ plan })
    const place = await clearing
    const places = place ? { [plan.title]: place } : null
    if (places) tell({ places })
    job = { ...job, plan, places, place }
    let text = ''
    tell({ stage: 'writing' })
    await ask.proto(job, (w) => { text += w; tell({ grown: text.length }) }, signal)
    times.written = ms()
    let code = keepLook(clean(text))
    tell({ stage: 'looking', body: icons(code, set) }) // it can be tried while its ways are walked
    const first = await walk(code, job)
    const { code: end, w, seen } = await mended(code, first, job, 2, signal)
    code = end
    times.done = ms()
    const done = { body: icons(code, set), code, plan, shot: (w.states[0] ?? first.states[0])?.shot, ...walked(w), before: first.bad, seen, times }
    tell({ done })
    const asks = plan.learnings.map((l) => ({ text: `${l.learning} It should be noticed like this: ${l.seen}` }))
    const kept = await judged({ asks }, code, views(w, 6).length ? views(w, 6) : [{ shot: done.shot }], () => {}, signal)
    tell({ learned: plan.learnings.map((l, i) => ({ ...l, kept: kept?.[i]?.kept ?? null, where: kept?.[i]?.where ?? '' })) })
    return { ...done, kept }
  }
  /** Which of the person's instructions the finished screen keeps. A failed check never spoils the screen. */
  async function judged(job, code, shots, tell, signal) {
    if (!job.asks?.length) return null
    try {
      const { asks } = await ask.judge({ asks: job.asks, code, shot: shots[0].shot, shots, was: job.was, ...olds(job) }, signal)
      const kept = job.asks.map((a, i) => { const x = asks.find((o) => o.n === i + 1); return { text: a.text, kept: x?.kept ?? null, where: x?.where ?? '' } })
      tell({ kept })
      return kept
    } catch (e) { if (signal?.aborted) throw e; tell({ kept: null, why: e.message }); return null }
  }
  /** Changes a finished screen by the person's words and measures it again. */
  async function change(job, signal, tell = () => {}) {
    const before = await inspect(whole(job.code, job.look, undefined, placesOf(job)), job)
    const a = await ask.change({ ...job, shot: before.shot, shots: before.shots }, signal)
    const m = mend(job.code, a.edits)
    if (!m.done) return { did: a.edits.length ? 'The change did not fit the code. Please say it in another way.' : a.did, body: null }
    let code = keepLook(m.code)
    tell({ stage: 'looking', did: a.did, body: icons(code, set) }) // it can be seen before it is checked
    let ways = null
    if (job.plan) { // the ways through a prototype still have to work after a change
      const w = await walk(code, job)
      const r = w.bad ? await mended(code, w, job, 1, signal) : { code, w }
      code = r.code
      ways = walked(r.w)
    }
    const found = await inspect(whole(code, job.look, undefined, placesOf(job)), { ...job, press: true })
    // What they just said is what counts now: it is checked by itself, in their own words.
    const kept = await judged({ ...job, was: before.shot, asks: [{ text: job.part ? `${job.words} (about the part “${job.part}”)` : job.words }] }, code, found.shots, () => {}, signal)
    return { did: a.did, missed: m.missed, body: icons(code, set), code, found: tidy(found), shot: found.shot, kept, ms: a.ms, ...(ways && { ways: ways.ways, states: ways.states, faults: ways.faults }) }
  }
  /** What was written for an explanation becomes a page: its title, what Sophia says at each part, and what was measured. */
  async function finish(written, job) {
    const head = written.match(/<!--\s*(\{[\s\S]*?\})\s*-->/)
    let about = {}
    try { about = JSON.parse(head?.[1] ?? '{}') } catch {}
    const code = keepLook(clean(written))
    const found = await inspect(whole(code, job.look), { ...job, press: true })
    const says = [...code.matchAll(/<[a-z][^>]*\sdata-part="([^"]*)"[^>]*>/gi)].map((m) => ({ part: plainWords(m[1]), say: plainWords(m[0].match(/\sdata-say="([^"]*)"/)?.[1] ?? '') })).filter((x) => x.say)
    return { title: String(about.title ?? '').slice(0, 60), deeper: (about.deeper ?? []).slice(0, 4).map(String), says, body: icons(code, set), code, found: tidy(found), shot: found.shot }
  }
  return { screen, prototype, walk, change, inspect, whole, finish }
}
/** Runs inside a prototype: finds the button with these words, as soon as it can really be pressed, and says where it led. */
async function step({ press, then, only }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const same = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  const state = () => document.querySelector('#flow')?.dataset.state ?? null
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility === 'visible' && !e.closest('[hidden]') }
  let why = `there is no button “${press}” in the state “${state()}”`
  for (const until = performance.now() + 8000; performance.now() < until; await wait(90)) {
    for (const f of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea')) {
      if (f.value || f.disabled || f.readOnly || !visible(f)) continue
      Object.getOwnPropertyDescriptor(f.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(f, f.type === 'email' ? 'mara@example.com' : f.type === 'number' ? '12' : f.placeholder.slice(0, 40) || 'Example 123456')
      for (const n of ['input', 'change']) f.dispatchEvent(new Event(n, { bubbles: true }))
    }
    const all = [...document.querySelectorAll('button,[role=button]')].filter((b) => visible(b) && (same(b.innerText) === same(press) || same(b.getAttribute('aria-label')) === same(press)))
    const b = all.find((x) => !x.disabled) ?? all[0]
    if (!b) continue
    if (b.disabled) { why = `“${press}” cannot be pressed`; continue }
    const r = b.getBoundingClientRect()
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight || r.bottom > innerHeight + 1) { why = `“${press}” lies outside the screen in the state “${state()}”`; continue }
    const top = document.elementFromPoint(x, y)
    if (top && top !== b && !b.contains(top) && !top.contains(b)) { why = `“${press}” is covered by “${(top.innerText || top.className || top.tagName).toString().slice(0, 40)}” in the state “${state()}”`; continue }
    if (only) return { ok: true }
    const been = [state()]
    const from = state()
    const eye = new MutationObserver(() => been.push(state()))
    eye.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] })
    b.click()
    for (const end = performance.now() + 2500; performance.now() < end && !(state() === then || been.slice(1).includes(then)); ) await wait(50)
    eye.disconnect()
    const ok = state() === then || been.slice(1).includes(then)
    return { ok, pressed: true, got: state(), why: ok ? null : `“${press}” led from “${from}” to “${state()}” instead of “${then}”` }
  }
  return { ok: false, pressed: false, got: state(), why }
}
const clean0 = (t) => t.replace(/^[\s\S]*?(?=<!doctype|<html)/i, '').replace(/<\/html>[\s\S]*$/i, '</html>')
const plainWords = (t) => t.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const tidy = ({ shot, shots, ...r }) => r
