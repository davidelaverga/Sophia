// What the person looks at, points at and presses on a page. It only finds out; what follows from it is decided elsewhere.
import { closure, controlsOf, partsOf } from './tale'

export type Shown = { id: number; question: string; title: string; code: string; vars: Record<string, unknown> }
export type Place = { id: number; part: string }
export type Box = { name: string; words: string[]; rect: DOMRect }

/** The element of a part. The parts on screen follow the order of root. */
export function element(e: Shown, part: string): HTMLElement | null {
  let list: Element | null | undefined = document.querySelector(`#e${e.id} .shown [data-theme] > *, #e${e.id} .shown > * > *`)
  while (list && list.children.length === 1) list = list.children[0]
  return (list?.children[partsOf(e.code).filter((n) => closure(e.code, n)).indexOf(part)] as HTMLElement) ?? null
}
const texts = (s: string) => [...s.matchAll(/\b(Title|Text|Caption)\("((?:[^"\\]|\\.)*)"/g)].map((m) => ({ kind: m[1]!, text: m[2]!.replace(/\\(.)/g, '$1') }))
export const titleOf = (e: Shown, part: string) => texts(closure(e.code, part)).find((t) => t.kind === 'Title')?.text ?? e.title
/** The written words of a part, without its title. */
export const wordsOf = (e: Shown, part: string) => texts(closure(e.code, part)).filter((t) => t.kind !== 'Title').map((t) => t.text).join(' ')

/** The part that is being read: the one that shows most of itself. Of two that show equally much, the one nearer to the reading line. */
export function reading(stage: HTMLElement, e: Shown): Place | null {
  const s = stage.getBoundingClientRect()
  const line = s.top + s.height * 0.4
  let best: { part: string; shows: number; far: number } | null = null
  for (const part of partsOf(e.code)) {
    const r = element(e, part)?.getBoundingClientRect()
    if (!r?.height) continue
    const seen = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top)
    if (seen <= 0) continue
    const shows = Math.max(seen / r.height, seen / s.height) // a tall part that fills the screen counts as whole
    const far = r.top <= line && r.bottom >= line ? 0 : Math.min(Math.abs(r.top - line), Math.abs(r.bottom - line))
    if (!best || shows > best.shows + 0.08 || (shows > best.shows - 0.08 && far < best.far)) best = { part, shows, far }
  }
  return best && { id: e.id, part: best.part }
}

/** What a press on a control changed, with the names the page gives them. */
export function moved(e: Shown, before: Record<string, unknown>): { part: string; name: string; from: string; to: string; value: unknown }[] {
  const controls = controlsOf(e.code, e.vars)
  // A control nobody has moved yet stands where the page puts it; hearing that for the first time is no move.
  const first = controlsOf(e.code, {})
  const old = (k: string) => before[k] ?? first[k]?.now
  return Object.keys(e.vars).filter((k) => k.startsWith('$') && String(e.vars[k]) !== String(old(k))).flatMap((k) => {
    const label = (v: unknown) => controls[k]?.options.find((o) => String(o.value) === String(v))?.label ?? (['string', 'number', 'boolean'].includes(typeof v) ? String(v) : '')
    const part = partsOf(e.code).find((p) => new RegExp(`\\${k}\\b`).test(closure(e.code, p)))
    return part ? [{ part, name: k.slice(1), from: label(old(k)), to: label(e.vars[k]), value: e.vars[k] }] : []
  })
}
/** Where the controls of a part stand. */
export const standing = (e: Shown, part: string) => Object.entries(controlsOf(closure(e.code, part), e.vars)).map(([k, c]) => `${k.slice(1)} is ${c.options.find((o) => String(o.value) === String(c.now))?.label ?? c.now}`).join(', ')

/** The named thing in a drawing under a point: a box with words in it, or a shape with its label close by. */
export function boxAt(target: Element | null, x: number, y: number): Box | null {
  const svg = target?.closest<SVGSVGElement>('.shown svg')
  if (!svg || svg.closest('button') || svg.getBoundingClientRect().width < 220) return null
  const all = svg.getBoundingClientRect()
  const within = (r: DOMRect, px: number, py: number) => px >= r.left && px <= r.right && py >= r.top && py <= r.bottom
  const labels = [...svg.querySelectorAll<SVGTextElement>('text')].filter((t) => t.checkVisibility({ opacityProperty: true })).map((t) => ({ text: t.textContent?.trim() ?? '', size: parseFloat(getComputedStyle(t).fontSize) || 0, weight: Number(getComputedStyle(t).fontWeight) || 400, r: t.getBoundingClientRect() })).filter((t) => t.text && t.r.width)
  const shapes = [...svg.querySelectorAll('rect, circle, ellipse, polygon, path')].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 14 && r.height > 14 && r.width * r.height < all.width * all.height * 0.4 && within(r, x, y)).sort((a, b) => a.width * a.height - b.width * b.height)
  const named = (rect: DOMRect, inside: typeof labels): Box => {
    // The name is the most prominent label; two lines of it belong together.
    const [top] = [...inside].sort((a, b) => b.weight * b.size - a.weight * a.size || a.r.top - b.r.top)
    const name = inside.filter((l) => l.size === top!.size && l.weight === top!.weight && Math.abs(l.r.top - top!.r.top) < top!.size * 1.6 * 1.3).map((l) => l.text).join(' ')
    return { name, words: inside.map((l) => l.text).filter((t) => !name.includes(t)), rect }
  }
  for (const r of shapes) {
    const inside = labels.filter((l) => within(r, l.r.left + 3, l.r.top + 3) && within(r, l.r.right - 3, l.r.bottom - 3))
    if (inside.length && inside.length < 9) return named(r, inside)
  }
  const on = labels.find((l) => within(l.r, x, y))
  if (on) return { name: on.text, words: [], rect: on.r }
  if (!shapes[0]) return null
  const r = shapes[0]
  const gap = (l: DOMRect) => Math.hypot(Math.max(0, l.left - r.right, r.left - l.right), Math.max(0, l.top - r.bottom, r.top - l.bottom))
  const [near] = labels.filter((l) => gap(l.r) < 26).sort((a, b) => gap(a.r) - gap(b.r))
  return near ? { name: near.text, words: [], rect: r } : null
}
/** The things in the drawings of a part whose names come up in a line that is spoken. */
export function named(part: HTMLElement, names: string[], say: string): Box[] {
  const low = say.toLowerCase()
  return names.filter((n) => n.length > 2 && low.includes(n.toLowerCase())).flatMap((n) => {
    const t = [...part.querySelectorAll<SVGTextElement>('svg text')].find((x) => x.textContent?.trim().toLowerCase() === n.toLowerCase())
    const r = t?.getBoundingClientRect()
    return (r && boxAt(t!, r.left + r.width / 2, r.top + r.height / 2)) || []
  }).slice(0, 3)
}
