import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

export const digest = (value: unknown) =>
  createHash('sha256')
    .update(Buffer.isBuffer(value) ? value : JSON.stringify(value))
    .digest('hex')
export const inks = {
  navy: '10354A',
  teal: '006E73',
  mist: 'ACDFE1',
  paper: 'F8F6EC',
  sun: 'FFCB55',
  coral: 'F26744',
  white: 'FFFFFF',
  midnight: '101C32',
  cobalt: '2443A8',
  sky: '97D9FF',
  orange: 'FF7D39',
  ink: '20232B',
  sand: 'F4E1BE',
}
export type Ink = keyof typeof inks
type Base = [number, number, number, number, Ink]
type Shape =
  | [string, 'label', ...Base, string, number]
  | [string, 'polygon', ...Base, [number, number][]]
  | [string, 'rect' | 'ellipse', ...Base]
type Row = { id: string; cells: (string | number)[] }
export type Facts = {
  source: string
  headers: string[]
  rows: Row[]
  series: number
  maximum: number
  visible?: number
}
type Bounds = [number, number, number, number]
type TextBox = [...Bounds, number, Ink, 'left' | 'center' | 'right']
export type Layout = {
  background: Ink
  title: TextBox
  lead: TextBox
  font: 'Arial' | 'Georgia' | 'Verdana'
  table?: Bounds
  chart?: Bounds
  accent?: Ink
}
export type Page = {
  layout?: Layout
  id: string
  title: string
  lead: string
  notes: string
  kind: 'cover' | 'close' | 'steps' | 'data' | 'figure' | 'levels'
  art?: Shape[]
  items?: [string, string][]
}
export type Snapshot = { facts: Facts; slides: Page[]; offsets: Record<string, [number, number]> }
type Edit =
  | ({ kind: 'row' } & Row)
  | { kind: 'text'; id: string; field: 'title' | 'lead' | 'notes'; value: string }
  | { kind: 'move'; id: string; target: string; dx: number; dy: number }
