// The sky of one hour, drawn: what it looks like, how warm it is, and how likely rain or snow. The day away (live-trip-card.ts) and the forecast
// they ask for (live-weather-card.ts) are drawn alike.
import { make } from '../src/next/self/things/thing.ts'
import type { SkyHour } from './live-ask.ts'
import { draw } from './live-trip-map.ts'
import { clock } from './live-week-rules.ts'

const SUN = () => draw('circle', { cx: 9, cy: 9, r: 4.5, class: 'live-sky-sun' })
const MOON = () => draw('path', { d: 'M15.5 5.6a7 7 0 1 0 3.2 9.2A6 6 0 0 1 15.5 5.6Z', class: 'live-sky-moon' })
const CLOUD = () =>
  draw('path', { d: 'M8 18a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.4A3.4 3.4 0 0 1 17.6 18Z', class: 'live-sky-cloud' })
const drops = (kind: string, ...xs: number[]) =>
  xs.map((x) => draw('path', { d: `M${String(x)} 20.5v${kind === 'snow' ? '.01' : '2.5'}`, class: `live-sky-${kind}` }))
const SKY: Readonly<Record<SkyHour['sky'], () => readonly SVGElement[]>> = {
  clear: () => [draw('circle', { cx: 12, cy: 12, r: 6, class: 'live-sky-sun' })],
  'some clouds': () => [SUN(), CLOUD()],
  cloudy: () => [CLOUD()],
  fog: () => [6, 11, 16].map((y) => draw('path', { d: `M4 ${String(y)}h16`, class: 'live-sky-fog' })),
  rain: () => [CLOUD(), ...drops('rain', 9, 13, 17)],
  snow: () => [CLOUD(), ...drops('snow', 9, 13, 17)],
  thunder: () => [CLOUD(), draw('path', { d: 'M13 16l-2.5 4h3L12 23', class: 'live-sky-bolt' })],
}
/** `isWhole`: «0:00», where there is room for it. */
export function hourOf({ hour, temp, sky, wet }: SkyHour, isWhole = false): HTMLElement {
  const isNight = hour % 24 < 6 || hour % 24 >= 20
  const svg = draw(
    'svg',
    { viewBox: '0 0 24 24', role: 'img', 'aria-label': sky },
    ...(isNight && sky === 'clear' ? [MOON()] : SKY[sky]()),
  )
  const isWet = wet !== null && wet >= 20
  return make(
    'li',
    { title: `${clock(hour)}: ${sky}` },
    make('span', {}, isWhole ? clock(hour % 24) : String(hour % 24)),
    svg,
    make('b', {}, temp === null ? '' : `${String(Math.round(temp))}°`),
    make('small', {}, isWet ? `${String(wet)}%` : ''),
  )
}
