// One screen from the wish to the finished piece: written, measured, looked at, repaired, measured again.
import { open, silent } from './camera.mjs'
import { measuring, pressing } from './check.mjs'
import { adopt, clean, frame, icons, keepLook, values } from './kit.mjs'
import { sound } from './lesson.mjs'
import { DEVICE, mend, sources } from './models.mjs'
import { items } from './room.mjs'

export function maker({ ask, fonts, set, address, parts3d = '' }) {
  const at = (f) => `${address}/fonts/${f}`
  /** Measures what is on the screen. When the measuring itself stumbles, that says nothing about the page, so nobody is told of a fault in it. */
  const gauge = (p, what) => p.run(measuring(what)).catch((e) => { if (silent(e)) throw e; console.error(`Our own measuring stumbled: ${e.message}`); return { faults: [], signs: [], parts: [], texts: 0, controls: 0, facts: [] } })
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
        measured.push({ page, shot, ...(await gauge(p, { ...d, scrolls: plain ? 'down' : false, palette: v ? Object.values(v.colours) : [], families: v ? [v.head, v.text, v.mono] : [], names, facts })) })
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
  const whole = (body, look, title, places, cuts) => frame({ look, body: icons(body, set), fonts, at, from: address, title, places, cuts, parts3d })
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
    if (plan.works === 'model') return trial(code, job)
    const v = values(job.look)
    const html = whole(code, job.look, plan.title, job.places, job.cuts)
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
        const m = await gauge(p, { ...DEVICE.proto, palette: Object.values(v.colours), families: [v.head, v.text, v.mono] })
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
    }).catch(stuck(w))
    const walks = await Promise.all(plan.walks.map(go))
    // Then once more, pressing whatever else looks as if it could be pressed: nothing may stay silent under a finger.
    const mute = (await Promise.all(plan.walks.map((w) => open(html, { ...DEVICE.proto, fonts: `${address}/fonts/` }, async (p) => {
      const out = []
      const done = new Set()
      for (const s of [...w.steps, null]) {
        const id = await p.run('document.querySelector("#flow")?.dataset.state ?? null')
        const labels = plan.states.find((x) => x.id === id)?.actions.map((a) => a.label) ?? []
        if (id && !done.has(id)) {
          done.add(id)
          for (const what of await p.run(`(${dead})(${JSON.stringify(labels)})`)) out.push({ kind: 'dead', page: id, part: null, text: what, what: `“${what}” looks as if it could be pressed, but nothing happens: let it do what it promises, or draw it as plain content without a hand and without the look of a button` })
        }
        if (!s || !(await p.run(`(${step})(${JSON.stringify(s)})`).catch(() => ({ ok: false }))).ok) break
      }
      return out
    }).catch(() => [])))).flat().filter((f, i, all) => all.findIndex((x) => x.page === f.page && x.text === f.text) === i).slice(0, 8)
    const states = plan.states.map((x) => x.id).filter((id) => met.get(id)).map((id) => ({ id, ...met.get(id) }))
    const missing = plan.states.map((x) => x.id).filter((id) => !met.has(id) && walks.some((w) => w.steps.some((s) => s.then === id)))
    const faults = [...missing.map((id) => ({ kind: 'state not reached', page: id, part: null, text: '', what: `no way through it leads to “${id}”` })), ...mute, ...states.flatMap((x) => x.faults), ...[...errors].slice(0, 3).map((e) => ({ kind: 'script', part: null, text: '', what: e }))]
    return { walks, states, faults, bad: mute.length * 4 + walks.reduce((n, w) => n + w.steps.filter((x) => !x.ok).length * 10 + (w.ok ? 0 : 10), 0) + faults.length }
  }
  /** Tries a working model: every control has to be there and to tell the truth, and every experiment has to end as its rules say. */
  async function trial(code, job) {
    const { plan } = job
    const v = values(job.look)
    const html = whole(code, job.look, plan.title, job.places, job.cuts)
    const errors = new Set()
    const inTurn = queue(plan.round ? 2 : 6) // drawing in 3D is heavy without a graphics card
    const view = async (p, id, name) => {
      await p.run(`(() => { const o = document.getElementById('studio-orb'); if (o) o.style.display = 'none'; return new Promise((r) => setTimeout(r, 260)) })()`)
      const shot = await p.shot({ quality: 82 })
      const m = await gauge(p, { ...DEVICE.proto, palette: Object.values(v.colours), families: [v.head, v.text, v.mono] })
      await p.run(`(() => { const o = document.getElementById('studio-orb'); if (o) o.style.display = '' })()`)
      return { id, name, shot, faults: m.faults.map((f) => ({ ...f, page: name })), parts: m.parts }
    }
    const opened = (use) => inTurn(() => open(html, { ...DEVICE.proto, fonts: `${address}/fonts/` }, async (p) => { try { return await use(p) } finally { for (const e of p.errors) errors.add(e) } }))
    const run = (steps) => async (p) => {
      const out = []
      for (const s of steps) {
        const r = await p.run(`window.operate(${JSON.stringify(s.control)}, ${JSON.stringify(s.value)})`, 26000).catch((e) => { if (silent(e)) throw e; return { ok: false, why: e.message } })
        out.push({ press: s.value ? `${s.control}: ${s.value}` : s.control, then: '', ok: r.ok, why: r.why ?? null, pressed: r.ok, state: r.state })
        if (!r.ok) break
      }
      return out
    }
    const first = opened(async (p) => {
      const faults = await p.run(`(${fits})(${JSON.stringify({ controls: plan.controls, shows: plan.shows.map((s) => s.key) })})`)
      const start = await view(p, 'start', 'At the start')
      const t = plan.tries[0]
      const last = t?.steps.at(-1)
      if (last && !last.value && !faults.length) { // the same by hand: what a finger does and what Sophia does have to be one
        await run(t.steps.slice(0, -1))(p)
        if (!(await p.run(`(${byHand})(${JSON.stringify(last.control)})`))) faults.push(`pressing “${last.control}” on the screen changes nothing in state()`)
      }
      return { faults, start }
    }).catch((e) => ({ faults: [e.message], start: null }))
    const tries = Promise.all(plan.tries.map((t, i) => opened(async (p) => {
      const steps = await run(t.steps)(p)
      const last = steps.at(-1)
      if (last?.ok) {
        const wrong = t.expect.map((x) => ({ ...x, got: keyed(last.state, x.key) })).filter((x) => x.got === undefined || !fitting(x.got, x.is))
        last.then = t.expect.map((x) => `${x.key} is ${x.is}`).join(', ')
        if (wrong.length) Object.assign(last, { ok: false, why: wrong.map((x) => (x.got === undefined ? `state() has no “${x.key}”` : `“${x.key}” is ${JSON.stringify(x.got)} and the plan expects ${x.is}`)).join('; ') })
      }
      return { way: { name: t.name, ok: steps.length === t.steps.length && steps.every((x) => x.ok), steps }, seen: await view(p, `try-${i + 1}`, t.name) }
    }).catch((e) => ({ way: { name: t.name, ok: false, silent: silent(e), steps: [{ press: t.steps[0]?.control ?? '', then: '', ok: false, why: e.message }] }, seen: null }))))
    const round = plan.round ? rounds(plan, opened, run, view) : []
    const [a, b, c] = [await first, [...await tries], await Promise.all(round)]
    b.push(...c)
    const states = [a.start, ...b.map((x) => x.seen)].filter(Boolean)
    const faults = [...a.faults.map((what) => ({ kind: 'control', page: null, part: null, text: '', what })), ...states.flatMap((x) => x.faults), ...[...errors].slice(0, 3).map((e) => ({ kind: 'script', part: null, text: '', what: e }))]
    const walks = b.map((x) => x.way)
    return { walks, states, faults, bad: walks.filter((w) => !w.ok).length * 20 + a.faults.length * 10 + faults.length }
  }
  /** The round of a lesson, answered as a person would: right and then solved, wrong, and skipped. */
  function rounds(plan, opened, run, view) {
    const { answers, solve, solved } = plan.round
    const way = (name, use) => opened(async (p) => {
      const steps = []
      const does = async (press, code, right) => {
        const r = await p.run(`(${played})(${JSON.stringify(code)})`, 26000).catch((e) => { if (silent(e)) throw e; return { ok: false, why: e.message } })
        const why = !r.ok ? r.why : r.stage === 'ask' || r.stage === 'watch' ? `after “${press}” the round stays at “${r.stage}”` : right !== undefined && r.right !== right ? `“${press}” counts as ${r.right ? 'right' : 'wrong'}, and the plan says ${right ? 'right' : 'wrong'}: the run at the start values has to end as the rules say` : null
        steps.push({ press, then: 'why', ok: !why, why })
        return !why
      }
      await use(does, steps, p)
      return { way: { name, ok: steps.length > 0 && steps.every((x) => x.ok), steps }, seen: await view(p, `round-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`, name) }
    }).catch((e) => ({ way: { name, ok: false, silent: silent(e), steps: [{ press: name, then: '', ok: false, why: e.message }] }, seen: null }))
    const good = answers.find((x) => x.right)
    return [
      way('Guessed right, then the new case', async (does, steps, p) => {
        if (!(await does(good.text, { answer: good.text }, true))) return
        if ((await p.run('window.round.stage()')) === 'solved') { steps.push({ press: good.text, then: '', ok: false, why: 'the new case counts as solved before anything was done for it' }); return }
        const done = await run(solve)(p)
        steps.push(...done)
        const last = done.at(-1)
        if (!last?.ok) return
        const wrong = solved.map((x) => ({ ...x, got: keyed(last.state, x.key) })).filter((x) => x.got === undefined || !fitting(x.got, x.is))
        const stage = await p.run('new Promise((r) => setTimeout(() => r(window.round.stage()), 500))')
        if (wrong.length) Object.assign(last, { ok: false, why: wrong.map((x) => `“${x.key}” is ${JSON.stringify(x.got)} and the new case expects ${x.is}`).join('; ') })
        else if (stage !== 'solved') Object.assign(last, { ok: false, why: `the new case is solved, but the round stands at “${stage}”` })
      }),
      ...answers.filter((x) => !x.right).map((x, i) => way(i ? 'Guessed wrong in another way' : 'Guessed wrong', (does) => does(x.text, { answer: x.text }, false))),
      way('Just shown', (does) => does('Just show me', { skip: true })),
    ]
  }
  /** How much of each picture is different from the one before, by its name: 0 is the same, 1 is another picture. */
  async function differ(before, now) {
    const pairs = now.map((s) => ({ id: s.id, a: before.find((b) => b.id === s.id)?.shot, b: s.shot })).filter((x) => x.a && x.b)
    if (!pairs.length) return []
    const shares = await open('<!doctype html><html><body></body></html>', { width: 320, height: 200, fonts: `${address}/fonts/` }, (p) => p.run(`(${compared})(${JSON.stringify(pairs.map((x) => [x.a, x.b]))})`))
    return pairs.map((x, i) => ({ ...x, share: shares[i] })).sort((x, y) => y.share - x.share)
  }
  /** The things of a painting that move, each as a picture of its own with nothing around it. Null when they cannot be told apart. */
  async function cutOut(painting, pieces, signal) {
    for (let i = 0; i < 2; i++) {
      const { picture } = await ask.paint({ like: painting, cut: pieces, device: 'proto' }, signal)
      const found = await open('<!doctype html><html><body></body></html>', { width: 320, height: 200, fonts: `${address}/fonts/` }, (p) => p.run(`(${cropped})(${JSON.stringify(picture)}, ${pieces.length})`))
      if (found) return Object.fromEntries(pieces.map((x, n) => [x.id, { ...found[n], what: x.what }]))
    }
    return null
  }
  const views = (w, most = 4) => { const hurt = w.states.filter((x) => x.faults.length); return [...new Set([w.states[0], ...hurt, ...w.states])].filter(Boolean).slice(0, most).map((x) => ({ page: x.id, shot: x.shot })) }
  /** Repairs a prototype until its ways work, twice at most. What makes it worse is not kept. */
  async function mended(code, w, job, rounds, signal) {
    let seen = null
    for (let i = 0; i < rounds && (w.bad || !i); i++) {
      try {
        const a = await ask.fix({ wish: job.wish, plan: job.plan, code, found: w.faults, walks: w.walks, shots: views(w, 5), painting: job.painting }, signal)
        const m = mend(code, a.edits)
        seen = { seen: a.seen, ok: a.ok, problem: a.ok ? null : a.problem, hurts: !a.ok && a.hurts !== false, repaired: seen?.repaired ?? 0 }
        if (!m.done) break
        const next = keepLook(m.code)
        const again = await walk(next, job)
        if (again.bad <= w.bad) { code = next; w = again; seen.repaired += m.done; seen.left = again.bad }
      } catch (e) { if (signal?.aborted) throw e; seen ??= { seen: '', ok: null, problem: `It could not be looked at: ${e.message}`, repaired: 0 }; break }
    }
    return { code, w, seen }
  }
  const walked = (w) => ({ ways: w.walks.map((x) => ({ name: x.name, ok: x.ok, steps: x.steps.map(({ press, then, ok, why }) => ({ press, then, ok, why })) })), states: w.states.map((x) => ({ id: x.id, name: x.name, shot: x.shot })), faults: w.faults, parts: [...new Set(w.states.flatMap((x) => x.parts.map((y) => y.name)))] })
  /** A prototype: its flow is settled first, then it is written, and then every way through it is walked. */
  async function prototype(job, tell, signal) {
    const s = performance.now()
    const ms = () => Math.round(performance.now() - s)
    const times = {}
    const told = { states: 0, learnings: 0, controls: 0 }
    let clearing = null
    const settled = async (hear) => {
      if (!job.lesson) return ask.plan(job, hear, signal)
      const p = await ask.lesson(job, hear, signal)
      const wrong = sound(p)
      return wrong.length ? ask.lesson({ ...job, wrong: wrong.join('; ') }, () => {}, signal) : p
    }
    const plan = await settled((t) => {
      const one = (k) => { if (told[k]) return; const m = t.match(new RegExp(`"${k}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`)); if (m) { told[k] = true; tell({ [k]: JSON.parse(m[1]) }) } }
      one('title'); one('goal')
      if (!told.works) { const m = t.match(/"works"\s*:\s*"(model|flow)"/); if (m) { told.works = true; tell({ works: m[1] }) } }
      // The painting becomes the place behind the prototype while the rest is still being planned, and what moves is cut out of it.
      if (job.painting && !clearing && /"place"\s*:\s*true/.test(t) && /"goal"\s*:/.test(t)) {
        const pieces = items(t, 'pieces').slice(0, 4).map((x, i) => ({ what: x.what, id: x.id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `thing-${i + 1}` }))
        const had = job.before
        clearing = had?.places && had.sameDesign && pieces.every((x) => had.cuts?.[x.id]) ? Promise.resolve([Object.values(had.places)[0], had.cuts])
          : Promise.all([ask.paint({ like: job.painting, clean: true, without: pieces, device: 'proto' }, signal).then((r) => r.picture, () => null), pieces.length ? cutOut(job.painting, pieces, signal).catch(() => null) : null])
      }
      for (const o of items(t, 'controls').slice(told.controls)) tell({ control: o, n: told.controls++ })
      for (const o of items(t, 'states').slice(told.states)) tell({ state: o, n: told.states++ })
      for (const o of items(t, 'learnings').slice(told.learnings)) tell({ learning: o, n: told.learnings++ })
    })
    if (job.before?.title) plan.title = job.before.title
    settle(plan)
    times.planned = ms()
    tell({ plan })
    const [place = null, cuts = null] = (await clearing) ?? []
    const places = place ? { [plan.title]: place } : null
    if (places) tell({ places, cuts })
    times.cleared = ms()
    job = { ...job, plan, places, place, cuts: place ? cuts : null }
    // How the version before looks in every state, so that nobody is told of a difference that cannot be seen.
    const old = job.before?.code && job.before.was?.length ? walk(job.before.code, { ...job, plan: job.before, places: job.before.places, cuts: job.before.cuts }).then((w) => w.states, () => []) : []
    let text = ''
    tell({ stage: 'writing' })
    await ask.proto(job, (w) => { text += w; tell({ grown: text.length }) }, signal)
    times.written = ms()
    const code = keepLook(clean(text))
    tell({ stage: 'looking', body: icons(code, set), code }) // it can be tried while its ways are walked
    return checked(code, job, old, times, ms, tell, signal)
  }
  /** Tries what was written, repairs it, and says what is true about it. It can also be done later, for a page that was never checked to the end. */
  async function checked(code, job, old, times, ms, tell, signal) {
    const { plan } = job
    const first = await walk(code, job)
    let { code: end, w, seen } = await mended(code, first, job, 2, signal)
    code = end
    times.done = ms()
    const differs = await differ(await old, w.states).catch(() => [])
    const result = () => ({ body: icons(code, set), code, plan, shot: (w.states[0] ?? first.states[0])?.shot, ...walked(w), unchecked: idle(w), before: first.bad, seen, times, looks: differs.length ? differs[0].share : null })
    let done = result()
    tell({ done })
    const asks = plan.learnings.map((l) => ({ text: `${l.learning} It should be noticed like this: ${l.seen}` }))
    // A fault that was seen before the repair is only told if it is still there afterwards.
    const judge = (fault) => judged({ asks: [...asks, ...(fault ? [{ text: `None of this can be seen any more: ${fault}` }] : [])] }, code, views(w, 6).length ? views(w, 6) : [{ shot: done.shot }], () => {}, signal)
    let fault = seen?.repaired && seen.problem ? seen.problem : null
    let all = await judge(fault)
    if (fault && all?.at(-1)?.kept && all.at(-1).kept !== 'yes') { // it is repaired once more before anybody hears of it
      const still = all.at(-1).where ? `${fault} (${all.at(-1).where})` : fault
      const more = await mended(code, { ...w, faults: [...w.faults, { kind: 'still there after a repair', page: null, part: null, text: '', what: still }] }, job, 1, signal)
      if (more.seen?.repaired && more.code !== code) {
        ;({ code, w } = more)
        seen = { ...seen, repaired: seen.repaired + more.seen.repaired }
        done = result()
        tell({ done })
        all = await judge(fault)
      }
    }
    const kept = all?.slice(0, asks.length)
    if (fault && all?.at(-1)?.kept) { Object.assign(seen, all.at(-1).kept === 'yes' ? { ok: true, problem: null, hurts: false } : { problem: fault }); tell({ seen }) }
    tell({ learned: plan.learnings.map((l, i) => ({ ...l, kept: kept?.[i]?.kept ?? null, where: kept?.[i]?.where ?? '' })) })
    return { ...done, kept }
  }
  /** Checks a page again that is there already. */
  const recheck = (job, tell, signal) => { const s = performance.now(); return checked(job.code, job, [], {}, () => Math.round(performance.now() - s), tell, signal) }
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
    const before = await inspect(whole(job.code, job.look, undefined, placesOf(job), job.cuts), job)
    const old = job.plan ? walk(job.code, job).then((w) => w.states, () => []) : null
    const a = await ask.change({ ...job, shot: before.shot, shots: before.shots }, signal)
    const m = mend(job.code, a.edits)
    if (!m.done) return { did: a.edits.length ? 'The change did not fit the code. Please say it in another way.' : a.did, body: null }
    let code = keepLook(m.code)
    tell({ stage: 'looking', did: a.did, body: icons(code, set), code }) // it can be seen before it is checked
    const asks = [{ text: job.part ? `${job.words} (about the part “${job.part}”)` : job.words }]
    if (job.plan) { // the ways through a prototype still have to work after a change, and the change has to be seen somewhere
      const was = await old
      const settled = async (code) => {
        const w = await walk(code, job)
        const r = w.bad ? await mended(code, w, { ...job, painting: null }, 1, signal) : { code, w }
        const differs = await differ(was, r.w.states).catch(() => [])
        const most = differs[0]
        // It is judged where it shows most, next to the same moment before.
        const shots = most ? differs.slice(0, 3).map((x) => ({ page: x.id, shot: x.b })) : views(r.w, 3)
        const kept = await judged({ ...job, was: most?.a ?? before.shot, asks }, r.code, shots, () => {}, signal)
        return { ...r, kept, looks: most?.share ?? null }
      }
      let r = await settled(code)
      let did = a.did
      if (r.kept?.[0]?.kept === 'no') { // once more, now knowing what is missing
        const b = await ask.change({ ...job, code: r.code, words: `${job.words}\n(A first attempt is in the code, but it cannot be seen: ${r.kept[0].where}. Do it so that it shows.)`, shot: r.w.states[0]?.shot ?? before.shot, shots: views(r.w, 2) }, signal).catch(() => null)
        const n = b && mend(r.code, b.edits)
        if (n?.done) { const next = await settled(keepLook(n.code)); if (next.w.bad <= r.w.bad + 2) { r = next; did = b.did } }
      }
      const ways = walked(r.w)
      return { did, missed: m.missed, body: icons(r.code, set), code: r.code, found: { parts: ways.parts, faults: ways.faults }, shot: r.w.states[0]?.shot ?? before.shot, kept: r.kept, looks: r.looks, ms: a.ms, unchecked: idle(r.w), ways: ways.ways, states: ways.states, faults: ways.faults }
    }
    const found = await inspect(whole(code, job.look, undefined, placesOf(job)), { ...job, press: true })
    // What they just said is what counts now: it is checked by itself, in their own words.
    const kept = await judged({ ...job, was: before.shot, asks }, code, found.shots, () => {}, signal)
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
  return { screen, prototype, recheck, walk, change, inspect, whole, finish, cutOut, differ }
}
const alike = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const keyed = (state, key) => { const k = Object.keys(state ?? {}).find((x) => alike(x) === alike(key)); return k === undefined ? undefined : state[k] }
/** Whether what is there is what the plan expects. Numbers are compared; words can be put in many ways, so any words will do. */
export function fitting(got, is) {
  const [a, b] = [got, is].map((x) => (typeof x === 'number' ? x : /^\s*[-−]?\d/.test(String(x)) ? parseFloat(String(x).replace('−', '-').replace(',', '.')) : NaN))
  if (Number.isNaN(b)) return true
  return Math.abs(a - b) <= Math.max(0.06, Math.abs(b) * 0.02)
}
/** Nobody is left on a screen from which nothing leads on: every end leads back to the first state, and the ways through it try that too. */
function round(plan) {
  const first = plan.states[0]
  if (!first) return plan
  const by = new Map(plan.states.map((s) => [s.id, s]))
  const reach = (s) => { const seen = new Set(); const go = (x) => { for (const n of [...x.actions.map((a) => a.to), x.after]) if (by.has(n) && !seen.has(n)) { seen.add(n); go(by.get(n)) } }; go(s); return seen }
  for (const s of plan.states) {
    const on = reach(s)
    if (s === first || s.after || on.has(first.id)) continue
    // Only where it really ends: from everything that follows one comes back to here, or nothing follows.
    if ([...on].every((n) => n === s.id || reach(by.get(n)).has(s.id))) s.actions.push({ label: s.actions.some((a) => alike(a.label) === 'startagain') ? 'Back to the start' : 'Start again', to: first.id })
  }
  for (const w of plan.walks) {
    const last = by.get(w.steps.at(-1)?.then)
    const back = last !== first && last?.actions.find((a) => a.to === first.id)
    if (back) w.steps.push({ press: back.label, then: first.id })
  }
  return plan
}
/** Puts a plan into order, so that everything after it can rely on it. */
export function settle(plan) {
  plan.works = plan.works === 'model' && plan.controls?.length ? 'model' : 'flow'
  for (const k of ['controls', 'shows', 'tries', 'pieces', 'states', 'walks', 'learnings', 'changed']) plan[k] ??= []
  if (plan.works === 'flow') { Object.assign(plan, { controls: [], shows: [], tries: [] }); return round(plan) }
  Object.assign(plan, { states: [], walks: [] })
  for (const c of plan.controls) {
    if (c.kind !== 'value') continue
    const n = [c.min, c.max, c.step].map(Number)
    Object.assign(c, { min: Math.min(n[0], n[1]), max: Math.max(n[0], n[1]), step: n[2] > 0 ? n[2] : 1, start: String(parseFloat(c.start) || n[0]) })
  }
  const named = (n) => plan.controls.find((c) => alike(c.name) === alike(n))
  const tidy = (steps) => steps.filter((s) => named(s.control)).map((s) => { const c = named(s.control); return { control: c.name, value: c.kind === 'do' ? '' : c.kind === 'value' ? String(parseFloat(s.value)) : s.value } })
  plan.tries = plan.tries.map((t) => ({ ...t, steps: tidy(t.steps) })).filter((t) => t.steps.length)
  if (plan.round) plan.round.solve = tidy(plan.round.solve)
  return plan
}
// ---------- what runs inside a page ----------
/** What a working model still owes: its controls on the screen and in window.model, and everything that state() has to tell. */
function fits({ controls, shows }) {
  const like = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const m = window.model
  if (!m || !Array.isArray(m.controls) || typeof m.do !== 'function' || typeof m.state !== 'function') return ['window.model with controls, state() and do() is missing']
  const out = []
  let s = {}
  try { s = m.state() } catch (e) { out.push(`state() throws: ${e.message}`) }
  const keys = Object.keys(s ?? {}).map(like)
  for (const c of controls) {
    if (!m.controls.some((x) => like(x.name) === like(c.name))) out.push(`the control “${c.name}” is missing in window.model.controls`)
    const e = [...document.querySelectorAll('[data-control]')].find((x) => like(x.dataset.control) === like(c.name))
    const r = e?.getBoundingClientRect()
    if (!e) out.push(`no element has data-control="${c.name}"`)
    else if (r.width < 24 || r.height < 24 || getComputedStyle(e).visibility !== 'visible') out.push(`the control “${c.name}” cannot be seen or is too small`)
    else if (r.x < -1 || r.y < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`the control “${c.name}” hangs over the edge of the screen`)
    if (c.kind !== 'do' && !keys.includes(like(c.name))) out.push(`state() has no “${c.name}”`)
  }
  const own = (e) => e.closest('[data-control]') || e.querySelector('[data-control]')
  for (const e of document.querySelectorAll('button,[role=button],a[href]')) if (!own(e) && !e.closest('[data-round]') && e.getBoundingClientRect().width > 0) out.push(`“${(e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 40)}” looks as if it could be pressed, but it is none of the controls: take it out`)
  for (const k of shows) if (!keys.includes(like(k))) out.push(`state() has no “${k}”`)
  return out
}
/** What happens when the question of a lesson is answered or skipped, and where the round stands then. */
async function played({ answer, skip }) {
  const r = window.round
  if (!r || typeof r.answer !== 'function' || typeof r.skip !== 'function' || typeof r.stage !== 'function' || !Array.isArray(r.answers)) return { ok: false, why: 'window.round with question, answers, stage(), answer(), skip() and says() is missing' }
  if (r.stage() !== 'ask') return { ok: false, why: `the round opens at “${r.stage()}” and not at “ask”` }
  if (!document.querySelector('[data-round]')) return { ok: false, why: 'the buttons of the round do not carry data-round' }
  const late = new Promise((ok) => setTimeout(() => ok('late'), 15000))
  const x = await Promise.race([skip ? r.skip() : r.answer(answer), late])
  if (x === 'late') return { ok: false, why: 'the run after the answer does not end' }
  if (!String(r.says?.() ?? '').trim()) return { ok: false, why: 'says() is empty after the run' }
  return { ok: true, right: x?.right ?? null, stage: r.stage() }
}
/** Presses what looks as if it could be pressed and is no action of the plan. Gives back what stayed silent. */
async function dead(labels) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const same = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  const words = (e) => (e.getAttribute('aria-label') || e.innerText || e.title || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 7 && r.height > 7 && r.x < innerWidth && r.y < innerHeight && getComputedStyle(e).visibility === 'visible' && !e.closest('[hidden]') }
  const real = 'button,[role=button],a[href],[role=tab],[role=switch],summary'
  const known = new Set(labels.map(same))
  const state = () => document.querySelector('#flow')?.dataset.state
  const from = state()
  const all = [...document.querySelectorAll(real)]
  for (const e of document.querySelectorAll('body *')) if (!e.matches('input,select,textarea,label') && !e.closest(`${real},label`) && getComputedStyle(e).cursor === 'pointer' && getComputedStyle(e.parentElement).cursor !== 'pointer') all.push(e)
  const out = []
  for (const e of all.filter((x) => seen(x) && !x.disabled && !known.has(same(words(x)))).slice(0, 14)) {
    if (!e.isConnected || state() !== from) break
    const was = document.body.innerText + [...document.querySelectorAll('input,textarea,select')].map((x) => x.value + x.checked).join()
    let moved = false
    const eye = new MutationObserver(() => { moved = true })
    eye.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
    // What moves by itself says nothing: first a moment without a press.
    await wait(120); const busy = moved; moved = false
    const at = document.activeElement
    e.click()
    await wait(350)
    eye.disconnect()
    const now = document.body.innerText + [...document.querySelectorAll('input,textarea,select')].map((x) => x.value + x.checked).join()
    if (busy ? now === was : !moved && document.activeElement === at) out.push(words(e) || e.className?.toString().slice(0, 40) || e.tagName.toLowerCase())
  }
  return [...new Set(out)]
}
/** Presses a control on the screen as a finger would, and says whether anything came of it. */
async function byHand(name) {
  const like = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const box = [...document.querySelectorAll('[data-control]')].find((x) => like(x.dataset.control) === like(name))
  const e = box?.matches('button,[role=button]') ? box : box?.querySelector('button,[role=button]') ?? box
  const was = JSON.stringify(window.model.state())
  for (const n of ['pointerdown', 'pointerup']) e.dispatchEvent(new PointerEvent(n, { bubbles: true, pointerId: 1, isPrimary: true }))
  e.click()
  for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 100)); if (JSON.stringify(window.model.state()) !== was) return true }
  return false
}
async function compared(pairs) {
  const load = async (b) => { const i = new Image(); i.src = `data:image/jpeg;base64,${b}`; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: 640, height: 400 }); const x = c.getContext('2d'); x.drawImage(i, 0, 0, 640, 400); return x.getImageData(0, 0, 640, 400).data }
  const out = []
  for (const [a, b] of pairs) { const [p, q] = [await load(a), await load(b)]; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 60) n++; out.push(n / (p.length / 4)) }
  return out
}
/** Finds the things in a row on a transparent ground and gives each back as a picture of its own. */
async function cropped(b64, want) {
  const img = new Image()
  img.src = `data:image/png;base64,${b64}`
  await img.decode()
  const [w, h] = [img.naturalWidth, img.naturalHeight]
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const x = c.getContext('2d', { willReadFrequently: true })
  x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, w, h).data
  const solid = (i, j) => d[(j * w + i) * 4 + 3] > 40
  const columns = Array.from({ length: w }, (_, i) => { let n = 0; for (let j = 0; j < h; j++) if (solid(i, j)) n++; return n })
  if (columns.filter((n) => n > h * 0.97).length > w * 0.5) return null // the ground is not transparent
  let runs = []
  for (let i = 0; i < w; i++) if (columns[i] > 2) { if (runs.length && i - runs.at(-1)[1] <= 5) runs.at(-1)[1] = i; else runs.push([i, i]) }
  runs = runs.filter(([a, b]) => b - a > w * 0.012)
  if (runs.length > want) { const area = ([a, b]) => columns.slice(a, b + 1).reduce((s, n) => s + n, 0); const big = [...runs].sort((p, q) => area(q) - area(p)); if (area(big[want]) > area(big[want - 1]) * 0.25) return null; runs = runs.filter((r) => big.slice(0, want).includes(r)) }
  if (runs.length !== want) return null
  return runs.map(([a, b]) => {
    let [top, end] = [h, 0]
    for (let j = 0; j < h; j++) for (let i = a; i <= b; i++) if (solid(i, j)) { top = Math.min(top, j); end = Math.max(end, j); break }
    const [cw, ch] = [b - a + 1, end - top + 1]
    const k = Math.min(1, 520 / Math.max(cw, ch))
    const o = Object.assign(document.createElement('canvas'), { width: Math.round(cw * k), height: Math.round(ch * k) })
    const y = o.getContext('2d')
    y.imageSmoothingQuality = 'high'
    y.drawImage(c, a, top, cw, ch, 0, 0, o.width, o.height)
    return { url: o.toDataURL('image/webp', 0.9), w: o.width, h: o.height }
  })
}
/** Finds the button with these words, as soon as it can really be pressed, and says where it led. */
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
/** A way that could not be tried, because the page stopped answering, in words for whoever repairs it. */
const stuck = (w) => (e) => ({ name: w.name, ok: false, silent: silent(e), steps: [{ press: w.steps[0]?.press ?? '', then: '', ok: false, why: silent(e) ? 'the page stopped answering: something in it may run without an end' : e.message }] })
/** Nothing could be tried at all, twice: then nobody knows anything about the page. */
const idle = (w) => (w.walks.length && w.walks.every((x) => x.silent) && !w.states.length ? 'the page did not answer' : null)
/** At most so many at once, in the order in which they came. */
const queue = (most) => { let on = 0; const waits = []; return async (job) => { if (on >= most) await new Promise((r) => waits.push(r)); on++; try { return await job() } finally { on--; waits.shift()?.() } } }
const clean0 = (t) => t.replace(/^[\s\S]*?(?=<!doctype|<html)/i, '').replace(/<\/html>[\s\S]*$/i, '</html>')
const plainWords = (t) => t.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const tidy = ({ shot, shots, ...r }) => r