function keys(object: object, names: string) {
  assert(Object.getPrototypeOf(object) === Object.prototype)
  assert.deepEqual(Object.keys(object).toSorted(), names.split(' ').toSorted())
}
function label(t: unknown, limit: number, multiline = false) {
  assert(typeof t === 'string' && t.trim() && t.length <= limit, 'invalid text')
  const lines = multiline ? t.split('\n') : [t]
  assert(lines.length <= 4 && lines.every((line) => line.trim() && !/\p{Cc}/u.test(line)), 'invalid text')
  return t
}
function unique(ids: string[]) {
  assert(ids.every((id) => typeof id === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(id)))
  assert.equal(new Set(ids).size, ids.length, 'duplicate identity')
}
function range(x: unknown, max: number): asserts x is number {
  assert(typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max, 'outside layout or data bounds')
}
function data(f: Facts) {
  keys(f, 'source headers rows series maximum' + (f.visible === undefined ? '' : ' visible'))
  label(f.source, 180)
  assert(Array.isArray(f.headers) && f.headers.length >= 2 && f.headers.length <= 4)
  f.headers.forEach((h) => label(h, 22))
  assert(Array.isArray(f.rows) && f.rows.length >= 2 && f.rows.length <= 5)
  unique(f.rows.map((r) => r.id))
  assert(Number.isInteger(f.series) && f.series > 0 && f.series < f.headers.length)
  checkColumns(f)
  range(f.maximum, 1e8)
  assert(f.maximum > 0)
  for (const row of f.rows) {
    keys(row, 'id cells')
    assert(Array.isArray(row.cells) && row.cells.length === f.headers.length)
    row.cells.forEach((c) => (typeof c === 'number' ? range(c, 1e8) : label(c, 18)))
    label(row.cells[0], 18)
    range(row.cells[f.series], f.maximum)
  }
  assert.equal(new Set(f.rows.map((r) => r.cells[0])).size, f.rows.length)
}
export function expand(f: Facts, template: string) {
  return template.replace(/\{([a-z0-9-]+):(\d)\}/g, (_, id: string, col: string) => {
    const row = f.rows.find((r) => r.id === id)
    assert(row && Object.hasOwn(row.cells, col), 'unknown fact')
    return String(row.cells[Number(col)])
  })
}
function text(f: Facts, value: string, limit: number, multiline = false) {
  const result = expand(f, label(value, limit, multiline))
  assert(!/[{}]/.test(result), 'invalid binding')
  label(result, limit, multiline)
}
function bounds(rect: unknown, height = 720) {
  assert(Array.isArray(rect) && rect.length === 4, 'expected x,y,width,height')
  const values: unknown[] = rect
  const [x, y, w, h] = values
  range(x, 1280)
  range(y, height)
  range(w, 1280 - x)
  range(h, height - y)
  assert(w > 0 && h > 0, 'empty rectangle')
}
function inkName(v: unknown) {
  assert(typeof v === 'string' && Object.hasOwn(inks, v), 'unknown ink')
}
function checkLayout(p: Page, l: Layout) {
  const exhibit = p.kind === 'data'
  assert(exhibit || ['cover', 'figure', 'close'].includes(p.kind), 'layout unavailable for generated pages')
  keys(l, 'background title lead font' + (exhibit ? ' table chart accent' : ''))
  inkName(l.background)
  assert(['Arial', 'Georgia', 'Verdana'].includes(l.font), 'unsupported title font')
  for (const name of ['title', 'lead'] as const) {
    const t = l[name]
    assert(Array.isArray(t))
    assert.equal(t.length, 7, 'text box needs seven values')
    bounds(t.slice(0, 4))
    assert(Number.isInteger(t[4]) && t[4] >= 14 && t[4] <= 82, 'text size')
    inkName(t[5])
    assert(['left', 'center', 'right'].includes(t[6]), 'alignment')
  }
  if (exhibit) checkDataAreas(l)
}
function checkDataAreas(l: Layout) {
  bounds(l.table)
  bounds(l.chart)
  inkName(l.accent)
  assert(
    l.table && l.chart && l.table[2] >= 480 && l.table[3] >= 180 && l.chart[2] >= 360 && l.chart[3] >= 220,
    'data areas too small',
  )
  const [x, y, w, h] = l.table,
    [a, b, c, d] = l.chart
  assert(x + w <= a || a + c <= x || y + h <= b || b + d <= y, 'chart and table overlap')
}
function shape(a: Shape, f: Facts, full: boolean) {
  assert(Array.isArray(a))
  const [, kind, x, y, w, h, ink, v, size] = a
  bounds([x, y, w, h], full ? 720 : 400)
  inkName(ink)
  if (kind === 'label') {
    assert.equal(a.length, 9)
    text(f, v, 82, full)
    assert(Number.isInteger(size) && size >= 14 && size <= (full ? 72 : 36))
  } else if (kind === 'polygon') {
    assert.equal(a.length, 8)
    assert(Array.isArray(v) && v.length >= 3 && v.length <= 24)
    for (const point of v) {
      assert(pair(point))
      range(point[0], w)
      range(point[1], h)
    }
  } else {
    assert(['rect', 'ellipse'].includes(kind))
    assert.equal(a.length, 7)
  }
}
function checkArt(p: Page, f: Facts) {
  assert(Array.isArray(p.art) && (p.art.length > 0 || p.kind === 'data') && p.art.length <= 40)
  unique(['title', 'lead', ...(p.kind === 'data' ? ['table', 'series'] : []), ...p.art.map((a) => a[0])])
  p.art.forEach((a) => shape(a, f, !!p.layout))
}
export const noteLimit = 850
function page(p: Page, f: Facts) {
  const fields = 'id kind title lead notes' + (p.layout ? ' layout' : '')
  if (p.layout) checkLayout(p, p.layout)
  text(f, p.title, 94, !!p.layout)
  text(f, p.lead, 160, !!p.layout)
  text(f, p.notes, noteLimit)
  if (['cover', 'close', 'figure'].includes(p.kind) || (p.layout && p.kind === 'data' && p.art !== undefined)) {
    keys(p, fields + ' art')
    checkArt(p, f)
  } else if (p.kind === 'steps') {
    keys(p, fields + ' items')
    assert(Array.isArray(p.items) && p.items.length >= 2 && p.items.length <= 4)
    for (const item of p.items) {
      assert(pair(item))
      text(f, item[0], 26)
      text(f, item[1], 68)
    }
  } else {
    keys(p, fields)
    assert(['data', 'levels'].includes(p.kind))
  }
}
export function validate(snapshot: Snapshot) {
  keys(snapshot, 'facts slides offsets')
  const { facts, slides, offsets } = snapshot
  assert(Buffer.byteLength(JSON.stringify(snapshot)) <= 24000)
  data(facts)
  assert(Array.isArray(slides) && slides.length >= 6 && slides.length <= 8)
  unique(slides.map((p) => p.id))
  assert(slides[0]?.kind === 'cover' && slides.at(-1)?.kind === 'close')
  for (const kind of ['cover', 'close', 'data']) assert.equal(slides.filter((p) => p.kind === kind).length, 1)
  assert(slides.some((p) => p.kind === 'figure'))
  slides.forEach((p) => page(p, facts))
  assert(Object.getPrototypeOf(offsets) === Object.prototype)
  for (const [id, delta] of Object.entries(offsets)) {
    const p = slides.find((s) => id === s.id + '.title')
    assert(p && pair(delta))
    if (p.layout) {
      const [x, y, w, h] = p.layout.title
      bounds([x + delta[0], y + delta[1], w, h])
    }
    delta.forEach((d) => {
      assert(typeof d === 'number')
      range(Math.abs(d), 24)
    })
  }
  return snapshot
}
function apply(next: Snapshot, edit: Edit) {
  if (edit.kind === 'row') {
    keys(edit, 'kind id cells')
    const row = next.facts.rows.find((r) => r.id === edit.id)
    assert(row)
    row.cells = edit.cells
    return
  }
  const p = next.slides.find((s) => s.id === edit.id)
  assert(p)
  if (edit.kind === 'text') {
    keys(edit, 'kind id field value')
    assert(['title', 'lead', 'notes'].includes(edit.field))
    p[edit.field] = edit.value
    return
  }
  keys(edit, 'kind id target dx dy')
  assert.equal(edit.kind, 'move')
  if (edit.target === 'title') {
    next.offsets[p.id + '.title'] = [edit.dx, edit.dy]
  } else {
    const a = p.art?.find((item) => item[0] === edit.target)
    assert(a && a[1] === 'label')
    a[2] += edit.dx
    a[3] += edit.dy
  }
}
export function revise(parent: Snapshot, expected: string, edits: Edit[]) {
  assert.equal(digest(parent), expected, 'stale parent')
  assert(Array.isArray(edits) && edits.length > 0 && edits.length <= 16)
  const next = structuredClone(parent)
  for (const edit of structuredClone(edits)) apply(next, edit)
  return validate(next)
}
function pair(value: unknown) {
  return Array.isArray(value) && value.length === 2
}

function checkColumns(f: Facts) {
  if (f.visible !== undefined)
    assert(Number.isInteger(f.visible) && f.visible > f.series && f.visible <= f.headers.length)
}
