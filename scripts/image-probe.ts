// The Nano Banana 3 probe (decided 18 Dec 2026): the same briefs through the new default and the old one, at 1K, to
// measure time, usage and failures and to let Davide judge quality blind. Owner-operated: it spends on the Google key
// in GOOGLE_API_KEY (paid tier; Nano Banana 3 has no free tier). Output stays outside the repository.
//   GOOGLE_API_KEY=… node scripts/image-probe.ts [--out DIR] [--only N]
// Writes, per brief and model, the PNG and a results.json; blind.html shows each brief's two images as A and B in a
// random order, and key.json says which is which (open it only after judging).
import { randomInt } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import {
  googleImageBody,
  readGoogleImageAnswer,
  type AspectRatio,
  type GeneratedImage,
  type InputImage,
} from '../apps/worker/src/jobs/images/google-image.ts'
import { sendGoogleImage } from '../apps/worker/src/jobs/images/google-image-send.ts'

const MODELS = ['gemini-nano-banana-3', 'gemini-3.1-flash-image'] as const
const TIMEOUT_MS = 180_000

/** Work-shaped briefs (architecture 07 §6): UI fit, exact labels, illustration, photo, a die-cut. */
const BRIEFS: readonly { id: string; brief: string; aspect?: AspectRatio }[] = [
  {
    id: 'hero-ui',
    aspect: '16:9',
    brief:
      'Hero illustration for a calm project workspace app: soft violet light over paper, abstract shapes suggesting shared notes, no text.',
  },
  {
    id: 'labels',
    aspect: '16:9',
    brief:
      'Clean infographic with exactly three labelled steps in English: "Brief", "Explore", "Build". Arrows between them, flat style, white background.',
  },
  {
    id: 'onboarding',
    aspect: '9:16',
    brief:
      'Mobile onboarding screen illustration: a person and a small glowing light talking at a desk, warm evening tones, generous empty space at the top for a headline.',
  },
  {
    id: 'product-photo',
    aspect: '1:1',
    brief:
      'Studio product photo of a matte ceramic mug on a linen surface, soft daylight from the left, shallow depth of field.',
  },
  {
    id: 'moodboard',
    aspect: '16:9',
    brief:
      'Moodboard of six tiles for a Nordic café brand: textures, a colour swatch row, a logo sketch, a cup, a chair, a window.',
  },
  {
    id: 'dense-text',
    aspect: '4:5',
    brief:
      'Event poster with the title "Sophia Design Day", the date "21 January 2027" and the place "Berlin", modern Swiss layout.',
  },
  {
    id: 'icon-set',
    aspect: '1:1',
    brief:
      'A set of nine simple line icons on a grid: chat, voice, image, pin, version, people, light, folder, check. Consistent stroke.',
  },
  {
    id: 'portrait',
    aspect: '4:5',
    brief:
      'Editorial portrait of a designer at a large monitor showing colourful layouts, natural window light, candid.',
  },
  {
    id: 'sketch-to-art',
    aspect: '16:9',
    brief:
      'Turn this idea into a finished landing-page header image: a single paper boat on calm water at dusk, minimal.',
  },
  {
    id: 'diagram',
    aspect: '16:9',
    brief:
      'Hand-drawn style diagram of a team, an assistant and a shared canvas, connected by dotted lines, on cream paper.',
  },
]

/** A mask PNG: white over the left half, black elsewhere (which side Google treats as the region is what we measure). */
function halfMask(width: number, height: number): Uint8Array {
  const row = () => Buffer.from([0, ...Array.from({ length: width }, (_, x) => (x < width / 2 ? 255 : 0))])
  const raw = Buffer.concat(Array.from({ length: height }, row))
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 0, 0, 0, 0], 8)
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return new Uint8Array(
    Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]),
  )
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

interface Row {
  brief: string
  model: string
  case: 'generate' | 'region-edit'
  outcome: string
  elapsedMs: number | null
  file: string | null
  width: number | null
  height: number | null
  usage: Readonly<Record<string, number>> | null
}

async function runOne(apiKey: string, model: string, brief: string, inputs: InputImage[], aspect?: AspectRatio) {
  const body = googleImageBody({ model, brief, inputs, imageSize: '1K', ...(aspect ? { aspectRatio: aspect } : {}) })
  const sent = await sendGoogleImage({ apiKey, body, timeoutMs: TIMEOUT_MS })
  if (sent.kind !== 'answered') return { sent, outcome: null }
  return { sent, outcome: readGoogleImageAnswer(sent.answer) }
}

const EDIT_BRIEF = 'In the marked area only, change the colours to deep blue evening tones. Keep everything else.'

