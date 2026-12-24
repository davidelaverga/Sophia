// The page the pilot's room makes with `fx=make` (next-make.ts), as a thing of its own: its picture is drawn from the table its HTML is made of
// (next-make-data.ts), so each part of it is where the others say. SIMULATED.
import { COLOURS, DAY, inMonth, isPicked, LINES, NAMES, PAGE, PARTS, WEEKS, wordsOf } from './next-make-data.ts'
import type { Mask, Thing } from './next-make-thing.ts'

type Draw = (on: CanvasRenderingContext2D, says: ReturnType<typeof wordsOf>) => void
const font = (on: CanvasRenderingContext2D, weight: number, size: number, colour: string) => {
  on.font = `${String(weight)} ${String(size)}px system-ui, sans-serif`
  on.fillStyle = colour
}
type Card = readonly [x: number, y: number, w: number, h: number, r: number]
function card(on: CanvasRenderingContext2D, [x, y, w, h, r]: Card, fill: string, edge = true) {
  on.beginPath()
  on.roundRect(x, y, w, h, r)
  on.fillStyle = fill
  on.fill()
  if (!edge) return
  on.strokeStyle = COLOURS.line
  on.lineWidth = 1.5
  on.stroke()
}
const DRAWS: Record<string, Draw> = {
  title: (on, says) => {
    font(on, 650, 46, COLOURS.ink)
    on.fillText(says.title, 0, 44)
    font(on, 400, 20, COLOURS.soft)
    on.fillText(says.under, 0, 85)
  },
  dates: (on, says) => {
    card(on, [0, 0, 560, 480, 22], '#fff')
    font(on, 600, 20, COLOURS.ink)
    on.fillText(says.dates, 28, 46)
    on.textAlign = 'center'
    NAMES.forEach((name, d) => {
      font(on, 400, 15, COLOURS.soft)
      on.fillText(name, DAY.left + d * DAY.w + 32, 98)
    })
    WEEKS.forEach((week, w) =>
      week.filter(inMonth).forEach((day) => {
        const [x, y] = [DAY.left + week.indexOf(day) * DAY.w, DAY.top + w * DAY.h]
        if (isPicked(day)) card(on, [x, y, 64, 56, 16], COLOURS.accent, false)
        font(on, isPicked(day) ? 600 : 400, 19, isPicked(day) ? '#fff' : COLOURS.ink)
        on.fillText(String(day), x + 32, y + 35)
      }),
    )
    on.textAlign = 'left'
  },
  note: (on, says) => {
    card(on, [0, 0, 488, 236, 22], '#fff')
    font(on, 600, 20, COLOURS.ink)
    on.fillText(says.note, 28, 46)
    card(on, [28, 66, 432, 132, 14], COLOURS.ground)
    font(on, 400, 19, '#8a8598')
    on.fillText(says.hint, 46, 102)
  },
  days: (on, says) => {
    card(on, [0, 0, 488, 88, 22], '#fff')
    font(on, 650, 27, COLOURS.ink)
    on.fillText(says.days, 28, 54)
    const x = 28 + on.measureText(says.days).width + 20
    font(on, 400, 20, COLOURS.soft)
    on.fillText(says.left, x, 52)
  },
  send: (on, says) => {
    card(on, [0, 0, 488, 84, 42], COLOURS.ink, false)
    font(on, 600, 24, '#fff')
    on.textAlign = 'center'
    on.fillText(says.send, 244, 50)
    on.textAlign = 'left'
  },
}

/** What the page looks like, as a picture of it would be; kept for each way it can be. */
const looks = new Map<Mask, Promise<string>>()
function pictureOf(mask: Mask): Promise<string> {
  const known = looks.get(mask)
  if (known) return known
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: PAGE.width, height: PAGE.height })
  const on = canvas.getContext('2d')
  if (on) {
    on.fillStyle = COLOURS.ground
    on.fillRect(0, 0, PAGE.width, PAGE.height)
    for (const { id, box } of PARTS) {
      on.save()
      on.translate(box[0], box[1])
      DRAWS[id]?.(on, wordsOf(mask))
      on.restore()
    }
  }
  const made = new Promise<string>((done) => {
    canvas.toBlob((blob) => done(blob ? URL.createObjectURL(blob) : ''))
  })
  looks.set(mask, made)
  return made
}

export const PAGE_THING: Thing = {
  id: '00000000-0000-4000-8000-0000000014a1',
  kind: 'page',
  title: 'Time-off page',
  by: 'Mara',
  size: { w: PAGE.width, h: PAGE.height },
  lines: LINES,
  leaves: [{ id: 'page', label: 'Time-off page' }],
  parts: PARTS.map((part) => ({ ...part, leaf: 'page' })),
  free: ['days', 'title'],
  ways: [],
  reads: [],
  first: { begins: 900, parts: 2600, looks: 7800, each: 0, checks: 10_500, ready: 14_500, fails: 7000, answers: 9000 },
  picture: (_leaf, mask) => pictureOf(mask),
  text: () => null,
  opens: (_leaf, mask) => `make${mask}`,
  comes: [
    { n: 1, name: 'Lucía', place: 'send', from: 2600, to: 15_000 },
    { n: 2, name: 'Tomás', place: 'dates', from: 5200, to: 17_000 },
  ],
  says: { name: 'Lucía', place: 'send', text: 'Could it say who it goes to?', at: 9000 },
}
