// Opt-in meeting notes (meeting-notes.ts): cutting a member's speech, the request, reading Google's words and merging.
// No Google call: the request is checked as built, and the response is a fake in the documented shape.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { INPUT_CHUNK } from './audio.ts'
import {
  mergeLines,
  SEGMENT_MAX_MS,
  SEGMENT_PAUSE_MS,
  SegmentCutter,
  transcribeSegment,
  transcriptionRequest,
  wav,
  wordsOf,
  type Segment,
} from './meeting-notes.ts'

const LUIS = '11111111-1111-4111-8111-111111111111'
const DAVIDE = '22222222-2222-4222-8222-222222222222'
const CHUNK_MS = 100
const voice = () => new Int16Array(INPUT_CHUNK).fill(2000)
const quiet = () => new Int16Array(INPUT_CHUNK)
const response = (words: Array<[string, string, string]>) => ({
  id: 'interactions/x',
  status: 'completed',
  steps: [
    {
      type: 'model_output',
      content: [
        {
          type: 'text',
          text: words.map((w) => w[0]).join(' '),
          annotations: words.map(([text, start, end]) => ({
            type: 'word_info',
            text,
            speaker: 'spk:0',
            language_code: 'en',
            start_offset: start,
            end_offset: end,
          })),
        },
      ],
    },
  ],
})

describe('a member’s speech, cut into segments', () => {
  it('silence alone is never a segment; speech ends at a pause', () => {
    const cut = new SegmentCutter(LUIS)
    let t = 0
    for (let i = 0; i < 20; i++) assert.equal(cut.push(quiet(), (t += CHUNK_MS)), null)
    const start = (t += CHUNK_MS)
    assert.equal(cut.push(voice(), start), null)
    for (let i = 0; i < 9; i++) assert.equal(cut.push(voice(), (t += CHUNK_MS)), null)
    let seg: Segment | null = null
    for (let i = 0; i < SEGMENT_PAUSE_MS / CHUNK_MS && !seg; i++) seg = cut.push(quiet(), (t += CHUNK_MS))
    assert.ok(seg)
    assert.equal(seg.actorId, LUIS)
    assert.equal(seg.startMs, start)
    assert.equal(seg.pcm.length, (10 + SEGMENT_PAUSE_MS / CHUNK_MS) * INPUT_CHUNK)
    assert.equal(cut.flush(), null, 'nothing held after it')
  })

  it('a monologue is cut at the longest segment', () => {
    const cut = new SegmentCutter(LUIS)
    let seg: Segment | null = null
    let n = 0
    while (!seg) seg = cut.push(voice(), (n += 1) * CHUNK_MS)
    assert.equal(n, SEGMENT_MAX_MS / CHUNK_MS)
  })

  it('withdrawn consent drops what was held', () => {
    const cut = new SegmentCutter(LUIS)
    cut.push(voice(), 0)
    cut.discard()
    assert.equal(cut.flush(), null)
  })
})

describe('the transcription request and its words', () => {
  const segment: Segment = { actorId: LUIS, startMs: 5000, pcm: new Int16Array(16000).fill(7) }

  it('is a 16 kHz mono WAV, verbatim with word timestamps, language detected', () => {
    const file = wav(segment.pcm)
    assert.equal(file.length, 44 + 32000)
    assert.equal(file.toString('ascii', 0, 4), 'RIFF')
    assert.equal(file.readUInt32LE(24), 16000)
    const req = transcriptionRequest(segment) as { model: string; input: Array<Record<string, string>> }
    assert.equal(req.model, 'gemini-transcribe-1')
    assert.equal(req.input[0]?.mime_type, 'audio/wav')
    assert.equal(Buffer.from(req.input[0]?.data ?? '', 'base64').equals(file), true)
    assert.deepEqual((req as Record<string, unknown>).generation_config, {
      transcription_config: { mode: { type: 'verbatim', timestamp_granularities: ['word'] }, language_codes: [] },
    })
  })

  it('reads word_info annotations and nothing else', () => {
    const r = response([
      ['Hello', '0.100s', '0.400s'],
      ['world', '0.500s', '0.800s'],
    ])
    const content = r.steps[0]?.content[0]
    content?.annotations.push({ type: 'other', text: 'x' } as never, { type: 'word_info', text: 'bad' } as never)
    assert.deepEqual(wordsOf(r), [
      { text: 'Hello', start: 0.1, end: 0.4, language: 'en' },
      { text: 'world', start: 0.5, end: 0.8, language: 'en' },
    ])
    assert.deepEqual(wordsOf('nonsense'), [])
    assert.deepEqual(wordsOf({ steps: 'no' }), [])
  })

  it('sends the key in a header, never the URL, and says only the status of a failure', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = []
    const ok = (url: string, init: RequestInit) => {
      seen.push({ url, init })
      return Promise.resolve(Response.json(response([['Hi', '0.000s', '0.200s']])))
    }
    assert.deepEqual(await transcribeSegment(segment, 'secret-key', ok), [
      { text: 'Hi', start: 0, end: 0.2, language: 'en' },
    ])
    assert.equal(seen[0]?.url.includes('secret-key'), false)
    assert.equal(new Headers(seen[0]?.init.headers).get('x-goog-api-key'), 'secret-key')
    await assert.rejects(transcribeSegment(segment, 'secret-key', denied), { message: 'transcription failed: 429' })
  })
})

const denied = () => Promise.resolve(new Response('{"error":"quota for secret-key"}', { status: 429 }))
const seg = (actorId: string, startMs: number): Segment => ({ actorId, startMs, pcm: new Int16Array(0) })
const w = (text: string, start: number) => ({ text, start, end: start + 0.2, language: 'en' })

describe('the meeting’s lines', () => {
  it('orders each member’s words by when they were said, and skips empty segments', () => {
    assert.deepEqual(
      mergeLines([
        { segment: seg(LUIS, 10_000), words: [w('Ship', 0.5), w('it', 0.8)] },
        { segment: seg(DAVIDE, 9_000), words: [w('Wait', 1.0)] },
        { segment: seg(DAVIDE, 20_000), words: [] },
      ]),
      [
        { actorId: DAVIDE, atMs: 10_000, text: 'Wait' },
        { actorId: LUIS, atMs: 10_500, text: 'Ship it' },
      ],
    )
  })
})
