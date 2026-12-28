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
export type Ink = keyof typeof inks | `#${string}`
function isCustom(ink: Ink): ink is `#${string}` {
  return ink.startsWith('#')
}
export function rgb(ink: Ink) {
  if (isCustom(ink)) return ink.slice(1).toUpperCase()
  return inks[ink]
}
const faces = [
  'Arial',
  'Arial Black',
  'Arial Narrow',
  'Avenir Next',
  'Avenir Next Condensed',
  'Baskerville',
  'Courier New',
  'Didot',
  'Futura',
  'Georgia',
  'Gill Sans',
  'Helvetica Neue',
  'Impact',
  'Menlo',
  'Optima',
  'Palatino',
  'Rockwell',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
] as const
type Face = (typeof faces)[number]
export type Weight = 'regular' | 'bold' | 'italic' | 'boldItalic'
type Align = 'left' | 'center' | 'right'
const weights = ['regular', 'bold', 'italic', 'boldItalic']
const alignments = ['left', 'center', 'right']
type Base = [number, number, number, number, Ink]
type Shape =
  | [string, 'label', ...Base, string, number, [Face, Weight, Align]?]
  | [string, 'polygon', ...Base, [number, number][]]
  | [string, 'rect' | 'ellipse' | 'roundRect' | 'triangle' | 'chevron', ...Base]
