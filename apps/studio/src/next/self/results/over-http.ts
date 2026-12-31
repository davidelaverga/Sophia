// A service of results (port.ts) over HTTP (docs/plans/results-from-a-service.md): one stream that is followed, and a request for each thing one did. `fetch` and the headers are
// whoever's joins it, for they carry who one is; a token never goes in an address.
import type { GoalEvent, GoalSeen } from '../goals.ts'
import type { Mends } from '../things/check.ts'
import type { Touched } from '../things/record.ts'
import { Refused, type Hears, type Kept, type Results } from './port.ts'

export interface Over {
  /** Without a stroke at its end. */
  base: string
  fetch: typeof fetch
  headers?: () => Promise<Readonly<Record<string, string>>>
  /** Whether it checks again and repairs what is asked: where it doesn't, nothing on the table offers it. */
  mends?: boolean
}
/** The service says something every ten seconds, if only that it is there: after so much silence it isn't. */
const SILENT = 25_000
/** What one did is asked again where it has no answer by then: under the same key it is kept once. */
const ANSWERS = 15_000
/** Asked again as it is, these may have another answer; whatever else is refused stays so. */
const AGAIN: ReadonlySet<number> = new Set([401, 408, 425, 429])
type Said =
  | { is: 'all'; records: readonly Kept[]; goals?: readonly GoalSeen[]; events?: readonly GoalEvent[] }
  | ({ is: 'record' } & Kept)
  | { is: 'gone'; id: string }
  | { is: 'goals'; goals: readonly GoalSeen[]; events: readonly GoalEvent[] }

const has = (is: unknown, name: string): unknown =>
  typeof is === 'object' && is !== null ? Reflect.get(is, name) : undefined
const isNumbered = (is: unknown): boolean => typeof has(is, 'sequence') === 'number' && has(is, 'record') !== undefined
const areLists = (...all: readonly unknown[]): boolean => all.every((one) => one === undefined || Array.isArray(one))
/** Said in a way that is known here. What a record is made of is looked at where it is laid. */
function isSaid(is: unknown): is is Said {
  const [what, records] = [has(is, 'is'), has(is, 'records')]
  if (what === 'record') return isNumbered(is)
  if (what === 'gone') return typeof has(is, 'id') === 'string'
  if (what !== 'all' && what !== 'goals') return false
  const isWhole = what === 'goals' || (Array.isArray(records) && records.every(isNumbered))
  return isWhole && areLists(has(is, 'goals'), has(is, 'events'))
}

/** What is whole of a stream until now, and what is left of it: a block ends with an empty line, and what begins with a colon is no news. */
export function blocksOf(text: string): { all: readonly string[]; rest: string } {
  const blocks = text.replaceAll('\r\n', '\n').split('\n\n')
  const rest = blocks.pop() ?? ''
  const all = blocks.flatMap((block) => {
    const data = block.split('\n').flatMap((line) => (line.startsWith('data:') ? [line.slice(5).trimStart()] : []))
    return data.length > 0 ? [data.join('\n')] : []
  })
  return { all, rest }
}
/** What it doesn't know is left out: a newer service may say more. */
function hearsIt(hears: Hears, said: unknown): void {
  if (!isSaid(said)) return
  if (said.is === 'record') hears.record(said)
  if (said.is === 'gone') hears.gone(said.id)
  if (said.is === 'all') hears.all(said.records)
  if (said.is === 'all' || said.is === 'goals') hears.goals(said.goals ?? [], said.events ?? [])
}
const whyOf = async (answer: Response): Promise<string> => {
  const why = has(await answer.json().catch(() => null), 'why')
  return typeof why === 'string' ? why : ''
}
/** Gives up what was asked where nothing of it was heard for so long. */
class Watch {
  private readonly stop = new AbortController()
  private late: ReturnType<typeof setTimeout> | undefined
  readonly signal: AbortSignal
  constructor(signal: AbortSignal) {
    this.signal = AbortSignal.any([signal, this.stop.signal])
    this.hears()
  }
  hears(): void {
    this.ends()
    this.late = setTimeout(() => this.stop.abort(), SILENT)
  }
  ends(): void {
    clearTimeout(this.late)
  }
}
async function reads(body: ReadableStream<Uint8Array<ArrayBuffer>>, hears: Hears, watch: Watch): Promise<void> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader()
  let text = ''
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    watch.hears()
    const { all, rest } = blocksOf(text + next.value)
    text = rest
    for (const one of all) hearsIt(hears, JSON.parse(one))
  }
}

export function resultsOver({ base, fetch: asks, headers = () => Promise.resolve({}), mends = false }: Over): Results {
  const posts = async (what: string, body: object, more: Readonly<Record<string, string>> = {}): Promise<Response> => {
    const answer = await asks(`${base}/${what}`, {
      method: 'POST',
      headers: { ...(await headers()), ...more, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ANSWERS),
    })
    if (answer.ok) return answer
    if (answer.status >= 400 && answer.status < 500 && !AGAIN.has(answer.status)) throw new Refused(await whyOf(answer))
    throw new Error(`${what}: ${String(answer.status)}`)
  }
  return {
    follows: async (hears, signal) => {
      const watch = new Watch(signal)
      try {
        const answer = await asks(`${base}/events`, {
          headers: { ...(await headers()), accept: 'text/event-stream' },
          signal: watch.signal,
        })
        if (!answer.ok || !answer.body) throw new Error(`events: ${String(answer.status)}`)
        await reads(answer.body, hears, watch)
      } finally {
        watch.ends()
      }
    },
    tells: async (is: Touched, key: string) => {
      const answer = await posts('touched', is, { 'idempotency-key': key })
      const sequence = has(await answer.json(), 'sequence')
      if (typeof sequence !== 'number') throw new Error('touched: kept, and not said under which number')
      return sequence
    },
    ...(mends && {
      mends: async (thing: string, version: number, what: Mends) => {
        await posts('mend', { thing, version, what })
      },
    }),
  }
}
