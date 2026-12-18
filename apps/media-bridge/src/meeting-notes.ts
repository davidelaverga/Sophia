// Opt-in meeting notes (docs/plans/meeting-notes-transcription.md): the pieces that turn a consented member's microphone
// into a speaker-attributed transcript with gemini-transcribe-1. NOT WIRED: no session records or sends anything yet.
// Turning it on needs the owner's decisions the plan lists (consent, retention, who writes the summary) and a live
// check with a paid-tier key (Google may use free-tier content to improve its products).
//
//  - Who spoke comes from the LiveKit track the audio arrived on (the member's signed identity), never from Google's
//    diarization: each member's audio is cut and transcribed apart, so there is no 8-speaker or 15-minute diarization
//    limit, and a guess can never name the wrong member.
//  - Audio is kept in memory only, one member's current segment at a time, and only while that member has consented.
//    A segment ends at a pause (SEGMENT_PAUSE_MS) or at SEGMENT_MAX_MS; silence alone never becomes a segment.
//  - A transcript is data: what Google returns is read field by field, never followed.
import { INPUT_RATE, isAudible, pcmBytes } from './audio.ts'

/** A pause this long ends a member's segment. */
export const SEGMENT_PAUSE_MS = 1200
/** No segment is longer than this: a long monologue is cut, so a lost request loses at most this much. */
export const SEGMENT_MAX_MS = 60_000
export const TRANSCRIBE_MODEL = 'gemini-transcribe-1'
const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions'

/** One member's speech, from `startMs` (the bridge's clock), as 16 kHz mono PCM. */
export interface Segment {
  actorId: string
  startMs: number
  pcm: Int16Array
}

/** One member's audio, cut into segments of speech. */
export class SegmentCutter {
  private readonly actorId: string
  private chunks: Int16Array[] = []
  private samples = 0
  private startMs = 0
  private lastSoundMs = 0
  private spoke = false

  constructor(actorId: string) {
    this.actorId = actorId
  }

  /** A chunk of this member's 16 kHz audio heard at `now`; a segment it ends comes back. */
  push(chunk: Int16Array, now: number): Segment | null {
    const audible = isAudible(chunk)
    if (!this.spoke && !audible) return null
    if (!this.spoke) {
      this.spoke = true
      this.startMs = now
    }
    this.chunks.push(chunk)
    this.samples += chunk.length
    if (audible) this.lastSoundMs = now
    const paused = now - this.lastSoundMs >= SEGMENT_PAUSE_MS
    const full = (this.samples / INPUT_RATE) * 1000 >= SEGMENT_MAX_MS
    return paused || full ? this.flush() : null
  }

  /** The member stopped (left, withdrew consent, notes ended): what they said so far, or null. */
  flush(): Segment | null {
    if (!this.spoke) return null
    const pcm = new Int16Array(this.samples)
    let at = 0
    for (const c of this.chunks) {
      pcm.set(c, at)
      at += c.length
    }
    const segment = { actorId: this.actorId, startMs: this.startMs, pcm }
    this.chunks = []
    this.samples = 0
    this.spoke = false
    return segment
  }

  /** Consent withdrawn: what was held is dropped, never sent. */
  discard(): void {
    this.chunks = []
    this.samples = 0
    this.spoke = false
  }
}

/** A WAV file of 16-bit mono PCM: what the transcription request carries inline. */
export function wav(pcm: Int16Array, rate = INPUT_RATE): Buffer {
  const data = pcmBytes(pcm)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0, 'ascii')
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8, 'ascii')
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36, 'ascii')
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

/** The Interactions API request for one segment: verbatim, word timestamps, language detected. */
export function transcriptionRequest(segment: Segment, model = TRANSCRIBE_MODEL): Record<string, unknown> {
  return {
    model,
    input: [{ type: 'audio', data: wav(segment.pcm).toString('base64'), mime_type: 'audio/wav' }],
    generation_config: {
      transcription_config: { mode: { type: 'verbatim', timestamp_granularities: ['word'] }, language_codes: [] },
    },
  }
}

export interface Word {
  text: string
  /** Seconds from the segment's start. */
  start: number
  end: number
  language: string | null
}

const seconds = (v: unknown): number | null => {
  if (typeof v !== 'string' || !/^\d+(\.\d+)?s$/.test(v)) return null
  return Number(v.slice(0, -1))
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

function word(a: unknown): Word | null {
  if (!record(a) || a.type !== 'word_info' || typeof a.text !== 'string') return null
  const start = seconds(a.start_offset)
  const end = seconds(a.end_offset)
  if (start === null || end === null) return null
  return { text: a.text, start, end, language: typeof a.language_code === 'string' ? a.language_code : null }
}

const annotationsOf = (step: unknown): unknown[] =>
  record(step) ? list(step.content).flatMap((c) => (record(c) ? list(c.annotations) : [])) : []

/** The words of a transcription response, in order; anything else in it is ignored. */
export function wordsOf(response: unknown): Word[] {
  if (!record(response)) return []
  return list(response.steps)
    .flatMap(annotationsOf)
    .map(word)
    .filter((w): w is Word => w !== null)
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>

/** Transcribe one segment. The key goes in a header, never a URL or a log; a failure says only its status. */
export async function transcribeSegment(segment: Segment, apiKey: string, fetcher: Fetch = fetch): Promise<Word[]> {
  const res = await fetcher(INTERACTIONS_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(transcriptionRequest(segment)),
  })
  if (!res.ok) throw new Error(`transcription failed: ${String(res.status)}`)
  return wordsOf(await res.json())
}

/** One line of the notes: a member's words from one segment, placed on the meeting's clock. */
export interface Line {
  actorId: string
  atMs: number
  text: string
}

/**
 * The meeting's lines in the order they were said: each segment's words, on the bridge's clock. Two members talking over
 * each other keep their own lines, ordered by when each began.
 */
export function mergeLines(results: ReadonlyArray<{ segment: Segment; words: readonly Word[] }>): Line[] {
  const lines: Line[] = []
  for (const { segment, words } of results) {
    const text = words
      .map((w) => w.text)
      .join(' ')
      .trim()
    if (!text) continue
    lines.push({ actorId: segment.actorId, atMs: segment.startMs + Math.round((words[0]?.start ?? 0) * 1000), text })
  }
  return lines.toSorted((a, b) => a.atMs - b.atMs || a.actorId.localeCompare(b.actorId))
}
