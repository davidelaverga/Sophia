// A service of results on one's own computer (docs/plans/results-from-a-service.md), small enough to be read by whoever writes a real one: it keeps the records in a file, tells
// every window that follows it, and does what a `Touched` asks. Each record is checked by the page's own contract (src/next/self/things/record.ts) before it is kept.
// It looks at no one's rights: there is one person here. A real service resolves who asks, and what they may do, on every request.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { wrongWith } from '../src/next/self/things/record.ts'

const PING = 10_000
const MOST = 200_000
/** So many keys are remembered: what comes twice under one is kept once. */
const KEYS = 500
const now = () => new Date().toISOString()

/** What one did, done to that record: another record, or why it can't be. The one that is given isn't changed. */
export function touchedBy(record, { version, did, state }) {
  const last = record.versions.length - 1
  const { is } = record.versions[last]
  const as = (next) => ({ ...record, versions: record.versions.with(last, { ...record.versions[last], is: next }) })
  if (did.is === 'back') {
    const one = record.versions[did.to]
    if (!one || did.to === last) return { why: 'That version isn’t there any more.' }
    const what = `You went back to version ${String(did.to + 1)}`
    return { record: { ...record, versions: [...record.versions, { ...one, by: 'you', what, at: now() }] } }
  }
  if (version !== last) return { why: 'There is a newer version of it now.' }
  if (did.is === 'choose' && 'taken' in is) return { record: as({ ...is, taken: did.option }) }
  if (record.kind !== 'learning') return { record }
  // Done on how it stood then: where somebody used it meanwhile, that isn't how it stands.
  if (state?.sequence !== is.state.sequence) return { why: 'It was changed in another window.' }
  const next = { ...is.state, sequence: is.state.sequence + 1 }
  if (did.is === 'set') return { record: as({ ...is, state: { ...next, step: did.value } }) }
  return { record: as({ ...is, state: { ...next, visual: did.part } }) }
}

export class ResultsService {
  /** By its id: the record, and the number of the change it was last another by. */
  all = new Map()
  sequence = 0
  goals = { goals: [], events: [] }
  followers = new Set()
  /** What came of each key; the same comes of it again. */
  answers = new Map()
  /** All that was told, for whoever wants to see it. */
  told = []
  /** `file`: where they are kept; null for nowhere. `mends`: told where something is to be checked again or repaired. */
  constructor({ file = null, mends = null } = {}) {
    this.file = file
    if (file) mkdirSync(dirname(file), { recursive: true })
    this.mends = mends
    if (file && existsSync(file))
      for (const one of JSON.parse(readFileSync(file, 'utf8'))) this.counts(one.record, one.sequence)
  }
  of(id) {
    return this.all.get(id)?.record
  }
  counts(record, sequence) {
    this.all.set(record.id, { record, sequence })
    this.sequence = Math.max(this.sequence, sequence)
  }
  keeps() {
    if (!this.file) return
    writeFileSync(`${this.file}.new`, JSON.stringify([...this.all.values()]))
    renameSync(`${this.file}.new`, this.file)
  }
  says(value, to = this.followers) {
    for (const res of to) res.write(`data: ${JSON.stringify(value)}\n\n`)
  }
  /** Kept, and told to every window. Throws where it is no record. */
  puts(record) {
    const wrong = wrongWith(record)
    if (wrong.length > 0) throw new Error(`“${String(record?.id)}”: ${wrong.join('; ')}`)
    if (JSON.stringify(this.of(record.id)) === JSON.stringify(record)) return
    this.counts(record, this.sequence + 1)
    this.keeps()
    this.says({ is: 'record', ...this.all.get(record.id) })
  }
  throws(id) {
    if (!this.all.delete(id)) return
    this.keeps()
    this.says({ is: 'gone', id })
  }
  /** How far each thing that was asked is: `goals` and `events` as next/self/goals.ts has them. */
  goes(goals, events) {
    this.goals = { goals, events }
    this.says({ is: 'goals', ...this.goals })
  }

  /* ── What is asked of it ── */
  follows(res) {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    })
    this.says({ is: 'all', records: [...this.all.values()], ...this.goals }, [res])
    this.followers.add(res)
    const pings = setInterval(() => res.write(': ping\n\n'), PING)
    res.on('close', () => {
      clearInterval(pings)
      this.followers.delete(res)
    })
  }
  /** Status and body: 200 with the number its record has once it is kept, 409 with why where it can't be. */
  touched(is, key) {
    const before = this.answers.get(key)
    if (before) return before
    const record = this.of(is?.thing)
    const came = record ? touchedBy(record, is) : { why: 'It isn’t there any more.' }
    const wrong = came.record ? wrongWith(came.record) : []
    const answer = came.why ?? (wrong.length > 0 ? 'That can’t be done with it.' : null)
    if (answer === null) {
      this.told.push(is)
      this.puts(came.record)
    }
    const says =
      answer === null
        ? { status: 200, body: { sequence: this.all.get(is.thing).sequence } }
        : { status: 409, body: { why: answer } }
    this.answers.set(key, says)
    if (this.answers.size > KEYS) this.answers.delete(this.answers.keys().next().value)
    return says
  }
  /** Whether it was its to answer. `path` is what follows its own address. */
  async handles(req, res, path) {
    if (req.method === 'GET' && path === '/events') {
      this.follows(res)
      return true
    }
    if (req.method !== 'POST' || (path !== '/touched' && path !== '/mend')) return false
    const says = (status, body) =>
      res
        .writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        .end(body && JSON.stringify(body))
    let text = ''
    for await (const some of req) {
      text += some
      if (text.length > MOST) return (says(413), true)
    }
    let is
    try {
      is = JSON.parse(text)
    } catch {
      return (says(400), true)
    }
    if (path === '/mend') {
      if (!this.mends) return (says(409, { why: 'Nobody checks or repairs anything here.' }), true)
      this.mends(is)
      return (says(204), true)
    }
    const { status, body } = this.touched(is, String(req.headers['idempotency-key'] ?? ''))
    says(status, body)
    return true
  }
}
