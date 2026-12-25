import assert from 'node:assert/strict'
import test from 'node:test'
import { imageFacts } from './image-bytes.ts'
import {
  googleImageBody,
  ImageSpecError,
  readGoogleImageAnswer,
  type GoogleImageSpec,
  type InputImage,
} from './google-image.ts'
import { sendGoogleImage } from './google-image-send.ts'

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const png = (w: number, h: number) =>
  new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...u32(13),
    0x49,
    0x48,
    0x44,
    0x52,
    ...u32(w),
    ...u32(h),
    8,
    6,
    0,
    0,
    0,
  ])
const jpeg = (w: number, h: number) =>
  new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0,
    6,
    0x4a,
    0x46,
    0x49,
    0x46,
    0xff,
    0xc0,
    0,
    11,
    8,
    h >> 8,
    h & 255,
    w >> 8,
    w & 255,
    3,
    0,
    0,
  ])
const webp = (w: number, h: number) => {
  const b = new Uint8Array(30)
  b.set(Buffer.from('RIFF', 'ascii'), 0)
  b.set(Buffer.from('WEBPVP8X', 'ascii'), 8)
  b.set([(w - 1) & 255, ((w - 1) >> 8) & 255, 0, (h - 1) & 255, ((h - 1) >> 8) & 255, 0], 24)
  return b
}
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')

const refusedAs = (spec: GoogleImageSpec, code: string) =>
  assert.throws(
    () => googleImageBody(spec),
    (e: unknown) => e instanceof ImageSpecError && e.code === code,
  )
const reply = (status: number, text: string) => () => Promise.resolve(new Response(text, { status }))

const SPEC: GoogleImageSpec = { model: 'gemini-nano-banana-3', brief: 'A quiet harbour at dawn', inputs: [] }

test('image bytes: type and size come from the bytes, not from a claim', () => {
  assert.deepEqual(imageFacts(png(1024, 768)), { mime: 'image/png', width: 1024, height: 768 })
  assert.deepEqual(imageFacts(jpeg(640, 480)), { mime: 'image/jpeg', width: 640, height: 480 })
  assert.deepEqual(imageFacts(webp(300, 200)), { mime: 'image/webp', width: 300, height: 200 })
  assert.equal(imageFacts(new Uint8Array([1, 2, 3])), null)
  assert.equal(imageFacts(png(0, 10)), null, 'a zero side is not an image')
  assert.equal(imageFacts(png(20000, 10)), null, 'past the largest side')
})

test('a generate request is stateless, PNG, and carries only the options asked for', () => {
  const body = googleImageBody({ ...SPEC, aspectRatio: '16:9', imageSize: '1K', thinkingLevel: 'minimal' })
  assert.deepEqual(body, {
    model: 'gemini-nano-banana-3',
    input: [{ type: 'text', text: 'A quiet harbour at dawn' }],
    response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: '16:9', image_size: '1K' },
    generation_config: { thinking_level: 'minimal' },
    store: false,
  })
  assert.equal('previous_interaction_id' in body, false)
})

test('a region edit sends the base image and its mask, annotated, before the brief', () => {
  const inputs: InputImage[] = [
    { role: 'base_image', mime: 'image/jpeg', bytes: jpeg(800, 600) },
    { role: 'mask', mime: 'image/png', bytes: png(800, 600) },
    { role: 'reference', mime: 'image/png', bytes: png(64, 64) },
  ]
  const body = googleImageBody({ ...SPEC, inputs, background: 'transparent' })
  const input = body.input
  assert.ok(Array.isArray(input))
  assert.deepEqual(
    input.map((i: { annotations?: unknown; type: string }) => [i.type, i.annotations ?? null]),
    [
      ['image', [{ reference_type: 'base_image' }]],
      ['image', [{ reference_type: 'mask' }]],
      ['image', null],
      ['text', null],
    ],
  )
  assert.deepEqual(body.response_format, { type: 'image', mime_type: 'image/png', background: 'transparent' })
})

test('a spec that cannot be right is refused before anything is sent', () => {
  refusedAs({ ...SPEC, brief: '   ' }, 'brief_length')
  refusedAs({ ...SPEC, brief: 'x'.repeat(8001) }, 'brief_length')
  refusedAs({ ...SPEC, inputs: [{ role: 'mask', mime: 'image/png', bytes: png(8, 8) }] }, 'mask_without_base')
  refusedAs({ ...SPEC, inputs: [{ role: 'reference', mime: 'image/png', bytes: jpeg(8, 8) }] }, 'input_not_its_type')
  const base: InputImage = { role: 'base_image', mime: 'image/png', bytes: png(100, 100) }
  refusedAs({ ...SPEC, inputs: [base, { role: 'mask', mime: 'image/png', bytes: png(100, 99) }] }, 'mask_size_mismatch')
  refusedAs({ ...SPEC, inputs: [base, { role: 'mask', mime: 'image/jpeg', bytes: jpeg(100, 100) }] }, 'mask_not_png')
  refusedAs({ ...SPEC, inputs: [base, base] }, 'one_base_one_mask')
})

