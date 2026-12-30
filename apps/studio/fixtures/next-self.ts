// A talk with Sophia in one's own space that goes on (`fx=map,self`, next-personal.ts): what is written is taken, and she answers it a
// moment after, with what the demo's Sophia says (personal-replies.ts). `self=slow` has her take a while, and `self=late` a long one; `self=fails`, the first of them
// gets no answer, and asked again it does; `self=long`, a long answer; `self=notes`, she suggests a note with it; `self=new`, nothing
// was ever said. `self=tonight`, `self=many` and `self=first` are an evening of Mara's with a voice and things made (self-story.ts), and what is written
// is followed there where it can be. Nothing leaves the page. Simulated.
import type { PersonalNote, PersonalReceipt, PersonalSpace, PersonalSuggestion, PersonalTurn } from '@sophia/contracts'
import { companionReply } from './personal-replies.ts'

/** The simulated evening, where the page has one: what is written is followed there, or not. */
type Takes = (text: string) => (() => void) | null
const nobody: Takes = () => null

const uuid = () => crypto.randomUUID()
const json = (value: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } }))
const LONG =
  'Then let’s go through it slowly.\n\nYou have said three things. That it matters to you, that you have put it off twice, and that nobody else can do it for you. The first two pull against each other, and that is most of what makes it heavy.\n\nWhat would be the smallest part of it that is still worth doing tonight?'

/** An evening three days ago, and what she takes up tonight. */
const EVENING: readonly Pick<PersonalTurn, 'author' | 'text' | 'createdAt'>[] = [
  {
    author: 'person',
    text: 'I’m moving to the new flat in January. Can you keep the list?',
    createdAt: new Date(2026, 11, 22, 21, 8).toISOString(),
  },
  {
    author: 'sophia',
    text: 'Of course. Here is all you told me.',
    createdAt: new Date(2026, 11, 22, 21, 9).toISOString(),
  },
]
const TONIGHT = 'Last time you made a list for the flat, and three things are left. Or is it something else tonight?'
const DAY = 86_400_000

interface Said {
  turn: PersonalTurn
  /** When its answer comes, for what is asked of her. */
  due: number | null
}

const receipt = (operation: PersonalReceipt['operation'], more: Partial<PersonalReceipt>): PersonalReceipt => ({
  operation,
  revision: 2,
  turnId: null,
  seq: null,
  suggestionId: null,
  noteId: null,
  releaseId: null,
  projectId: null,
  erased: null,
  ...more,
})

/** Where nothing was ever said, and nothing kept. */
const NOTHING = ['self=new', 'self=first', 'self=live']
/** It is an evening they come back to: another, or the one she learns their taste in. */
const isTonight = (fx: ReadonlySet<string>) =>
  ['self=tonight', 'self=taste', 'self=many', 'self=day', 'self=do', 'self=goes', 'self=table'].some((one) =>
    fx.has(one),
  )

function saidBefore(fx: ReadonlySet<string>, base: PersonalSpace): readonly PersonalTurn[] {
  if (NOTHING.some((is) => fx.has(is))) return []
  if (!isTonight(fx)) return base.turns
  const lines = [...EVENING, { author: 'sophia', text: TONIGHT, createdAt: new Date().toISOString() } as const]
  // What she takes up is from the list: the ways to arrive on a new day (arrive.ts) are no answer to it.
  const from = uuid()
  return lines.map((line, i) => ({
    id: i === 0 ? from : uuid(),
    seq: i + 1,
    replyTo: line.author === 'sophia' ? from : null,
    suggestion: null,
    ...line,
    reply: line.author === 'person' ? 'answered' : null,
  }))
}
function keptBefore(fx: ReadonlySet<string>, base: PersonalSpace): readonly PersonalNote[] {
  if (NOTHING.some((is) => fx.has(is))) return []
  return isTonight(fx)
    ? base.notes.slice(0, 1).map((note) => ({ ...note, text: 'Moving to the new flat in January' }))
    : base.notes
}

