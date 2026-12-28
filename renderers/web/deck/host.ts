import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { digest, validate, validateStudies } from './outline.ts'
import type { Facts, Snapshot, Page } from './outline.ts'
import { projection } from './continuation.ts'
import { investigate, corrected, checkFile } from './research.ts'
import type { Ports, Research } from './research.ts'
import { render } from './native.ts'

export const designer = 'sophia-slides-designer-v1'
export const reviewer = 'sophia-slides-review-v1'
export type Grant = {
  scope: string
  actor: string
  audience: string
  attempt: string
  role: string
  epoch: number
  allowed: boolean
  remaining: number
  candidate?: string
}
type RecordBody = {
  attemptId: string
  nativeSessionId: string
  callId: string
  expectedEntries: number
  entries: { kind: string; body: string }[]
}

// Only the service can bind this envelope. No model-supplied path, audience or grant.
function admitted(binding: Grant, record: RecordBody, facts: Facts) {
  assert(binding.role === designer && binding.allowed && binding.remaining > 0, 'no admission')
  assert.equal(record.attemptId, binding.attempt)
  assert.equal(record.nativeSessionId, 'sophia-' + binding.attempt)
  assert(record.expectedEntries === 0 && record.entries.length === 1 && record.callId)
  const item = record.entries[0]
  const prefix = 'pptx-native-v1\n'
  assert(item?.kind === 'contract' && item.body.startsWith(prefix) && Buffer.byteLength(item.body) <= 15016)
  const slides: unknown = JSON.parse(item.body.slice(prefix.length))
  assert(isPageList(slides))
  return { slides, facts, offsets: {} }
}
export function proposal(binding: Grant, record: RecordBody, facts: Facts) {
  return validate(admitted(binding, record, facts))
}
export function studyProposal(binding: Grant, record: RecordBody, facts: Facts) {
  return validateStudies(admitted(binding, record, facts))
}
function gLimit(g: Grant) {
  assert(Number.isSafeInteger(g.remaining))
  return g.remaining
}
function owner(g: Grant) {
  assert(g.actor && g.attempt && g.scope && g.audience && Number.isSafeInteger(g.epoch))
  return digest([g.actor, g.scope, g.audience, g.role, g.attempt, g.epoch])
}
type Job = { operation: string; parent: string; input: Snapshot }
export class SlideHost {
  private db: DatabaseSync
  private current: () => Grant
  private ports: Ports | undefined
  constructor(file: string, grant: () => Grant, ports?: Ports) {
    this.ports = ports
    this.current = grant
    this.db = new DatabaseSync(file)
    this.db.exec(`PRAGMA busy_timeout=1000;
    CREATE TABLE IF NOT EXISTS jobs(
      op TEXT PRIMARY KEY, actor TEXT, scope TEXT, parent TEXT, revision TEXT,
      intent TEXT, state TEXT, file BLOB, sha TEXT, seq INTEGER UNIQUE);
    CREATE UNIQUE INDEX IF NOT EXISTS writer ON jobs(scope) WHERE state IN ('saved','dispatched','held');
    CREATE UNIQUE INDEX IF NOT EXISTS child ON jobs(scope,parent) WHERE state='ready';
    CREATE TABLE IF NOT EXISTS fences(actor TEXT PRIMARY KEY);`)
  }
  close() {
    this.db.close()
  }
  private atomic<T>(fn: () => T) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  private admit() {
    const g = this.current()
    assert(g.role === designer && g.allowed && g.remaining > 0, 'no grant')
    const actor = owner(g)
    assert(!this.db.prepare('SELECT 1 FROM fences WHERE actor=?').get(actor), 'stopped')
    return { actor, scope: digest([g.scope, g.audience]) }
  }
  private check(job: Job, state: string) {
    validate(job.input)
    assert(!this.status(job.operation).research, 'research job')
    const { actor, scope } = this.admit()
    const row = this.db
      .prepare('SELECT * FROM jobs WHERE op=? AND actor=? AND scope=?')
      .get(job.operation, actor, scope)
    assert(
      row && row.state === state && row.parent === job.parent && row.revision === digest(job.input),
      'stale or uncertain',
    )
    return row
  }
  save(job: Job) {
    validate(job.input)
    assert(job.operation && job.operation.length <= 120)
    return this.atomic(() => this.insert(job.operation, job.parent, job.input, 'saved'))
  }
  private insert(
    operation: string,
    parent: string,
    input: Snapshot | Research | { kind: 'conversation'; request: string },
    state: 'saved' | 'parked',
  ) {
    const { actor, scope } = this.admit()
    const count = this.db.prepare('SELECT count(*) AS total FROM jobs WHERE actor=?').get(actor)
    assert(count && Number(count.total) < gLimit(this.current()), 'attempt limit')
    const head = this.db
      .prepare("SELECT revision FROM jobs WHERE scope=? AND state='ready' ORDER BY seq DESC LIMIT 1")
      .get(scope)
    assert.equal(parent, head?.revision ?? '', 'stale parent')
    const revision = digest(input)
    assert.notEqual(revision, parent)
    assert(
      !this.db.prepare('SELECT 1 FROM jobs WHERE scope=? AND revision=? AND state=?').get(scope, revision, 'ready'),
      'already retained',
    )
    this.db
      .prepare('INSERT INTO jobs SELECT ?,?,?,?,?,?,?,NULL,NULL,coalesce(max(seq),0)+1 FROM jobs')
      .run(operation, actor, scope, parent, revision, JSON.stringify(input), state)
    return revision
  }
  // Admission and readback use the same writer and fence as other private slide jobs.
  reserveConversation(operation: string, parent: string, request: string) {
    assert(/^[a-f0-9]{64}$/.test(operation) && /^[a-f0-9]{64}$/.test(request))
    return this.atomic(() => this.insert(operation, parent, { kind: 'conversation', request }, 'saved'))
  }
  private admittedRequest(operation: string, state: string, request: string) {
    const { actor, scope } = this.admit()
    const row = this.db
      .prepare('SELECT revision,intent,parent FROM jobs WHERE op=? AND actor=? AND scope=? AND state=?')
      .get(operation, actor, scope, state)
    const intent = { kind: 'conversation', request }
    assert(row && row.intent === JSON.stringify(intent) && row.revision === digest(intent), 'stale conversation')
    const last = this.db
      .prepare("SELECT revision FROM jobs WHERE scope=? AND state='ready' ORDER BY seq DESC LIMIT 1")
      .get(scope)
    assert.equal(row.parent, last?.revision ?? '', 'stale parent')
  }
  dispatchConversation(operation: string, request: string) {
    this.atomic(() => {
      this.admittedRequest(operation, 'saved', request)
      this.db.prepare("UPDATE jobs SET state='dispatched' WHERE op=?").run(operation)
    })
  }
  async returnConversation(operation: string, request: string, input: Snapshot, stillCurrent: () => Promise<boolean>) {
    const copy = validate(structuredClone(input))
    assert.equal(copy.facts.exhibits, 'optional')
    this.admittedRequest(operation, 'dispatched', request)
    const file = await render(copy)
    assert(await stillCurrent(), 'request changed')
    return this.atomic(() => {
      this.admittedRequest(operation, 'dispatched', request)
      const revision = digest(copy)
      const { scope } = this.admit()
      assert(
        !this.db.prepare("SELECT 1 FROM jobs WHERE scope=? AND state='ready' AND revision=?").get(scope, revision),
        'duplicate revision',
      )
      this.db.prepare('UPDATE jobs SET revision=?,intent=? WHERE op=?').run(revision, JSON.stringify(copy), operation)
      return this.retain(operation, file)
    })
  }
  // Read-only observation for the parent coordinator. Deduplicate by scoped operation.
  // Older files remain readable by exact hash, but cannot come back as the current result.
  handback(operation: string, parent: string) {
    return this.atomic(() => {
      this.admit()
      const row = this.status(operation)
      assert(!row.research && row.latest && row.state === 'ready' && row.parent === parent, 'stale result')
      const { revision, sha } = row
      assert(typeof revision === 'string' && typeof sha === 'string')
      this.read(operation, sha)
      return { operation, parent, revision, sha }
    })
  }
  conversationJobs() {
    const { actor, scope } = this.admit()
    const rows = this.db
      .prepare('SELECT op,parent,revision,state,sha,intent FROM jobs WHERE actor=? AND scope=? ORDER BY seq')
      .all(actor, scope)
    return rows.map((row) => {
      const input: unknown = JSON.parse(String(row.intent))
      assert.equal(digest(input), row.revision)
      return {
        operation: String(row.op),
        state: String(row.state),
        revision: String(row.revision),
        parent: String(row.parent),
        sha: row.sha ? String(row.sha) : '',
        input,
      }
    })
  }
  // Optional local evidence port. One logical job and one existing scope writer.
  openResearch(operation: string, parent: string, pages: Page[]) {
    assert(this.ports && operation && operation !== 'slides' && operation.length <= 120)
    const goal = structuredClone(this.ports.currentGoal())
    const claim = investigate(goal, pages)
    const intent: Research = { goal, pages, claim }
    this.atomic(() => {
      const { scope } = this.admit()
      assert(
        !this.db
          .prepare("SELECT 1 FROM jobs WHERE scope=? AND json_extract(intent,'$.claim.goal')=?")
          .get(scope, claim.goal),
        'already investigated',
      )
      this.insert(operation, parent, intent, claim.next === 'park' ? 'parked' : 'saved')
    })
    return claim
  }
  reserveResearch(operation: string) {
    return this.atomic(() => {
      const r = this.active(operation, 'saved')
      assert(this.ports)
      const decision = projection(this, operation, this.ports.policy)
      assert(decision.work === 'reserve' && decision.focus === operation, 'policy denied')
      const ticket = digest([operation, owner(this.current()), r.claim])
      this.db
        .prepare("UPDATE jobs SET state='dispatched',intent=? WHERE op=?")
        .run(JSON.stringify({ ...r, ticket }), operation)
      return { ticket, claim: r.claim, decision }
    })
  }
  private active(op: string, state: string) {
    this.admit()
    const { research, current, state: actual } = this.status(op)
    assert(research && current && actual === state, 'stale or fenced research')
    return research
  }
  private park(op: string, r: Research, failure: string) {
    this.db.prepare("UPDATE jobs SET state='parked',intent=? WHERE op=?").run(JSON.stringify({ ...r, failure }), op)
  }
  async completeResearch(op: string, ticket: string, pages: Page[]) {
    const response = digest(pages)
    const input = this.atomic(() => {
      const r = this.active(op, 'dispatched')
      assert(ticket === r.ticket && !r.response, 'wrong or duplicate completion')
      r.response = response
      try {
        const next = corrected(r, structuredClone(pages))
        r.revisionPages = next.slides
        this.db.prepare('UPDATE jobs SET intent=? WHERE op=?').run(JSON.stringify(r), op)
        return next
      } catch {
        this.park(op, r, 'revision failed isolation or validation')
        return undefined
      }
    })
    if (!input) return undefined
    let bytes: Buffer
    let result: Research['result']
    try {
      bytes = await render(input)
      assert(this.ports)
      result = checkFile(input, digest(bytes), this.ports.inspect(Buffer.from(bytes)))
    } catch {
      this.atomic(() => this.park(op, this.active(op, 'dispatched'), 'render or independent check failed'))
      return undefined
    }
    return this.atomic(() => {
      const r = this.active(op, 'dispatched')
      assert(r.ticket === ticket && r.response === response)
      this.db
        .prepare('UPDATE jobs SET revision=?,intent=? WHERE op=?')
        .run(digest(input), JSON.stringify({ ...r, result }), op)
      this.retain(op, bytes)
      return this.packet(op)
    })
  }
  packet(op: string) {
    assert(this.ports)
    const { research: r, current, revision, sha, seq, state } = this.status(op)
    assert(r && current && r.result && state === 'ready' && sha === r.result.sha, 'no current proof')
    const head = this.db
      .prepare("SELECT op FROM jobs WHERE scope=? AND state='ready' ORDER BY seq DESC LIMIT 1")
      .get(this.admit().scope)
    assert(head?.op === op, 'superseded')
    assert(
      r.revisionPages && digest(r.revisionPages) === r.response && digest(corrected(r, r.revisionPages)) === revision,
    )
    this.read(op, r.result.sha)
    const decision = projection(this, op, this.ports.policy)
    assert(decision.work === 'human' && decision.focus === 'slides', 'no human checkpoint')
    return {
      schema: 'SC1/1',
      operation: op,
      seq,
      claim: r.claim,
      response: r.response,
      revision,
      result: r.result,
      decision,
      owner: 'Davide',
      accepted: false,
    }
  }
  dispatch(job: Job) {
    this.atomic(() => {
      this.check(job, 'saved')
      this.db.prepare("UPDATE jobs SET state='dispatched' WHERE op=?").run(job.operation)
    })
  }
  async produce(input: Job) {
    const job = structuredClone(input)
    this.dispatch(job)
    const file = await render(job.input)
    return this.atomic(() => {
      this.check(job, 'dispatched')
      const sha = this.retain(job.operation, file)
      return { operation: job.operation, parent: job.parent, revision: digest(job.input), sha }
    })
  }
  private retain(op: string, file: Buffer) {
    const sha = digest(file)
    this.db.prepare("UPDATE jobs SET state='ready',file=?,sha=? WHERE op=?").run(file, sha, op)
    return sha
  }
  control(operation: string, action: 'hold' | 'stop' | 'resume' | 'abandon') {
    this.atomic(() => {
      const g = this.current(),
        actor = owner(g)
      const row = this.db.prepare('SELECT state,intent FROM jobs WHERE op=? AND actor=?').get(operation, actor)
      assert(row && ['saved', 'held', 'dispatched'].includes(String(row.state)), 'terminal')
      const research = researchIntent(row.intent)
      if (action === 'resume') {
        this.admit()
        assert.equal(row.state, 'held')
        // A dispatched local replay has spent its only attempt. Never reissue it.
        if (research?.ticket) return this.park(operation, research, 'interrupted after reservation')
      }
      if (action === 'hold' && !research) assert.equal(row.state, 'saved', 'dispatched outcome uncertain')
      if (action === 'stop') this.db.prepare('INSERT OR IGNORE INTO fences VALUES (?)').run(actor)
      const state = { hold: 'held', stop: 'stopped', resume: 'saved', abandon: 'abandoned' }[action]
      this.db.prepare('UPDATE jobs SET state=? WHERE op=?').run(state, operation)
    })
  }
  status(op: string) {
    assert(this.current().allowed)
    const row = this.db
      .prepare(
        "SELECT state,revision,sha,parent,seq,intent, NOT EXISTS (SELECT 1 FROM jobs newer WHERE newer.scope=jobs.scope AND newer.state='ready' AND newer.seq>jobs.seq) AS latest FROM jobs WHERE op=? AND actor=?",
      )
      .get(op, owner(this.current()))
    assert(row)
    const research = researchIntent(row.intent)
    if (row.state === 'ready' && !research)
      assert.equal(digest(JSON.parse(String(row.intent))), row.revision, 'changed revision')
    const current = !research || (!!this.ports && digest(this.ports.currentGoal()) === research.claim.goal)
    return {
      research,
      current,
      ...row,
      latest: row.latest === 1,
      parent: row.parent,
      sha: row.sha,
      revision: row.revision,
      seq: row.seq,
      state: row.state,
      funded: this.current().remaining > 0,
      wake:
        row.state === 'dispatched'
          ? 'reconcile'
          : row.state === 'held'
            ? 'resume'
            : row.state === 'saved'
              ? research
                ? 'reserve-revision'
                : 'dispatch'
              : null,
    }
  }
  read(op: string, sha: string) {
    const g = this.current()
    assert(g.allowed && (g.role === designer || (g.role === reviewer && g.candidate === sha)))
    const row = this.db
      .prepare("SELECT file FROM jobs WHERE op=? AND scope=? AND sha=? AND state='ready' AND (actor=? OR ?=1)")
      .get(op, digest([g.scope, g.audience]), sha, owner(g), Number(g.role === reviewer))
    assert(row?.file instanceof Uint8Array)
    const bytes = Buffer.from(row.file)
    assert.equal(digest(bytes), sha)
    return bytes
  }
}
function isPageList(value: unknown): value is Page[] {
  return (
    Array.isArray(value) && value.every((p: unknown) => typeof p === 'object' && p !== null && 'kind' in p && 'id' in p)
  )
}

function researchIntent(value: unknown): Research | undefined {
  const valueFromStore: unknown = JSON.parse(String(value))
  if (!isResearch(valueFromStore)) return undefined
  assert.deepEqual(valueFromStore.claim, investigate(valueFromStore.goal, valueFromStore.pages), 'claim changed')
  return valueFromStore
}
function isResearch(value: unknown): value is Research {
  return typeof value === 'object' && value !== null && 'claim' in value && 'goal' in value && 'pages' in value
}
