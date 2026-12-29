// What is said by Sophia's name of a talk in writing (docs/plans/personal-face-to-face.md, «What can happen»), and how near she is seen
// (next/self/stage.ts): one short sentence, what can be done now, and the rest for whoever asks why. One thing at a time, and never that all is
// well while it isn't. Only what is known here: what the page asked for, and how that went. Pure.
import type { Row } from '../conversation-view.ts'

/** What she is seen to do. What is wrong is seen where it is: with the person, and she is as well as ever; between the two, and she is far; or hers. */
export type Does = 'rest' | 'listen' | 'think' | 'stuck' | 'offline' | 'yours'
/** How near she is: here; on her way; here, and her light comes and goes; or out of reach, and far. */
export type Near = 'here' | 'comes' | 'weak' | 'far'
/** What can be done now, by name: the page gives each its words and what it does (next/self/use-told.ts). */
export type Way = 'send' | 'stop' | 'open' | 'ask' | 'tell' | 'untell' | 'signIn' | 'check' | 'promise' | 'unpromise'
export interface Told {
  is: Does
  near: Near
  /** What the sentence begins with: her, but where it is of something else. */
  name: string
  words: string
  /** A few words more, only where without them one would doubt what to do. */
  short: string
  /** Why, for whoever asks, and for whoever hears the page; empty where there is no more to it than is said. */
  why: string
  ways: readonly Way[]
}

/** Why the last message isn't with her: refused, broken off with no answer, or by a session that is over. */
export type Unsent = 'refused' | 'unconfirmed' | 'ended'
/** Whether one is told of her answer beyond the page: it can be asked for, it was, or this browser doesn't let it. */
export type Tells = 'can' | 'does' | 'blocked'

export interface Happens {
  now: readonly Row[]
  online: boolean
  /** The microphone is on, and what it hears is written in the field. */
  listening: boolean
  read: { state: 'loading' | 'failed' | 'ready'; since: number }
  /** She can answer here, as far as is known. */
  can: boolean
  /** A message is on its way, since then. */
  sending: number | null
  /** The last one didn't go; `same`: its words are in the field as they were sent. */
  unsent: { why: Unsent; same: boolean } | null
  /** Something is written in the field; and it goes by itself once there is a connection, as was asked. */
  written: boolean
  promised: boolean
  /** Her answer is waited for, and the server doesn't say how it goes. */
  unreached: boolean
  tells: Tells
  /** She answered while one was away. */
  away: boolean
  at: number
}

/** Longer than these it is said to be long, with what can be done: a message, the talk itself, her answer. */
const LONG = { sending: 10_000, opening: 8000, answer: 20_000 } as const

const say = (is: Does, words: string, more: Partial<Omit<Told, 'is' | 'words'>> = {}): Told => ({
  is,
  words,
  near: 'here',
  name: 'Sophia',
  short: '',
  why: '',
  ways: [],
  ...more,
})

const askedAt = (now: readonly Row[]): number | null => {
  const asked = now.findLast((row) => row.kind === 'turn' && row.author === 'person')
  return asked?.kind === 'turn' && asked.turn ? Date.parse(asked.turn.createdAt) : null
}
/** Her answer is on its way: it was asked for, and isn't here. */
const waits = (now: readonly Row[]) => now.some((row) => row.kind === 'typing')

function offline({ now, written, promised }: Happens): Told {
  const cut = { near: 'far', name: 'You’re offline.' } as const
  if (waits(now))
    return say('offline', 'but Sophia has your message', {
      near: 'far',
      name: 'You’re offline,',
      short: 'Her answer comes when you’re back.',
    })
  if (!written) return say('offline', '', { ...cut, name: 'You’re offline' })
  return promised
    ? say('offline', 'Your message goes when you’re back', {
        ...cut,
        short: 'Keep this page open.',
        ways: ['unpromise'],
      })
    : say('offline', '', { ...cut, name: 'You’re offline', ways: ['promise'] })
}

function opens({ read, at }: Happens): Told | null {
  if (read.state === 'failed')
    return say('stuck', '', {
      near: 'weak',
      name: 'Couldn’t open your conversation',
      short: 'Nothing is lost.',
      why: 'The server didn’t answer. Everything you’ve said is safe. We try again every few seconds.',
      ways: ['open'],
    })
  if (read.state !== 'loading') return null
  const long = at - read.since >= LONG.opening
  return say('think', '', {
    near: 'comes',
    name: long ? 'Still opening your conversation' : 'Opening your conversation',
    why: long ? 'The connection is slow, or our side is. Everything you’ve said is safe.' : '',
    ways: long ? ['open'] : [],
  })
}

const UNSENT: Readonly<Record<Unsent, Told>> = {
  refused: say('stuck', 'didn’t get your message', {
    why: 'Something went wrong on our side. Your words are in the box below, just as you wrote them.',
    ways: ['send'],
  }),
  unconfirmed: say('stuck', 'may not have got your message', {
    short: 'She’ll only get it once.',
    why: 'The connection broke before we knew. Your words are in the box below. If she did get them, sending them again changes nothing.',
    ways: ['send'],
  }),
  ended: say('yours', 'you’ve been signed out', {
    name: 'Not sent:',
    short: 'Your words can come with you.',
    why: 'Your session ended. The button copies your message, and once you’re in you can paste it here.',
    ways: ['signIn'],
  }),
}
/** Its key is of those very words: changed, it is another message. */
const CHANGED = {
  short: 'She may get both.',
  why: 'The connection broke before we knew. You’ve changed your message since, so if she got the first one, this is another.',
}

function sends({ sending, unsent, at }: Happens): Told | null {
  if (sending !== null)
    return at - sending < LONG.sending
      ? say('think', 'to Sophia', { name: 'Sending' })
      : say('think', 'hasn’t got your message yet', {
          why: 'The connection is slow, or our side is. If you stop, your words come back to the box below.',
          ways: ['stop'],
        })
  if (!unsent) return null
  const is = UNSENT[unsent.why]
  if (unsent.same || unsent.why === 'ended') return is
  // Changed, it is the field's own Send that sends it, as any other.
  return { ...is, ways: [], ...(unsent.why === 'unconfirmed' && CHANGED) }
}

const TELLS: Readonly<Record<Tells, readonly Way[]>> = { can: ['tell'], does: ['untell'], blocked: [] }
function answers({ now, unreached, tells, at }: Happens): Told | null {
  if (!waits(now)) return null
  if (unreached)
    return say('offline', 'but Sophia has your message', {
      near: 'weak',
      name: 'Connection lost,',
      short: 'We keep trying.',
      why: 'It was lost after she got your message. Her answer will show here when it’s back.',
      ways: ['ask'],
    })
  const since = askedAt(now)
  const long = since !== null && at - since >= LONG.answer
  if (!long) return say('think', 'is thinking')
  return say('think', 'is still thinking', { short: 'Her answer will stay here.', ways: TELLS[tells] })
}

/** By her name; null where what is said right under it says it already, with what can be done. */
export function told(is: Happens): Told | null {
  if (is.listening) return say('listen', '', { name: 'Writing down what you say' })
  if (!is.online) return offline(is)
  const goesOn = opens(is) ?? sends(is) ?? answers(is)
  if (goesOn) return goesOn
  if (is.now.some((row) => row.kind === 'failed' || row.kind === 'stale')) return null
  if (!is.can)
    return say('stuck', 'can’t answer right now', {
      why: 'What you write now wouldn’t be kept, so it can’t be sent. What you’ve said and your notes are here.',
      ways: ['check'],
    })
  return say('rest', is.away ? 'answered while you were away' : 'is here')
}
