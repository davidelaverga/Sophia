// One screen from the wish to the finished piece: written, measured, looked at, repaired, measured again.
import { open } from './camera.mjs'
import { measuring, pressing } from './check.mjs'
import { adopt, clean, frame, icons, values } from './kit.mjs'
import { DEVICE, mend } from './models.mjs'

export function maker({ ask, fonts, set, address }) {
  const at = (f) => `${address}/fonts/${f}`
  /** Opens the screen, takes a picture and measures it. Pressing comes last, because it changes things. */
  async function inspect(html, { device, look, names = [], facts = [], plain = false, press = false }) {
    const d = DEVICE[device]
    const v = look && values(look)
    return open(html, { ...d, fonts: `${address}/fonts/` }, async (p) => {
      const shot = await p.shot({ quality: 88 })
      const r = await p.run(measuring({ ...d, scrolls: plain ? 'down' : false, palette: v ? Object.values(v.colours) : [], families: v ? [v.head, v.text, v.mono] : [], names, facts }))
      const pressed = press ? await p.run(pressing).catch(() => null) : null
      return { ...r, shot, pressed, faults: [...r.faults, ...[...new Set(p.errors)].slice(0, 3).map((e) => ({ kind: 'script', part: null, text: '', what: e }))] }
    })
  }
  const whole = (body, look, title) => frame({ look, body: icons(body, set), fonts, at, from: address, title })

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
      return { html, found, times }
    }
    await ask.write(job, word, signal)
    times.written = ms()
    let code = clean(text)
    const found = await inspect(whole(code, job.look), job)
    times.checked = ms()
    tell({ stage: 'looking', body: icons(code, set), ms: times.checked }) // it already works, so it can be shown
    const first = found
    // While Sophia looks, every control is pressed once. If nothing is repaired, that was the last look.
    const pressing = inspect(whole(code, job.look), { ...job, press: true }).catch(() => found)
    let last = null
    let seen = null
    try {
      seen = await ask.see({ ...job, found: found.faults, code, shot: found.shot }, signal)
      times.seen = ms()
      const m = mend(code, seen.edits)
      if (m.done) {
        const again = await inspect(whole(m.code, job.look), { ...job, press: true })
        // A repair is only kept when it does not make things worse.
        if (again.faults.length <= first.faults.length) { code = m.code; last = again; seen.repaired = m.done }
      }
    } catch (e) { if (signal?.aborted) throw e; seen = { seen: '', ok: null, problem: `She could not look at it: ${e.message}`, edits: [] } }
    last ??= await pressing
    times.done = ms()
    const done = { body: icons(code, set), found: tidy(last), before: first.faults.length, seen: { seen: seen.seen, ok: seen.ok, problem: seen.problem, repaired: seen.repaired ?? 0 }, times }
    tell({ done })
    return { ...done, code, shot: last.shot, first: first.faults }
  }
  return { screen, inspect, whole }
}
const clean0 = (t) => t.replace(/^[\s\S]*?(?=<!doctype|<html)/i, '').replace(/<\/html>[\s\S]*$/i, '</html>')
const tidy = ({ shot, ...r }) => r
