// The sky of an hour, as one sees it at a glance: drawn, how warm it is, and how likely it gets wet.
import { make } from './thing.ts'

export type Sky = 'clear' | 'clouds' | 'cloudy' | 'rain' | 'snow'
export interface SkyHour {
  at: string
  sky: Sky
  /** Degrees. */
  warm: number
  isDark?: boolean
}
const SVG = 'http://www.w3.org/2000/svg'
function shape(tag: string, is: Readonly<Record<string, string | number>>, ...within: readonly Node[]): SVGElement {
  const el = document.createElementNS(SVG, tag)
  for (const [name, value] of Object.entries(is)) el.setAttribute(name, String(value))
  el.append(...within)
  return el
}
const CLOUD = 'M8 17.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.4 3.4 3.4 0 0 1-.6 6.6Z'
const sun = (x: number, y: number, r: number) => shape('circle', { cx: x, cy: y, r, class: 'self-sun' })
const moon = () => shape('path', { d: 'M15.5 5.6a7 7 0 1 0 3.2 9.2A6 6 0 0 1 15.5 5.6Z', class: 'self-moon' })
const cloud = () => shape('path', { d: CLOUD, class: 'self-cloud' })
const drops = (kind: 'rain' | 'snow') =>
  [9, 13, 17].map((x) =>
    shape('path', { d: `M${String(x)} 20.4v${kind === 'snow' ? '.01' : '2.4'}`, class: `self-${kind}` }),
  )
const DRAWN: Readonly<Record<Sky, (isDark: boolean) => readonly SVGElement[]>> = {
  clear: (isDark) => [isDark ? moon() : sun(12, 12, 6)],
  clouds: (isDark) => [isDark ? moon() : sun(9, 9, 4.5), cloud()],
  cloudy: () => [cloud()],
  rain: () => [cloud(), ...drops('rain')],
  snow: () => [cloud(), ...drops('snow')],
}
const SAID: Readonly<Record<Sky, string>> = {
  clear: 'clear',
  clouds: 'some clouds',
  cloudy: 'cloudy',
  rain: 'rain',
  snow: 'snow',
}
export const skyOf = ({ at, sky, warm, isDark = false }: SkyHour): HTMLElement =>
  make(
    'li',
    {},
    make('span', {}, at),
    shape('svg', { viewBox: '0 0 24 24', role: 'img', 'aria-label': SAID[sky] }, ...DRAWN[sky](isDark)),
    make('b', {}, `${String(warm).replace('-', '−')}°`),
  )
