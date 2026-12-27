// What the cameras and the shared screens of the fixture pages show (fake-people.ts): canvases, drawn again as they go. On the demo's page a
// camera is a drawn person in a room of theirs, who sways a little and talks while they are heard, and a screen is a window of work;
// elsewhere an initial on a quiet field and a line of words. Nobody here is real, and the numbers are invented.
import { DEMO } from './demo.ts'

type G = CanvasRenderingContext2D
type Source = 'camera' | 'screen'

/** Frozen, as a feed whose frames stop coming; and not begun, as a camera still on its way (`window.call`, next-call.ts). */
const still = new Set<string>()
export const freeze = (key: string, on: boolean): void => void (on ? still.add(key) : still.delete(key))
let waits = 0
/** The next cameras turned on give no picture for so long, in milliseconds. */
export function cameraTakes(ms: number): void {
  waits = ms
}
/** Who talks now, by their place among the others. */
let talks: readonly number[] = []
export function pictureTalks(who: readonly number[]): void {
  talks = who
}

const EACH = 1000 / 12

/** `n`: their place among the others; 0 is the viewer. */
export function picture(key: string, label: string, source: Source, n: number): MediaStream {
  const canvas = document.createElement('canvas')
  const wide = source === 'screen'
  const [w, h] = DEMO ? (wide ? [1280, 720] : [640, 400]) : wide ? [640, 360] : [320, 200]
  Object.assign(canvas, { width: w, height: h })
  const g = canvas.getContext('2d')
  const from = performance.now() + (source === 'camera' ? waits : 0)
  const draw = () => {
    const now = performance.now()
    if (!g || still.has(key) || now < from) return
    if (!DEMO) plain(g, label, wide)
    else if (wide) screen(g, w, h, n, now)
    else person(g, w, h, n, now)
  }
  draw()
  // Kept for the page's life: one per person and source, as fake-people.ts holds them.
  window.setInterval(draw, DEMO && !(wide && n !== 2) ? EACH : 500)
  return canvas.captureStream(DEMO ? 12 : 2)
}