function editInputs(source: GeneratedImage): InputImage[] {
  return [
    { role: 'base_image', mime: 'image/png', bytes: source.bytes },
    { role: 'mask', mime: 'image/png', bytes: halfMask(source.width, source.height) },
  ]
}

type Probed = Awaited<ReturnType<typeof runOne>>

function failedRow(base: Row, { sent, outcome }: Probed): Row | null {
  const elapsedMs = 'elapsedMs' in sent ? sent.elapsedMs : null
  if (sent.kind === 'http_error') return { ...base, elapsedMs, outcome: `http_${sent.status}: ${sent.message ?? ''}` }
  if (!outcome) return { ...base, elapsedMs, outcome: sent.kind }
  if (outcome.kind !== 'images' || !outcome.images[0]) return { ...base, elapsedMs, outcome: outcome.kind }
  return null
}

/** A region edit works on the same model's generated image for the brief; none means nothing to edit. */
async function sendCase(apiKey: string, model: string, item: (typeof BRIEFS)[number], edit: boolean) {
  if (!edit) return runOne(apiKey, model, item.brief, [], item.aspect)
  const source = lastImage.get(`${model}/${item.id}`)
  return source ? runOne(apiKey, model, EDIT_BRIEF, editInputs(source)) : null
}

async function probeCase(apiKey: string, out: string, model: string, item: (typeof BRIEFS)[number], edit: boolean) {
  const kind = edit ? 'region-edit' : 'generate'
  const base: Row = {
    brief: item.id,
    model,
    case: kind,
    outcome: '',
    elapsedMs: null,
    file: null,
    width: null,
    height: null,
    usage: null,
  }
  const probed = await sendCase(apiKey, model, item, edit)
  if (!probed) return { ...base, outcome: 'skipped_no_source' }
  const failed = failedRow(base, probed)
  if (failed || probed.outcome?.kind !== 'images' || !probed.outcome.images[0]) return failed ?? base
  const image = probed.outcome.images[0]
  const file = `${item.id}--${model}--${kind}.png`
  writeFileSync(join(out, file), image.bytes)
  if (!edit) lastImage.set(`${model}/${item.id}`, image)
  const elapsedMs = probed.sent.kind === 'answered' ? probed.sent.elapsedMs : null
  return {
    ...base,
    elapsedMs,
    outcome: 'ok',
    file,
    width: image.width,
    height: image.height,
    usage: probed.outcome.usage,
  }
}

const lastImage = new Map<string, GeneratedImage>()

const img = (r: Row | undefined) => (r?.file ? `<img src="${r.file}">` : '<p>no image</p>')

function blindPage(rows: Row[], out: string): void {
  const key: Record<string, { A: string; B: string }> = {}
  const cells = BRIEFS.map((item) => {
    const files = rows.filter((r) => r.brief === item.id && r.case === 'generate')
    const [a, b] = randomInt(2) ? [files[1], files[0]] : [files[0], files[1]]
    key[item.id] = { A: a?.model ?? '-', B: b?.model ?? '-' }
    return `<section><h2>${item.id}</h2><p>${item.brief}</p><div><figure>${img(a)}<figcaption>A</figcaption></figure><figure>${img(b)}<figcaption>B</figcaption></figure></div></section>`
  })
  const style = 'body{font:14px system-ui;margin:24px}div{display:flex;gap:16px}img{max-width:46vw}'
  writeFileSync(join(out, 'blind.html'), `<!doctype html><meta charset=utf-8><style>${style}</style>${cells.join('')}`)
  writeFileSync(join(out, 'key.json'), JSON.stringify(key, null, 2))
}

async function main(): Promise<void> {
  const apiKey = process.env.GOOGLE_API_KEY
  if (!apiKey) throw new Error('Set GOOGLE_API_KEY (a paid-tier Gemini API key).')
  const args = process.argv.slice(2)
  const out = args.includes('--out')
    ? String(args[args.indexOf('--out') + 1])
    : join(tmpdir(), 'sophia-next', `image-probe-${Date.now()}`)
  const only = args.includes('--only') ? Number(args[args.indexOf('--only') + 1]) : BRIEFS.length
  mkdirSync(out, { recursive: true })
  const rows: Row[] = []
  for (const item of BRIEFS.slice(0, only)) {
    for (const model of MODELS) {
      for (const edit of [false, true]) {
        const row = await probeCase(apiKey, out, model, item, edit)
        rows.push(row)
        console.log(`${row.brief} ${row.model} ${row.case}: ${row.outcome} ${row.elapsedMs ?? '-'} ms`)
      }
    }
  }
  writeFileSync(join(out, 'results.json'), JSON.stringify(rows, null, 2))
  blindPage(rows, out)
  console.log(`Done: ${out}/blind.html (key.json says which model is A)`)
}

await main()
