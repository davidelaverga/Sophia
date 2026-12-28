import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { expand, inks, validate } from './outline.ts'
import type { Facts, Page, Snapshot, Ink } from './outline.ts'
type Rect = [number, number, number, number]
interface Slide {
  name: string
  addNotes(value: string): void
  background: object
  addText(value: string, options: object): void
  addShape(kind: string, options: object): void
  addTable(rows: object[][], options: object): void
  addChart(type: string, series: object[], options: object): void
}
interface Deck {
  version: string
  title: string
  author: string
  theme: object
  layout: string
  addSlide(): Slide

  write(options: object): Promise<Buffer>
}
function isWriter(value: unknown): value is new () => Deck {
  return typeof value === 'function' && typeof value.prototype === 'object'
}

// The offline operator supplies the audited external renderer installation.
// No model-provided imports, filesystem paths, images, HTML or external data.
const requireHost = createRequire(import.meta.url)
const box = (x: number, y: number, w: number, h: number) => ({ x: x / 96, y: y / 96, w: w / 96, h: h / 96 })
const font = 'Arial'
function text(s: Slide, id: string, value: string, rect: Rect, style: [number, Ink, boolean?, string?, string?]) {
  const [fontSize, color, bold = false, align = 'left', face = font] = style
  s.addText(value, {
    objectName: id,
    ...box(...rect),
    fontFace: face,
    fontSize,
    color: inks[color],
    bold,
    align,
    margin: 0,
    paraSpaceAfter: 0,
    paraSpaceBefore: 0,
    valign: 'middle',
    wrap: true,
    breakLine: false,
  })
}
function shape(s: Slide, id: string, rect: Rect, fill: Ink, kind = 'rect') {
  s.addShape(kind, { objectName: id, ...box(...rect), fill: { color: inks[fill] }, line: { transparency: 100 } })
}
function draw(s: Slide, p: Page, f: Facts) {
  for (const [id, kind, x, y, w, h, ink, v, size] of p.art ?? []) {
    const pos: Rect = [x, y + (p.layout ? 0 : 320), w, h]
    const name = p.id + '.' + id
    if (kind === 'label') text(s, name, expand(f, v), pos, [size, ink, true])
    else if (kind === 'polygon') {
      const points = v.map(([a, b]) => ({ x: a / 96, y: b / 96 }))
      s.addShape('custGeom', {
        objectName: name,
        ...box(...pos),
        points: [...points, { close: true }],
        fill: { color: inks[ink] },
        line: { transparency: 100 },
      })
    } else shape(s, name, pos, ink, kind)
  }
}
function steps(s: Slide, p: Page, f: Facts) {
  assert(p.items)
  const pitch = 1152 / p.items.length
  for (const [i, [head, detail]] of p.items.entries()) {
    const x = 64 + pitch * i
    const name = p.id + '.step-' + i
    text(s, name + '.index', String(i + 1).padStart(2, '0'), [x, 264, pitch - 12, 96], [54, 'teal', true])
    text(s, name + '.head', expand(f, head), [x, 382, pitch - 18, 86], [23, 'navy', true])
    text(s, name + '.detail', expand(f, detail), [x, 472, pitch - 24, 142], [18, 'navy'])
  }
}
function levels(s: Slide, p: Page, f: Facts) {
  const pitch = 1152 / f.rows.length
  shape(s, p.id + '.water', [0, 434, 1280, 286], 'mist')
  shape(s, p.id + '.waterline', [0, 431, 1280, 4], 'teal')
  for (const [i, r] of f.rows.entries()) {
    const name = p.id + '.' + r.id
    const center = 64 + pitch * (i + 0.5),
      w = pitch * 0.72
    const top = 433 - 206 * (1 - Number(r.cells[f.series]) / f.maximum)
    shape(s, name + '.hull', [center - w / 2, top, w, 206], 'navy')
    shape(s, name + '.inside', [center - w / 2 + 8, top, w - 16, 197], 'paper')
    shape(s, name + '.load', [center - w / 2 + 17, top + 134, w - 34, 57], 'coral')
    text(s, name + '.total', String(r.cells[0]), [center - w / 2, top + 40, w, 59], [29, 'navy', true, 'center'])
    text(
      s,
      name + '.reading',
      String(r.cells[f.series]) + ' ' + (/\(([^)]+)\)/.exec(f.headers[f.series] ?? '')?.[1] ?? ''),
      [center - w / 2, 645, w, 52],
      [24, 'navy', true, 'center'],
    )
  }
}
function tableData(f: Facts) {
  const rows = [f.headers, ...f.rows.map((row) => row.cells)].map((row, i) =>
    row.slice(0, f.visible ?? row.length).map((c) => ({
      text: String(c),
      options: {
        bold: !i,
        fill: i ? 'EDF5F1' : inks.navy,
        color: i ? inks.navy : inks.white,
        align: i ? 'right' : 'center',
      },
    })),
  )
  return rows
}
function exhibit(s: Slide, p: Page, f: Facts) {
  const rows = tableData(f)
  const table: Rect = p.layout?.table ?? [64, 286, 600, 300]
  const chartBox: Rect = p.layout?.chart ?? [700, 231, 520, 393]
  s.addTable(rows, {
    objectName: p.id + '.table',
    ...box(...table),
    fontFace: font,
    fontSize: 16,
    rowH: table[3] / 96 / rows.length,
    autoPage: false,
    margin: 0.08,
    border: { pt: 2, color: inks.paper },
    valign: 'middle',
  })
  const chart = {
    name: f.headers[f.series],
    labels: f.rows.map((r) => r.cells[0]),
    values: f.rows.map((r) => r.cells[f.series]),
  }
  s.addChart('bar', [chart], {
    objectName: p.id + '.series',
    ...box(...chartBox),
    barDir: 'col',
    catAxisLabelFontFace: font,
    catAxisLabelFontSize: 16,
    valAxisLabelFontFace: font,
    valAxisLabelFontSize: 15,
    valAxisMinVal: 0,
    valAxisMaxVal: f.maximum,
    showTitle: true,
    title: chart.name,
    titleFontFace: font,
    titleFontSize: 18,
    titleColor: inks.navy,
    chartColors: [inks[p.layout?.accent ?? 'teal']],
    ...(p.layout
      ? {
          chartArea: { fill: { color: inks.white } },
          showCatAxisTitle: true,
          catAxisTitle: f.headers[0],
          catAxisTitleFontSize: 14,
          catAxisTitleColor: inks.navy,
        }
      : {}),
    valAxisLabelColor: inks.navy,
    catAxisLabelColor: inks.navy,
    showLegend: false,
    showValue: false,
    showCatName: false,
  })
}
function headings(s: Slide, p: Page, snapshot: Snapshot) {
  const { facts: f, offsets } = snapshot

  s.name = p.id
  const dark = ['cover', 'close'].includes(p.kind)
  s.background = { color: dark ? inks.navy : inks.paper }
  const title = expand(f, p.title),
    lead = expand(f, p.lead)
  const [dx, dy] = offsets[p.id + '.title'] ?? [0, 0]
  const size = dark ? (title.length > 48 ? 43 : 53) : title.length > 57 ? 31 : 36
  const titleH = dark ? 172 : title.length > 52 ? 112 : 76
  text(s, p.id + '.title', title, [64 + dx, 34 + dy, 1152, titleH], [size, dark ? 'white' : 'navy', true])
  text(s, p.id + '.lead', lead, [66, 41 + titleH, 1148, dark ? 93 : 78], [dark ? 23 : 19, dark ? 'sun' : 'teal'])
}
function arranged(s: Slide, p: Page, snapshot: Snapshot) {
  const layout = p.layout
  assert(layout)
  s.name = p.id
  s.background = { color: inks[layout.background] }
  draw(s, p, snapshot.facts)
  if (p.kind === 'data') exhibit(s, p, snapshot.facts)
  for (const field of ['title', 'lead'] as const) {
    const [x, y, w, h, pt, ink, align] = layout[field]
    const [dx, dy] = field === 'title' ? (snapshot.offsets[p.id + '.title'] ?? [0, 0]) : [0, 0]
    text(
      s,
      p.id + '.' + field,
      expand(snapshot.facts, p[field]),
      [x + dx, y + dy, w, h],
      [pt, ink, field === 'title', align, field === 'title' ? layout.font : font],
    )
  }
}
function compose(deck: Deck, p: Page, snapshot: Snapshot) {
  const s = deck.addSlide()
  const f = snapshot.facts
  if (p.layout) arranged(s, p, snapshot)
  else {
    headings(s, p, snapshot)
    if (p.kind === 'data') exhibit(s, p, f)
    else if (p.kind === 'steps') steps(s, p, f)
    else if (p.kind === 'levels') levels(s, p, f)
    else draw(s, p, f)
  }
  s.addNotes(expand(f, p.notes) + '\n\nSource: ' + f.source)
}
export async function render(snapshot: Snapshot) {
  const safe = validate(structuredClone(snapshot))
  const Pptx: unknown = requireHost('pptxgenjs')
  assert(isWriter(Pptx))
  const deck = new Pptx()
  assert.equal(deck.version, '4.0.1', 'expected the pinned external renderer')
  deck.layout = 'LAYOUT_WIDE'
  deck.author = 'Sophia'
  deck.title = expand(safe.facts, safe.slides[0]?.title ?? '')
  deck.theme = { headFontFace: font, bodyFontFace: font, lang: 'en-US' }
  for (const page of safe.slides) compose(deck, page, safe)
  const bytes = await deck.write({ outputType: 'nodebuffer', compression: true })
  assert(Buffer.isBuffer(bytes) && bytes.length < 4000000 && bytes.readUInt32LE(0) === 0x04034b50)
  return reconcileMasters(bytes, safe.slides.length)
}