/**
 * How the server is made to fail (`self=…`, or by the Simulation's buttons): it refuses what is sent; takes it, and its answer is lost on the way
 * back; loses it on the way there; never answers; says the session is over; or isn't there at all, for reads too.
 */
export const FAULTS = ['refuses', 'breaks', 'loses', 'hangs', 'ends', 'down'] as const
export type Fault = (typeof FAULTS)[number]
const REFUSED = { code: 'internal', message: 'It couldn’t be kept', retry: 'never' }
/** Until whoever asked no longer waits. */
const never = (signal: AbortSignal | null) =>
  new Promise<Response>((_, fails) => signal?.addEventListener('abort', () => fails(new TypeError('Aborted'))))
const lost = () => Promise.reject(new TypeError('Failed to fetch'))

interface Words {
  text?: string
  decision?: string
}
/** Under which key a write comes, and until when it is waited for. */
interface How {
  key: string
  signal: AbortSignal | null
}

/** What there is, as it is served, and what is done with it. */
export class SelfServer {
  /** What goes wrong now; null while all is well. */
  fault: Fault | null
  /** How long she takes to answer. */
  takes: number
  private readonly base: PersonalSpace
  private readonly fx: ReadonlySet<string>
  private readonly said: Said[]
  private notes: readonly PersonalNote[]
  private revision = 1
  /** The next of her answers can't be given. */
  fails: boolean
  /** Whether what is written is followed in the evening there is. */
  private follows: Takes = nobody

  constructor(fx: ReadonlySet<string>, base: PersonalSpace) {
    this.base = base
    this.fx = fx
    this.said = saidBefore(fx, base).map((turn) => ({ turn, due: null }))
    this.notes = keptBefore(fx, base)
    this.fails = fx.has('self=fails')
    this.takes = fx.has('self=late') ? 30_000 : fx.has('self=slow') ? 9000 : 2600
    this.fault = FAULTS.find((is) => fx.has(`self=${is}`)) ?? null
  }
  followedBy(is: Takes): void {
    this.follows = is
  }
  space(): PersonalSpace {
    this.goesOn()
    const turns = this.said.map(({ turn }) => turn)
    return { ...this.base, revision: this.revision, turns, notes: [...this.notes] }
  }
  /** The answer to any read, where the server isn't there; null while it is. */
  isDown(): Promise<Response> | null {
    return this.fault === 'down' ? json({ ...REFUSED, code: 'unavailable' }, 503) : null
  }
  /** What came after the last one that was read, while an answer is waited for. */
  page(after: number): Promise<Response> {
    const turns = this.space().turns.filter((t) => t.seq > after)
    return json({ revision: this.revision, turns, pending: this.said.some(({ due }) => due !== null) })
  }
  /** What is written to it, by its address; null for what it doesn't take. */
  wrote(path: string, { text = '', decision }: Words, how: How): Promise<Response> | null {
    if (path === 'turns') return this.sends(text, how)
    if (path === 'notes') return json(receipt('keep_note', { noteId: this.keeps(text, null).id }))
    const [, what, id = '', done] = /^(turns|notes|suggestions)\/([^/]+)\/(retry|forget|decision)$/u.exec(path) ?? []
    if (what === 'notes' && done === 'forget') return this.forgets(id)
    if (what === 'turns' && done === 'retry') return this.asksAgain(id)
    return what === 'suggestions' ? this.decides(id, decision === 'keep') : null
  }
  /** It is another day: all that was said is of the one before, and she begins this one. */
  nextDay(text: string): void {
    for (const one of this.said) {
      const at = new Date(Date.parse(one.turn.createdAt) - DAY).toISOString()
      one.turn = { ...one.turn, createdAt: at }
    }
    this.add('sophia', text, { replyTo: this.said[0]?.turn.id ?? null })
  }

