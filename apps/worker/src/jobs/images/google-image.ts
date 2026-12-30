// One image job's request to Google's Interactions API and the reading of its answer (decision D15, architecture 07
// §3). Every request is stateless: `store:false`, the selected bytes sent again, never `previous_interaction_id`, so
// no hidden Google conversation holds a project's images. An edit sends the selected original as `base_image` and,
// for a region, a PNG `mask`; the result is a new candidate, never a promise that pixels outside the region stayed.
//
// Only final output counts: images in `model_output` steps. Thought images are never candidates. Each image's bytes
// must be what they claim (image-bytes.ts); a completed answer without one is a failure, not an empty success.
//
// Wire names follow Google's Nano Banana 3 guide of 18 Dec 2026 (response_format, background, the base_image and mask
// annotations). They are source-bound but not yet live-verified: the first real request is the probe.
import { imageFacts, type ImageFacts, type ImageMime } from './image-bytes.ts'

export const GOOGLE_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions'

export const ASPECT_RATIOS = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
  '1:4',
  '4:1',
  '1:8',
  '8:1',
] as const
export const IMAGE_SIZES = ['1K', '2K', '4K'] as const
export const BACKGROUNDS = ['auto', 'opaque', 'transparent'] as const
export const THINKING_LEVELS = ['minimal', 'medium', 'high'] as const

export type AspectRatio = (typeof ASPECT_RATIOS)[number]
export type ImageSize = (typeof IMAGE_SIZES)[number]
export type Background = (typeof BACKGROUNDS)[number]
export type ThinkingLevel = (typeof THINKING_LEVELS)[number]

/** How an input image is used: a reference to draw on, the image being edited, or the region to change in it. */
export type InputRole = 'reference' | 'base_image' | 'mask'

export interface InputImage {
  readonly role: InputRole
  readonly mime: ImageMime
  readonly bytes: Uint8Array
}

export interface GoogleImageSpec {
  readonly model: string
  readonly brief: string
  readonly inputs: readonly InputImage[]
  readonly aspectRatio?: AspectRatio
  readonly imageSize?: ImageSize
  readonly background?: Background
  readonly thinkingLevel?: ThinkingLevel
}

export const MAX_BRIEF_CHARS = 8000
export const MAX_INPUT_IMAGES = 14

/** Why a spec cannot be sent; nothing was sent, so nothing was billed. */
export class ImageSpecError extends Error {
  readonly code: string
  constructor(code: string) {
    super(`Image request refused before sending: ${code}`)
    this.name = 'ImageSpecError'
    this.code = code
  }
}

const count = (inputs: readonly InputImage[], role: InputRole) => inputs.filter((i) => i.role === role).length

function checkInputs(inputs: readonly InputImage[]): void {
  if (inputs.length > MAX_INPUT_IMAGES) throw new ImageSpecError('too_many_inputs')
  if (count(inputs, 'base_image') > 1 || count(inputs, 'mask') > 1) throw new ImageSpecError('one_base_one_mask')
  if (count(inputs, 'mask') === 1 && count(inputs, 'base_image') === 0) throw new ImageSpecError('mask_without_base')
  for (const input of inputs) {
    const facts = imageFacts(input.bytes)
    if (facts?.mime !== input.mime) throw new ImageSpecError('input_not_its_type')
    if (input.role === 'mask' && input.mime !== 'image/png') throw new ImageSpecError('mask_not_png')
  }
}

/** A mask must cover the image it edits exactly; a mismatch would move the region. */
function checkMaskFits(inputs: readonly InputImage[]): void {
  const base = inputs.find((i) => i.role === 'base_image')
  const mask = inputs.find((i) => i.role === 'mask')
  if (!base || !mask) return
  const b = imageFacts(base.bytes)
  const m = imageFacts(mask.bytes)
  if (b?.width !== m?.width || b?.height !== m?.height) throw new ImageSpecError('mask_size_mismatch')
}