function plain(g: G, label: string, wide: boolean): void {
  const { width, height } = g.canvas
  g.fillStyle = wide ? '#e9e7f2' : '#1b1924'
  g.fillRect(0, 0, width, height)
  g.fillStyle = wide ? '#17151f' : '#f1dcc7'
  g.font = `600 ${wide ? 28 : 56}px system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(wide ? `${label}’s screen (synthetic)` : label.charAt(0), width / 2, height / 2)
}

type Four = readonly [number, number, number, number]
const oval = (g: G, colour: string, [x, y, rx, ry]: Four, turn = 0) => {
  g.fillStyle = colour
  g.beginPath()
  g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2)
  g.fill()
}
const box = (g: G, colour: string, [x, y, w, h]: Four, r = 0) => {
  g.fillStyle = colour
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}

interface Drawn {
  wall: [string, string]
  skin: string
  shade: string
  hair: string
  top: string
  /** Long, short, up, wrapped or none; and with what light their room is. */
  how: 'long' | 'short' | 'up' | 'scarf' | 'curls' | 'none'
  thing: 'window' | 'shelf' | 'lamp' | 'plant'
}
const MARA: Drawn = {
  wall: ['#d9c9b8', '#b79f8c'],
  skin: '#c98f6b',
  shade: '#b47a58',
  hair: '#3a2722',
  top: '#3f5d86',
  how: 'long',
  thing: 'shelf',
}
const OTHERS: readonly Drawn[] = [
  {
    wall: ['#8fa39b', '#5f7a72'],
    skin: '#7a4a31',
    shade: '#673c27',
    hair: '#17110f',
    top: '#e6cf98',
    how: 'curls',
    thing: 'window',
  },
  {
    wall: ['#d7c4d8', '#a58fb0'],
    skin: '#ecbd9c',
    shade: '#d9a582',
    hair: '#a5502f',
    top: '#8f7ac2',
    how: 'long',
    thing: 'plant',
  },
  {
    wall: ['#cdd8dc', '#8ba1ab'],
    skin: '#d8a27e',
    shade: '#c58e6a',
    hair: '#7fb2aa',
    top: '#33465f',
    how: 'scarf',
    thing: 'lamp',
  },
  {
    wall: ['#c8b9a3', '#8d7a64'],
    skin: '#f0c9ab',
    shade: '#dfb291',
    hair: '#5a4334',
    top: '#eceae6',
    how: 'none',
    thing: 'shelf',
  },
  {
    wall: ['#b8c4a6', '#7d8d69'],
    skin: '#9c6244',
    shade: '#875238',
    hair: '#201613',
    top: '#d98f80',
    how: 'up',
    thing: 'plant',
  },
  {
    wall: ['#c3ccd9', '#7f8ea5'],
    skin: '#b97f5c',
    shade: '#a56d4c',
    hair: '#2b1f1b',
    top: '#5a6d8e',
    how: 'short',
    thing: 'window',
  },
]

function room(g: G, w: number, h: number, { wall, thing }: Drawn): void {
  const air = g.createLinearGradient(0, 0, w, h)
  air.addColorStop(0, wall[0])
  air.addColorStop(1, wall[1])
  g.fillStyle = air
  g.fillRect(0, 0, w, h)
  g.save()
  g.filter = 'blur(5px)'
  if (thing === 'window') {
    box(g, '#eaf2f3', [w * 0.06, h * 0.08, w * 0.24, h * 0.5], 6)
    box(g, wall[1], [w * 0.175, h * 0.08, 7, h * 0.5])
  } else if (thing === 'shelf') {
    box(g, '#6f5846', [w * 0.7, h * 0.3, w * 0.26, 9])
    for (const [i, c] of ['#b8533f', '#e2c27a', '#54718f', '#dfd6c6', '#7c9a7a'].entries())
      box(g, c, [w * (0.72 + i * 0.043), h * (0.12 + (i % 2) * 0.03), w * 0.034, h * (0.18 - (i % 2) * 0.03)])
  } else if (thing === 'lamp') {
    oval(g, 'rgb(255 232 190 / 0.75)', [w * 0.84, h * 0.26, w * 0.14, h * 0.24])
    box(g, '#f7ead0', [w * 0.79, h * 0.16, w * 0.1, h * 0.16], 12)
  } else
    for (const t of [-0.7, -0.3, 0.1, 0.5])
      oval(g, '#5f7f58', [w * (0.86 + t * 0.09), h * 0.34, w * 0.022, h * 0.17], t)
  g.restore()
}

/** Their hair, behind their head or before it. */
function hair(g: G, { how, hair: c }: Drawn, [x, y, r]: readonly [number, number, number], over: boolean): void {
  if (how === 'none') return
  if (!over) {
    if (how === 'long') {
      oval(g, c, [x, y + r * 0.1, r * 1.2, r * 1.3])
      box(g, c, [x - r * 1.16, y, r * 2.32, r * 1.9], r * 0.6)
    } else if (how === 'scarf') {
      oval(g, c, [x, y, r * 1.16, r * 1.3])
      oval(g, c, [x, y + r * 1.4, r * 1.2, r * 0.7])
    } else if (how === 'curls')
      for (let a = Math.PI; a <= Math.PI * 2.001; a += Math.PI / 7)
        oval(g, c, [x + Math.cos(a) * r * 0.86, y - r * 0.1 + Math.sin(a) * r * 0.98, r * 0.42, r * 0.42])
    else if (how === 'up') oval(g, c, [x, y - r * 1.42, r * 0.44, r * 0.4])
    return
  }
  g.save()
  g.beginPath()
  g.ellipse(x, y, r * 0.94, r * 1.14, 0, 0, Math.PI * 2)
  g.clip()
  const [aside, up, turn] = how === 'long' ? [0.5, 1.02, 0.35] : [0, how === 'scarf' ? 1.16 : 1.02, 0]
  oval(g, c, [x + aside * r, y - up * r, r * 1.3, r * 0.55], turn)
  g.restore()
}

function person(g: G, w: number, h: number, n: number, now: number): void {
  const is = n === 0 ? MARA : (OTHERS[(n - 1) % OTHERS.length] ?? MARA)
  room(g, w, h, is)
  const t = now / 1000 + n * 1.7
  const loud = talks.includes(n) ? Math.max(0, Math.sin(now / 74)) * (Math.sin(now / 410) > -0.5 ? 1 : 0) : 0
  const [x, y, r] = [
    w * 0.5 + Math.sin(t * 0.7) * w * 0.008,
    h * 0.44 + Math.sin(t * 1.1) * h * 0.006 - loud * 2,
    h * 0.2,
  ]
  hair(g, is, [x, y, r], false)
  // Shoulders, neck, head.
  oval(g, is.top, [w * 0.5, h * 1.08, w * 0.29, h * 0.36])
  box(g, is.shade, [x - r * 0.36, y + r * 0.7, r * 0.72, r * 0.95], r * 0.3)
  oval(g, is.top, [w * 0.5, h * 0.86, r * 0.95, r * 0.3])
  oval(g, is.skin, [x, y, r * 0.94, r * 1.14])
  hair(g, is, [x, y, r], true)
  const shuts = Math.sin(t * 0.9 + n) > 0.985 ? 0.1 : 1
  for (const side of [-1, 1]) {
    oval(g, '#2a1d1a', [x + side * r * 0.36, y - r * 0.04, r * 0.075, r * 0.1 * shuts])
    box(
      g,
      is.how === 'none' ? '#5a4334' : is.hair,
      [x + side * r * 0.36 - r * 0.16, y - r * 0.3, r * 0.32, r * 0.055],
      r * 0.03,
    )
  }
  oval(g, is.shade, [x, y + r * 0.26, r * 0.09, r * 0.06])
  oval(g, '#8c3f38', [x, y + r * 0.58, r * 0.24, r * (0.045 + loud * 0.15)])
}

/** Marco's window has the pilot's weekly active teams; whoever else shares, a plan being filled in; and the viewer, a page. */
function screen(g: G, w: number, h: number, n: number, now: number): void {
  g.textAlign = 'left'
  g.textBaseline = 'alphabetic'
  box(g, '#ffffff', [0, 0, w, h])
  box(g, '#ecebf1', [0, 0, w, 46])
  for (const [i, c] of ['#e5695f', '#eab64c', '#66b36a'].entries()) oval(g, c, [26 + i * 22, 23, 6, 6])
  if (n === 1) chart(g, w, h)
  else if (n === 0) page(g, w)
  else plan(g, w, now)
}
const words = (g: G, text: string, [x, y]: readonly [number, number], size: number, colour = '#17151f') => {
  g.fillStyle = colour
  g.font = `${size > 28 ? '600' : '400'} ${String(size)}px Geist, system-ui, sans-serif`
  g.fillText(text, x, y)
}
function chart(g: G, w: number, h: number): void {
  words(g, 'Active teams by week', [80, 126], 40)
  words(g, 'Onboarding pilot, 14 teams in two regions', [80, 166], 23, '#5b5866')
  const base = h - 92
  for (const [i, n] of [14, 14, 12, 12].entries()) {
    const [x, tall] = [96 + i * 282, (n / 14) * (base - 260)]
    box(g, i < 2 ? '#8d79e8' : '#b9a8ff', [x, base - tall, 176, tall], 10)
    g.textAlign = 'center'
    words(g, String(n), [x + 88, base - tall - 18], 30)
    words(g, `Week ${String(i + 1)}`, [x + 88, base + 42], 23, '#5b5866')
    g.textAlign = 'left'
  }
  g.fillStyle = '#d8d5e2'
  g.fillRect(80, base, w - 160, 2)
}
function plan(g: G, w: number, now: number): void {
  words(g, 'Second region: who does what', [80, 126], 40)
  const rows = [
    'Local hours for the welcome call',
    'Translate the checklist',
    'Name an owner in each team',
    'Answer the first questions',
  ]
  const done = Math.floor(now / 2600) % (rows.length + 1)
  for (const [i, row] of rows.entries()) {
    const y = 196 + i * 106
    box(g, '#f5f4f8', [80, y, w - 160, 84], 14)
    oval(g, i < done ? '#5a46b8' : '#d8d5e2', [128, y + 42, 15, 15])
    words(g, row, [172, y + 51], 27)
  }
}
function page(g: G, w: number): void {
  words(g, 'Setup checklist', [80, 126], 40)
  for (let i = 0; i < 9; i += 1)
    box(g, '#e6e4ec', [80, 176 + i * 50, (w - 160) * (0.62 + 0.36 * Math.abs(Math.sin(i * 2.3))), 18], 9)
}