  /** Said aloud, and written down by whoever heard it (talk-service.ts): its id. */
  spoken(author: PersonalTurn['author'], text: string): string {
    return this.add(author, text, author === 'person' ? { reply: 'answered' } : {}).id
  }
  private add(author: PersonalTurn['author'], text: string, more: Partial<PersonalTurn>, due: number | null = null) {
    const seq = (this.said.at(-1)?.turn.seq ?? 0) + 1
    const at = new Date().toISOString()
    const none = { replyTo: null, reply: null, suggestion: null }
    const turn: PersonalTurn = { id: uuid(), seq, author, text, createdAt: at, ...none, ...more }
    this.said.push({ turn, due })
    this.revision += 1
    return turn
  }
  /** What was due by now has come. */
  private goesOn(): void {
    const due = this.said.filter((one) => one.due !== null && one.due <= Date.now())
    for (const one of due) {
      one.due = null
      one.turn = { ...one.turn, reply: this.fails ? 'failed' : 'answered' }
      if (!this.fails) this.add('sophia', this.answers(one.turn), { replyTo: one.turn.id, suggestion: this.suggests() })
      this.fails = false
      this.revision += 1
    }
  }
  private answers({ seq, text }: PersonalTurn): string {
    if (this.fx.has('self=long')) return LONG
    const before = this.said.filter(({ turn }) => turn.seq < seq)
    return companionReply(
      text,
      before.map(({ turn }) => ({ author: turn.author, text: turn.text })),
    )
  }
  private suggests(): PersonalSuggestion | null {
    return this.fx.has('self=notes') ? { id: uuid(), text: 'Say it to them before Friday', state: 'open' } : null
  }
  private get answersAt(): number {
    return Date.now() + this.takes
  }
  /** Followed in the evening there is, she says and does it there; if not, she answers it from here. */
  private sends(text: string, { key, signal }: How): Promise<Response> {
    const { fault } = this
    if (fault === 'hangs') return never(signal)
    if (fault === 'loses') return lost()
    if (fault === 'ends') return json({ ...REFUSED, code: 'unauthenticated', retry: 'reauthorize' }, 401)
    if (fault === 'refuses' || fault === 'down') return json(REFUSED, 500)
    // Sent again under its key, it is the same one: it is in the talk already.
    const had = this.keys.get(key)
    const took = had ?? this.keeping(text)
    this.keys.set(key, took)
    return fault === 'breaks' ? lost() : json(took)
  }
  private readonly keys = new Map<string, PersonalReceipt>()
  private keeping(text: string): PersonalReceipt {
    const does = this.follows(text)
    if (does) setTimeout(does, 350)
    const turn = does
      ? this.add('person', text, { reply: 'answered' })
      : this.add('person', text, { reply: 'pending' }, this.answersAt)
    return receipt('send_turn', { turnId: turn.id, seq: turn.seq })
  }
  private asksAgain(id: string): Promise<Response> | null {
    const one = this.said.find(({ turn }) => turn.id === id)
    if (!one) return null
    one.turn = { ...one.turn, reply: 'pending' }
    one.due = this.answersAt
    return json(receipt('retry_turn', { turnId: id }))
  }
  private keeps(text: string, fromTurnId: string | null): PersonalNote {
    const note = { id: uuid(), text, keptBy: 'person', fromTurnId, createdAt: new Date().toISOString() } as const
    this.notes = [note, ...this.notes]
    this.revision += 1
    return note
  }
  private forgets(noteId: string): Promise<Response> {
    this.notes = this.notes.filter((note) => note.id !== noteId)
    this.revision += 1
    return json(receipt('forget_note', { noteId }))
  }
  private decides(suggestionId: string, keep: boolean): Promise<Response> {
    const one = this.said.find(({ turn }) => turn.suggestion?.id === suggestionId)
    if (!one?.turn.suggestion) return json({ code: 'not_found', message: 'No such note', retry: 'never' }, 404)
    const { suggestion } = one.turn
    // One that isn't wanted is no longer there.
    one.turn = { ...one.turn, suggestion: keep ? { ...suggestion, state: 'kept' } : null }
    this.revision += 1
    const noteId = keep ? this.keeps(suggestion.text, one.turn.id).id : null
    return json(receipt('decide_suggestion', { suggestionId, noteId }))
  }
}