function inputContent(input: InputImage) {
  const content = { type: 'image', mime_type: input.mime, data: Buffer.from(input.bytes).toString('base64') }
  return input.role === 'reference' ? content : { ...content, annotations: [{ reference_type: input.role }] }
}

/** The request body for one job. Throws ImageSpecError before anything is sent. */
export function googleImageBody(spec: GoogleImageSpec): Record<string, unknown> {
  const brief = spec.brief.trim()
  if (!brief || brief.length > MAX_BRIEF_CHARS) throw new ImageSpecError('brief_length')
  checkInputs(spec.inputs)
  checkMaskFits(spec.inputs)
  const format = {
    type: 'image',
    mime_type: 'image/png',
    ...(spec.aspectRatio ? { aspect_ratio: spec.aspectRatio } : {}),
    ...(spec.imageSize ? { image_size: spec.imageSize } : {}),
    ...(spec.background ? { background: spec.background } : {}),
  }
  return {
    model: spec.model,
    input: [...spec.inputs.map(inputContent), { type: 'text', text: brief }],
    response_format: format,
    ...(spec.thinkingLevel ? { generation_config: { thinking_level: spec.thinkingLevel } } : {}),
    store: false,
  }
}

export interface GeneratedImage extends ImageFacts {
  readonly bytes: Uint8Array
}

export type GoogleImageOutcome =
  | {
      readonly kind: 'images'
      readonly interactionId: string | null
      readonly images: readonly GeneratedImage[]
      readonly text: string | null
      readonly usage: Readonly<Record<string, number>> | null
    }
  | {
      readonly kind: 'refused'
      readonly interactionId: string | null
      readonly status: string
      readonly text: string | null
    }
  | { readonly kind: 'invalid'; readonly reason: string }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

function decodeImage(block: Record<string, unknown>): GeneratedImage | 'bad' {
  const data = asString(block.data)
  if (!data || !BASE64.test(data)) return 'bad'
  const bytes = new Uint8Array(Buffer.from(data, 'base64'))
  const facts = imageFacts(bytes)
  const declared = asString(block.mime_type)
  if (!facts || (declared !== null && declared !== facts.mime)) return 'bad'
  return { ...facts, bytes }
}

/** The final output blocks: those of `model_output` steps, never thoughts. */
function outputBlocks(answer: Record<string, unknown>): Record<string, unknown>[] {
  return asArray(answer.steps)
    .filter(isRecord)
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => asArray(step.content).filter(isRecord))
}

/** Token counts only: anything that is not a finite non-negative number is left out, never guessed. */
function readUsage(value: unknown): Readonly<Record<string, number>> | null {
  if (!isRecord(value)) return null
  const entries = Object.entries(value).filter(
    (e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] >= 0,
  )
  return entries.length ? Object.fromEntries(entries) : null
}

function readImages(blocks: Record<string, unknown>[]): GeneratedImage[] | 'bad' {
  const decoded = blocks.filter((b) => b.type === 'image').map(decodeImage)
  if (decoded.some((d) => d === 'bad')) return 'bad'
  return decoded.filter((d): d is GeneratedImage => d !== 'bad')
}

/** Reads one answer. `refused`: the provider finished without an image (a safety refusal, an incomplete turn). */
export function readGoogleImageAnswer(answer: unknown): GoogleImageOutcome {
  if (!isRecord(answer)) return { kind: 'invalid', reason: 'not_an_object' }
  const interactionId = asString(answer.id)
  const status = asString(answer.status) ?? 'unknown'
  const blocks = outputBlocks(answer)
  const text = blocks.flatMap((b) => (b.type === 'text' ? [asString(b.text) ?? ''] : [])).join('\n') || null
  const images = readImages(blocks)
  if (images === 'bad') return { kind: 'invalid', reason: 'image_not_its_type' }
  if (status !== 'completed' || images.length === 0) return { kind: 'refused', interactionId, status, text }
  return { kind: 'images', interactionId, images, text, usage: readUsage(answer.usage) }
}
