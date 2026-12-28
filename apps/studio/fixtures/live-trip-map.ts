// Where it is and how one gets there: on Google's own map where the test was started with a key for it, and otherwise as a drawing of the
// way, which says that it is one. The route itself is the same, as it was looked up (live/travel.mjs).
import { make } from '../src/next/self/things/thing.ts'
import type { At } from './live-ask.ts'
import { ask } from './live-ask.ts'
import { groundOf, whoseGround, WoodMap, type Named } from './live-ground.ts'
import { points, type LatLng } from './live-trip-rules.ts'

export interface Mark {
  /** What stands on it: a number, or nothing for where they set off. */
  sign: string
  name: string
  at: Pick<At, 'lat' | 'lng'>
  isChosen: boolean
}
export interface View {
  marks: readonly Mark[]
  line: string
}
const SVG = 'http://www.w3.org/2000/svg'
export function draw(
  tag: string,
  is: Readonly<Record<string, string | number>>,
  ...within: readonly Node[]
): SVGElement {
  const el = document.createElementNS(SVG, tag)
  for (const [name, value] of Object.entries(is)) el.setAttribute(name, String(value))
  el.append(...within)
  return el
}

/* ── Google's own ── */
interface Box {
  extend: (at: Mark['at']) => Box
}
interface Sheet {
  fitBounds: (box: Box, padding: number) => void
}
interface Placed {
  setMap: (map: null) => void
}
interface Google {
  Map: new (el: HTMLElement, is: object) => Sheet & { addListener: (what: string, then: () => void) => void }
  Polyline: new (is: object) => Placed
  LatLngBounds: new () => Box
  AdvancedMarkerElement: new (is: object) => { map: Sheet | null }
}
declare global {
  interface Window {
    sophiaMaps?: () => void
    /** Google calls this where it doesn't take the key. */
    gm_authFailure?: () => void
  }
}
/** A map with signs of one's own needs a name; this one is Google's for trying it out. */
const NAMED = 'DEMO_MAP_ID'
let refused = false
const refusals = new Set<() => void>()
function loads(key: string): Promise<void> {
  return new Promise((done, fails) => {
    window.sophiaMaps = done
    window.gm_authFailure = () => {
      refused = true
      for (const each of refusals) each()
    }
    const src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=sophiaMaps`
    const script = make('script', { src, async: true })
    script.addEventListener('error', () => fails(new Error('Google’s map didn’t load')))
    document.head.append(script)
  })
}
const isGoogle = (is: object): is is Google => 'Map' in is && 'Polyline' in is && 'AdvancedMarkerElement' in is
const library = (is: unknown): is is { maps: { importLibrary: (name: string) => Promise<object> } } =>
  typeof is === 'object' && is !== null && 'maps' in is
async function begins(): Promise<Google | null> {
  const { key } = await ask('map', {})
  if (key === '') return null
  await loads(key)
  const its: unknown = Reflect.get(window, 'google')
  if (!library(its)) return null
  const parts = await Promise.all(['maps', 'marker', 'core'].map((one) => its.maps.importLibrary(one)))
  const all = Object.fromEntries(parts.flatMap((one) => Object.entries(one)))
  return isGoogle(all) ? all : null
}
let google: Promise<Google | null> | null = null
/** Loaded once, and only where a trip is shown. */
const theirs = (): Promise<Google | null> =>
  (google ??= begins()
    .catch(() => null)
    .then((is) => {
      // Where there is no key yet, there may be one later (live-connected.ts).
      if (!is) google = null
      return is
    }))
/** What Google shows of a place by itself, its photos among it (Places UI Kit); false where there is no key for it. */
export async function loadsPlaces(): Promise<boolean> {
  const its: unknown = (await theirs()) && Reflect.get(window, 'google')
  if (!library(its) || refused) return false
  return its.maps.importLibrary('places').then(
    () => true,
    () => false,
  )
}

/* ── A drawing of it ── */
const SIZE = { wide: 460, tall: 200, edge: 30 }
const upTo = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
/** Each place on the sheet, as a map would have it, and all of them in sight. */
export function placed(all: readonly LatLng[]): (at: LatLng) => readonly [number, number] {
  const [xs, ys] = [all.map(([, lng]) => (lng * Math.PI) / 180), all.map(([lat]) => -upTo(lat))]
  const [left, top] = [Math.min(...xs), Math.min(...ys)]
  const [w, h] = [Math.max(...xs) - left, Math.max(...ys) - top]
  const scale = Math.min((SIZE.wide - 2 * SIZE.edge) / (w || 1e-6), (SIZE.tall - 2 * SIZE.edge) / (h || 1e-6))
  const [dx, dy] = [(SIZE.wide - w * scale) / 2, (SIZE.tall - h * scale) / 2]
  return ([lat, lng]) => [dx + ((lng * Math.PI) / 180 - left) * scale, dy + (-upTo(lat) - top) * scale]
}
const of = ({ at }: Mark): LatLng => [at.lat, at.lng]
function drawing({ marks, line }: View): SVGElement {
  const way = points(line)
  const at = placed([...way, ...marks.map(of)])
  const path = way
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'}${at(p)
          .map((n) => n.toFixed(1))
          .join(' ')}`,
    )
    .join('')
  const signs = marks.flatMap((mark) => {
    const [x, y] = at(of(mark))
    const isLeft = x > SIZE.wide * 0.6
    const name = draw('text', { x: x + (isLeft ? -14 : 14), y: y + 4.5, 'text-anchor': isLeft ? 'end' : 'start' })
    name.textContent = mark.isChosen || mark.sign === '' ? mark.name : ''
    const sign = draw('text', { x, y: y + 4, 'text-anchor': 'middle', class: 'live-trip-sign' })
    sign.textContent = mark.sign
    const kind = mark.isChosen ? 'chosen' : mark.sign === '' ? 'home' : 'other'
    return [draw('circle', { cx: x, cy: y, r: mark.sign === '' ? 5 : 9, class: `live-trip-${kind}` }), sign, name]
  })
  return draw(
    'svg',
    { viewBox: `0 0 ${String(SIZE.wide)} ${String(SIZE.tall)}`, role: 'img', 'aria-label': 'The way, drawn' },
    draw('path', { d: path, class: 'live-trip-line' }),
    ...signs,
  )
}

export class TripMap {
  readonly el = make('div', { class: 'live-trip-map' })
  private sheet: { map: Sheet; on: HTMLElement } | null = null
  private signs: { map: Sheet | null }[] = []
  private line: Placed | null = null
  private view: View | null = null
  /** Pressed, the way opens on a map as large as the page. */
  private readonly pressed: () => void
  constructor(pressed: () => void) {
    this.pressed = pressed
    refusals.add(() => this.draws())
  }
  shows(view: View): void {
    this.view = view
    if (view.marks.length === 0) return this.el.replaceChildren()
    if (!this.sheet && !this.wood) this.el.replaceChildren(make('div', { class: 'live-ground' }))
    void theirs().then((is) => {
      // Meanwhile it may show another one.
      if (this.view !== view) return
      if (is && !refused) this.maps(is, view)
      else void this.carves(view)
    })
  }
  /** Without Google it is the real ground all the same, cut out of wood; only where that doesn't come it is a drawing. */
  private wood: WoodMap | null = null
  private async carves(view: View): Promise<void> {
    const { ground } = await groundOf({
      line: view.line,
      marks: view.marks.map(({ at: { lat, lng } }) => ({ lat, lng })),
    })
    if (this.view !== view) return
    if (!ground) return this.draws()
    const named = view.marks.map(({ sign, name, isChosen }): Named => {
      if (sign === '') return { is: 'from', name }
      return isChosen ? { is: 'to', name } : { is: 'other', name: sign }
    })
    this.wood = new WoodMap(ground, 'The way there, over the ground as high as it is', named)
    this.wood.el.addEventListener('click', this.pressed)
    this.el.replaceChildren(this.wood.el, whoseGround())
  }
  draw(dt: number): void {
    this.wood?.draw(dt)
  }
  private draws(): void {
    if (!this.view || this.view.marks.length === 0) return
    this.sheet = null
    this.wood = null
    const why = refused ? 'Google’s map didn’t take the key (Maps JavaScript API). ' : ''
    const says = make('p', {}, `${why}A drawing of the way, not a map.`)
    const is = drawing(this.view)
    is.addEventListener('click', this.pressed)
    this.el.replaceChildren(is, says)
  }
  private maps(is: Google, { marks, line }: View): void {
    this.wood = null
    if (!this.sheet) {
      const on = make('div', { class: 'live-trip-sheet' })
      this.el.replaceChildren(on)
      const isDark = this.el.closest('[data-evening]') !== null
      const map = new is.Map(on, {
        center: marks[0]?.at,
        zoom: 9,
        mapId: NAMED,
        colorScheme: isDark ? 'DARK' : 'LIGHT',
        disableDefaultUI: true,
        zoomControl: true,
        gestureHandling: 'cooperative',
        clickableIcons: false,
      })
      map.addListener('click', this.pressed)
      this.sheet = { map, on }
    }
    const { map } = this.sheet
    this.line?.setMap(null)
    for (const sign of this.signs) sign.map = null
    const path = points(line).map(([lat, lng]) => ({ lat, lng }))
    this.line = path.length > 0 ? new is.Polyline({ map, path, strokeColor: '#7a63d8', strokeWeight: 5 }) : null
    this.signs = marks.map(
      ({ at, sign, name, isChosen }) =>
        new is.AdvancedMarkerElement({
          map,
          position: { lat: at.lat, lng: at.lng },
          title: name,
          zIndex: isChosen ? 2 : 1,
          content: make(
            'span',
            { class: 'live-trip-pin', 'data-chosen': isChosen },
            isChosen || sign === '' ? name : sign,
          ),
        }),
    )
    const box = new is.LatLngBounds()
    for (const at of [...path, ...marks.map(({ at: one }) => ({ lat: one.lat, lng: one.lng }))]) box.extend(at)
    map.fitBounds(box, 40)
  }
}
