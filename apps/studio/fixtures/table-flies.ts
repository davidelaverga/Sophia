// The two gears, lying as a drawing where the toy stood, go to the sheets they are cut from (table-ready.ts): each on its own way, as the same line all along,
// and is the drawing on its sheet once it is there. While they are on their way the sheet follows its own, wherever that is by then.
import type { Gears } from './gears/figure.ts'
import { BIG, cutOf, pathOf } from './gears/shape.ts'
import type { PartId } from './gears/finish.ts'
import { SHEET } from './table-content.ts'

const SVG = 'http://www.w3.org/2000/svg'
interface Goes {
  path: SVGPathElement
  from: { x: number; y: number; k: number }
  to: HTMLElement
  /** When it leaves, for they do not all go at once. */
  after: number
}
const TAKES = 900
const smooth = (x: number) => {
  const k = Math.min(1, Math.max(0, x))
  return k * k * (3 - 2 * k)
}
const FILLS: Readonly<Record<PartId, string>> = { small: '#e2573f', big: '#cfc8f4' }

/** As they are drawn now, laid over the page. */
function laid(figure: Gears, to: Readonly<Record<PartId, HTMLElement>>): { svg: SVGSVGElement; all: readonly Goes[] } {
  const svg = document.createElementNS(SVG, 'svg')
  svg.classList.add('self-cuts-fly')
  svg.ariaHidden = 'true'
  const { teeth, angles } = figure.turning
  const all = (['big', 'small'] as const).flatMap((which, i): Goes[] => {
    const at = figure.at(which)
    if (!at) return []
    const path = document.createElementNS(SVG, 'path')
    // The page counts down, and the model up.
    path.setAttribute('d', pathOf(cutOf(which === 'big' ? BIG : teeth), 1, -angles[which]))
    path.setAttribute('fill', FILLS[which])
    path.setAttribute('fill-rule', 'evenodd')
    path.setAttribute('stroke', '#17161c')
    path.setAttribute('vector-effect', 'non-scaling-stroke')
    path.setAttribute('stroke-linejoin', 'round')
    svg.append(path)
    return [{ path, from: { ...at, k: figure.unit }, to: to[which], after: i * 160 }]
  })
  return { svg, all }
}
function puts({ path, from, to, after }: Goes, ms: number): boolean {
  const k = smooth((ms - after) / TAKES)
  const r = to.getBoundingClientRect()
  const end = { x: r.left + r.width / 2, y: r.top + r.height / 2, k: (r.width / SHEET.wide) * SHEET.unit }
  const at = (key: 'x' | 'y' | 'k') => from[key] + (end[key] - from[key]) * k
  // A little up on its way, as what is thrown is.
  const up = Math.sin(Math.PI * k) * -26
  path.setAttribute('transform', `translate(${String(at('x'))} ${String(at('y') + up)}) scale(${String(at('k'))})`)
  path.setAttribute('fill-opacity', String(1 - smooth(k * 1.5)))
  path.setAttribute('stroke-width', String(0.5 + 0.7 * smooth(k * 2)))
  path.setAttribute('stroke-opacity', String(smooth(k * 3)))
  return k >= 1
}
/** They are laid over the page at once; `goes` sends each to its sheet, and is told as it gets there. */
export function flies(
  figure: Gears,
  to: Readonly<Record<PartId, HTMLElement>>,
  there: () => void,
): { goes: () => void; ends: () => void } {
  const { svg, all } = laid(figure, to)
  document.body.append(svg)
  for (const one of all) puts(one, 0)
  let frame = 0
  const ends = () => {
    cancelAnimationFrame(frame)
    svg.remove()
  }
  const goes = () => {
    const began = performance.now()
    const step = () => {
      const are = all.map((one) => puts(one, performance.now() - began))
      if (are.every(Boolean)) {
        there()
        ends()
        return
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }
  return { goes, ends }
}
