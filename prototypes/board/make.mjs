// One screen from the wish to the finished piece: written, measured, looked at, repaired, measured again.
import { open } from './camera.mjs'
import { measuring, pressing } from './check.mjs'
import { adopt, clean, frame, icons, keepLook, values } from './kit.mjs'
import { DEVICE, mend, sources } from './models.mjs'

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
  const placesOf = (job) => (job.paintings ? Object.fromEntries(job.paintings.map((p) => [p.page, p.place])) : null)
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
    const code = keepLook(m.code)
    tell({ stage: 'looking', did: a.did, body: icons(code, set) }) // it can be seen before it is checked
    const found = await inspect(whole(code, job.look, undefined, placesOf(job)), { ...job, press: true })
    // What they just said is what counts now: it is checked by itself, in their own words.
    const kept = await judged({ ...job, was: before.shot, asks: [{ text: job.part ? `${job.words} (about the part “${job.part}”)` : job.words }] }, code, found.shots, () => {}, signal)
    return { did: a.did, missed: m.missed, body: icons(code, set), code, found: tidy(found), shot: found.shot, kept, ms: a.ms }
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
  return { screen, change, inspect, whole, finish }
}
const clean0 = (t) => t.replace(/^[\s\S]*?(?=<!doctype|<html)/i, '').replace(/<\/html>[\s\S]*$/i, '</html>')
const plainWords = (t) => t.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const tidy = ({ shot, shots, ...r }) => r