interface Archive {
  file(name: string): { async(type: 'string'): Promise<string> } | null
  file(name: string, value: string): void
  generateAsync(options: object): Promise<Buffer>
}
interface ZipReader {
  version: string
  loadAsync(data: Buffer): Promise<Archive>
}
function isZip(value: unknown): value is ZipReader {
  return (
    typeof value === 'function' &&
    'version' in value &&
    value.version === '3.10.1' &&
    'loadAsync' in value &&
    typeof value.loadAsync === 'function'
  )
}

// 4.0.1 emits a master override per slide but writes a single master. Repair
// only its redundant declarations on our own bounded output, never imported bytes.
async function reconcileMasters(bytes: Buffer, count: number) {
  const zip: unknown = requireHost('jszip')
  assert(isZip(zip), 'expected jszip 3.10.1')
  const archive = await zip.loadAsync(bytes)
  const types = '[Content_Types].xml'
  const manifest = await archive.file(types)?.async('string')
  assert(manifest && archive.file('ppt/slideMasters/slideMaster1.xml'))
  const master =
    /<Override PartName="\/(ppt\/slideMasters\/slideMaster\d+\.xml)" ContentType="application\/vnd\.openxmlformats-officedocument\.presentationml\.slideMaster\+xml"\/>/g
  const cleaned = manifest.replace(master, (declaration: string, path: string) =>
    archive.file(path) ? declaration : '',
  )
  assert.equal(cleaned.match(master)?.length, 1)
  assert.equal(cleaned.match(/PartName="\/ppt\/slides\/slide\d+\.xml"/g)?.length, count)
  for (const [, part] of cleaned.matchAll(/<Override PartName="\/([^"]+)"/g))
    assert(part && archive.file(part), 'missing declared part')
  archive.file(types, cleaned)
  return archive.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}