const answer = (status: string, content: unknown[], extra: Record<string, unknown> = {}) => ({
  id: 'int-1',
  status,
  steps: [
    { type: 'thought', content: [{ type: 'image', data: b64(png(4, 4)), mime_type: 'image/png' }] },
    { type: 'model_output', content },
  ],
  ...extra,
})

test('only final images are candidates; thought images are never kept', () => {
  const out = readGoogleImageAnswer(
    answer(
      'completed',
      [
        { type: 'text', text: 'Here it is' },
        { type: 'image', data: b64(png(1024, 1024)), mime_type: 'image/png' },
      ],
      { usage: { total_input_tokens: 12, total_output_tokens: 1120, note: 'x', bad: -1 } },
    ),
  )
  assert.equal(out.kind, 'images')
  if (out.kind !== 'images') return
  assert.equal(out.images.length, 1)
  assert.equal(out.images[0]?.width, 1024)
  assert.equal(out.text, 'Here it is')
  assert.deepEqual(out.usage, { total_input_tokens: 12, total_output_tokens: 1120 })
})

test('a finished answer without an image is a refusal, never an empty success', () => {
  const out = readGoogleImageAnswer(answer('completed', [{ type: 'text', text: 'I cannot make that.' }]))
  assert.deepEqual(out, { kind: 'refused', interactionId: 'int-1', status: 'completed', text: 'I cannot make that.' })
  assert.equal(readGoogleImageAnswer(answer('incomplete', [])).kind, 'refused')
})

test('an image whose bytes are not what they claim makes the whole answer invalid', () => {
  const wrong = answer('completed', [{ type: 'image', data: b64(jpeg(10, 10)), mime_type: 'image/png' }])
  assert.deepEqual(readGoogleImageAnswer(wrong), { kind: 'invalid', reason: 'image_not_its_type' })
  const notBase64 = answer('completed', [{ type: 'image', data: 'not base64!', mime_type: 'image/png' }])
  assert.equal(readGoogleImageAnswer(notBase64).kind, 'invalid')
  assert.equal(readGoogleImageAnswer('nope').kind, 'invalid')
})

const ticking = () => {
  let t = 0
  return () => (t += 5)
}

test('send: an HTTP answer is definite, a lost one is uncertain, a stopped one was never sent', async () => {
  const body = googleImageBody(SPEC)
  const ok = await sendGoogleImage({
    apiKey: 'k',
    body,
    timeoutMs: 1000,
    fetch: reply(200, '{"id":"a"}'),
    now: ticking(),
  })
  assert.deepEqual(ok, { kind: 'answered', answer: { id: 'a' }, elapsedMs: 5 })
  const refused = await sendGoogleImage({
    apiKey: 'k',
    body,
    timeoutMs: 1000,
    fetch: reply(400, '{"error":{"message":"bad mask"}}'),
    now: ticking(),
  })
  assert.deepEqual(refused, { kind: 'http_error', status: 400, message: 'bad mask', elapsedMs: 5 })
  const garbled = await sendGoogleImage({
    apiKey: 'k',
    body,
    timeoutMs: 1000,
    fetch: reply(200, '<html>'),
    now: ticking(),
  })
  assert.equal(garbled.kind, 'uncertain')
  const lost = await sendGoogleImage({
    apiKey: 'k',
    body,
    timeoutMs: 1000,
    fetch: () => Promise.reject(new TypeError('socket hang up')),
    now: ticking(),
  })
  assert.deepEqual(lost, { kind: 'uncertain', reason: 'network', elapsedMs: 5 })
  const stop = AbortSignal.abort()
  let called = false
  const stopped = await sendGoogleImage({
    apiKey: 'k',
    body,
    timeoutMs: 1000,
    stop,
    fetch: () => {
      called = true
      return Promise.reject(new Error('unreachable'))
    },
  })
  assert.deepEqual(stopped, { kind: 'not_sent', reason: 'stopped' })
  assert.equal(called, false)
})

test('send: the key goes in a header, never the URL, and redirects are refused', async () => {
  let seen: { url: string; init: RequestInit } | null = null
  const capture = (url: string | URL | Request, init?: RequestInit) => {
    seen = { url: url instanceof Request ? url.url : url.toString(), init: init ?? {} }
    return Promise.resolve(new Response('{}', { status: 200 }))
  }
  await sendGoogleImage({ apiKey: 'secret', body: googleImageBody(SPEC), timeoutMs: 1000, fetch: capture })
  assert.ok(seen)
  const { url, init } = seen as { url: string; init: RequestInit }
  assert.equal(url.includes('secret'), false)
  assert.equal(new Headers(init.headers).get('x-goog-api-key'), 'secret')
  assert.equal(init.redirect, 'error')
})
