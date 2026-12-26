// What is said by Sophia's name of a talk in writing (docs/plans/personal-face-to-face.md, «What can happen»): what goes on and since when, and
// where it isn't as it was asked, why, what of it is safe and what can be done now. One thing at a time, and never that all is well
// while it isn't. Only what is known here: what the page asked for, and how that went. Pure.
import type { Row } from '../conversation-view.ts'

export type Does = 'rest' | 'listen' | 'think' | 'stuck' | 'offline'
/** What can be done now, by name: the page gives each its words and what it does (next/self/use-told.ts). */
export type Way = 'send' | 'stop' | 'open' | 'ask' | 'tell' | 'untell' | 'signIn' | 'check'
export interface Told {
  is: Does
  words: string
  /** Since when, for what takes a while; by the day's clock. */
  since: number | null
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
  /** Her answer is waited for, and the server doesn't say how it goes. */
  unreached: boolean
  tells: Tells
  /** She answered while one was away: when (answered.ts). */
  away: string | null
  at: number
}

/** Longer than these it is said to be long, with what can be done: a message, the talk itself, her answer. */
const LONG = { sending: 10_000, opening: 8000, answer: 20_000 } as const

const say = (is: Does, words: string, more: Partial<Omit<Told, 'is' | 'words'>> = {}): Told => ({
  is,
  words,
  since: null,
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

function offline({ now }: Happens): Told {
  return waits(now)
    ? say('offline', 'got your message', {
        why: 'You’re offline now. Her answer will be here when you’re back online.',
      })
    : say('offline', 'can’t be reached while you’re offline')
}

function opens({ read, at }: Happens): Told | null {
  if (read.state === 'failed')
    return say('stuck', 'couldn’t open your conversation', {
      why: 'The server didn’t answer. Everything you’ve said is safe. We try again every few seconds.',
      ways: ['open'],
    })
  if (read.state !== 'loading') return null
  const long = at - read.since >= LONG.opening
  return say('think', 'is opening your conversation', {
    since: read.since,
    why: long ? 'It’s taking longer than usual.' : '',
    ways: long ? ['open'] : [],
  })
}

const UNSENT: Readonly<Record<Unsent, { words: string; why: string; ways: readonly Way[] }>> = {
  refused: {
    words: 'didn’t get your message',
    why: 'Something went wrong on our side. Your words are in the box below, just as you wrote them.',
    ways: ['send'],
  },
  unconfirmed: {
    words: 'may not have got your message',
    why: 'The connection broke. You can send it again: she’ll only get it once.',
    ways: ['send'],
  },
  ended: {
    words: 'didn’t get your message',
    why: 'You’ve been signed out. This button copies your words. After you sign in, paste them here.',
    ways: ['signIn'],
  },
}
/** Its key is of those very words: changed, it is another message. */
const CHANGED = 'The connection broke. You’ve changed your message since, so she may get both.'

function sends({ sending, unsent, at }: Happens): Told | null {
  if (sending !== null) {
    const long = at - sending >= LONG.sending
    return say('think', long ? 'hasn’t got your message yet' : 'is getting your message', {
      since: sending,
      why: long ? 'It’s taking longer than usual. You won’t lose your words.' : '',
      ways: long ? ['stop'] : [],
    })
  }
  if (!unsent) return null
  const { words, why, ways } = UNSENT[unsent.why]
  return say('stuck', words, { why: unsent.why === 'unconfirmed' && !unsent.same ? CHANGED : why, ways })
}

const TELLS: Readonly<Record<Tells, { why: string; ways: readonly Way[] }>> = {
  can: { why: 'You can do something else meanwhile. Her answer will stay here for you.', ways: ['tell'] },
  does: { why: 'You can do something else meanwhile. You’ll get a notification when she answers.', ways: ['untell'] },
  blocked: { why: 'You can do something else meanwhile. Her answer will stay here for you.', ways: [] },
}
function answers({ now, unreached, tells, at }: Happens): Told | null {
  if (!waits(now)) return null
  const since = askedAt(now)
  if (unreached)
    return say('offline', 'got your message', {
      why: 'The connection was lost after that. Her answer will show here when the connection is back.',
      ways: ['ask'],
    })
  const long = since !== null && at - since >= LONG.answer
  return say('think', 'is thinking', { since, ...(long && TELLS[tells]) })
}

/** By her name; null where what is said right under it says it already, with what can be done. */
export function told(is: Happens): Told | null {
  if (is.listening) return say('listen', 'is here, and what you say is written below')
  if (!is.online) return offline(is)
  const goesOn = opens(is) ?? sends(is) ?? answers(is)
  if (goesOn) return goesOn
  if (is.now.some((row) => row.kind === 'failed' || row.kind === 'stale')) return null
  if (!is.can)
    return say('stuck', 'can’t answer here right now', {
      why: 'What you write now wouldn’t be kept, so it can’t be sent. What you’ve said and your notes are here.',
      ways: ['check'],
    })
  return say('rest', is.away === null ? 'is here' : `answered ${is.away}, while you were away`)
}