type Row = { id: string; cells: (string | number)[] }
export type Facts = {
  source: string
  headers: string[]
  rows: Row[]
  series: number
  maximum: number
  visible?: number
  exhibits?: 'optional'
}
type Bounds = [number, number, number, number]
type TextBox = [...Bounds, number, Ink, 'left' | 'center' | 'right']
export type Layout = {
  background: Ink
  title: TextBox
  lead?: TextBox
  font: Face
  bodyFont?: Face
  titleStyle?: Weight
  leadStyle?: Weight
  chartType?: 'column' | 'bar' | 'line'
  surface?: Ink
  foreground?: Ink
  header?: Ink
  headerText?: Ink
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
function factFields(f: Facts) {
  keys(
    f,
    'source headers rows series maximum' +
      (f.visible === undefined ? '' : ' visible') +
      (f.exhibits === undefined ? '' : ' exhibits'),
  )
  if (Object.hasOwn(f, 'exhibits')) assert.equal(f.exhibits, 'optional')
}
function data(f: Facts) {
  factFields(f)
  label(f.source, 180)
  if (f.exhibits && !f.rows.length) {
    assert.deepEqual(f.rows, [])
    assert.deepEqual(f.headers, [])
    assert.equal(f.maximum, 0)
    assert.equal(f.series, 0)
    assert.equal(f.visible, undefined)
    return
  }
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
  assert(typeof v === 'string' && (Object.hasOwn(inks, v) || /^#[a-fA-F0-9]{6}$/.test(v)), 'unknown ink')
}
function checkTypography(l: Layout) {
  inkName(l.background)
  assert(faces.includes(l.font), 'unsupported title font')
  if (l.bodyFont !== undefined) assert(faces.includes(l.bodyFont), 'unsupported body font')
  for (const style of [l.titleStyle, l.leadStyle])
    if (style !== undefined) assert(weights.includes(style), 'text style')
}
function checkLayout(p: Page, l: Layout) {
  const exhibit = p.kind === 'data'
  assert(exhibit || ['cover', 'figure', 'close'].includes(p.kind), 'layout unavailable for generated pages')
  const optional = [
    'bodyFont',
    'titleStyle',
    'leadStyle',
    ...(exhibit ? ['table', 'chart', 'accent', 'chartType', 'surface', 'foreground', 'header', 'headerText'] : []),
  ]
  const fields = [
    'background',
    'title',
    'font',
    ...(p.lead === '' ? [] : ['lead']),
    ...optional.filter((k) => Object.hasOwn(l, k)),
  ]
  keys(l, fields.join(' '))
  checkTypography(l)
  for (const name of ['title', 'lead'] as const) {
    const t = l[name]
    if (name === 'lead' && p.lead === '') continue
    assert(Array.isArray(t))
    assert.equal(t.length, 7, 'text box needs seven values')
    bounds(t.slice(0, 4))
    assert(Number.isInteger(t[4]) && t[4] >= 14 && t[4] <= 132, 'text size')
    inkName(t[5])
    assert(alignments.includes(t[6]), 'alignment')
  }
  if (exhibit) checkDataAreas(l)
}
export function containsExhibit(p: Page, part: 'chart' | 'table') {
  return p.kind === 'data' && (!p.layout || p.layout[part] !== undefined)
}
function checkDataAreas(l: Layout) {
  assert(l.table !== undefined || l.chart !== undefined, 'empty exhibit')
  for (const ink of [l.accent, l.surface, l.foreground, l.header, l.headerText]) if (ink !== undefined) inkName(ink)
  if (l.chartType !== undefined) assert(l.chart && ['column', 'bar', 'line'].includes(l.chartType), 'chart type')
  if (l.table !== undefined) {
    bounds(l.table)
    assert(l.table[2] >= 480 && l.table[3] >= 180, 'table area too small')
  }
  if (l.chart !== undefined) {
    bounds(l.chart)
    inkName(l.accent)
    assert(l.chart[2] >= 360 && l.chart[3] >= 220, 'chart area too small')
  }
  if (l.table && l.chart) separate(l.table, l.chart)
}
function separate([x, y, w, h]: Bounds, [a, b, c, d]: Bounds) {
  assert(x + w <= a || a + c <= x || y + h <= b || b + d <= y, 'chart and table overlap')
}
function checkLabel(length: number, style: unknown, size: number, full: boolean) {
  assert(length === 9 || (full && length === 10))
  assert(Number.isInteger(size) && size >= 14 && size <= (full ? 132 : 36))
  if (length === 10) {
    assert(Array.isArray(style))
    const parts: unknown[] = style
    assert.deepEqual(parts.length, 3)
    assert(
      faces.some((x) => x === parts[0]) &&
        weights.some((x) => x === parts[1]) &&
        alignments.some((x) => x === parts[2]),
      'label style',
    )
  }
}
function shape(a: Shape, f: Facts, full: boolean) {
  assert(Array.isArray(a))
  const [, kind, x, y, w, h, ink, v, size] = a
  bounds([x, y, w, h], full ? 720 : 400)
  inkName(ink)
  if (kind === 'label') {
    checkLabel(a.length, a[9], size, full)
    text(f, v, 82, full)
  } else if (kind === 'polygon') {
    assert.equal(a.length, 8)
    assert(Array.isArray(v) && v.length >= 3 && v.length <= 24)
    for (const point of v) {
      assert(pair(point))
      range(point[0], w)
      range(point[1], h)
    }
  } else {
    assert(['rect', 'ellipse', ...(full ? ['roundRect', 'triangle', 'chevron'] : [])].includes(kind))
    assert.equal(a.length, 7)
  }
}
function checkArt(p: Page, f: Facts) {
  assert(Array.isArray(p.art) && (p.art.length > 0 || !!p.layout) && p.art.length <= 40)
  unique(['title', 'lead', ...(p.kind === 'data' ? ['table', 'series'] : []), ...p.art.map((a) => a[0])])
  p.art.forEach((a) => shape(a, f, !!p.layout))
}
export const noteLimit = 850
function checkCopy(p: Page, f: Facts) {
  if (p.layout) checkLayout(p, p.layout)
  text(f, p.title, 94, !!p.layout)
  if (!p.layout || p.lead !== '') text(f, p.lead, 160, !!p.layout)
  text(f, p.notes, noteLimit)
}
function page(p: Page, f: Facts) {
  const fields = 'id kind title lead notes' + (p.layout ? ' layout' : '')
  checkCopy(p, f)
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
function common(snapshot: Snapshot) {
  keys(snapshot, 'facts slides offsets')
  const { facts, slides } = snapshot
  assert(Buffer.byteLength(JSON.stringify(snapshot)) <= 24000)
  data(facts)
  assert(Array.isArray(slides) && slides.length >= (facts.exhibits ? 3 : 6) && slides.length <= 8)
  if (facts.exhibits) assert(slides.every((p) => p.layout && (facts.rows.length || p.kind !== 'data')))
  unique(slides.map((p) => p.id))
  slides.forEach((p) => page(p, facts))
}

// Only for private comparison. This can never pass the complete-deck gate.
export function validateStudies(snapshot: Snapshot) {
  common(snapshot)
  assert.deepEqual(snapshot.offsets, {})
  assert.deepEqual(
    snapshot.slides.map((p) => p.kind),
    ['cover', 'figure', 'cover', 'figure', 'cover', 'figure'],
    'expected three cover/figure pairs',
  )
  assert(
    snapshot.slides.every((p) => p.layout),
    'studies need full layouts',
  )
  return snapshot
}

export function validate(snapshot: Snapshot) {
  common(snapshot)
  const { slides, offsets } = snapshot
  assert(slides[0]?.kind === 'cover' && slides.at(-1)?.kind === 'close')
  for (const kind of ['cover', 'close']) assert.equal(slides.filter((p) => p.kind === kind).length, 1)
  assert(slides.some((p) => p.kind === 'figure'))
  for (const part of ['table', 'chart'] as const) {
    const count = slides.filter((p) => containsExhibit(p, part)).length
    if (snapshot.facts.exhibits === 'optional') assert(count <= 1, 'repeated native ' + part)
    else assert.equal(count, 1, 'expected one native ' + part)
  }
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
