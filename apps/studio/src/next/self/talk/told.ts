// What is said by her name in a talk by voice, and what can be done then (docs/plans/talking-alone.md): one thing at a time, whose it is, and the way on.
import type { HerIs, Mode } from '../store.ts'
import type { Cannot, Over } from './port.ts'

/** What can be done, by name: the talk gives each what it does (talk.ts). */
export type Way = 'again' | 'write'
export interface Told {
  is: Mode
  says: string
  more: Partial<Pick<HerIs, 'name' | 'short' | 'why' | 'near' | 'allows'>>
  ways: readonly Way[]
}
export const LABEL: Readonly<Record<Way, string>> = { again: 'Try again', write: 'Write instead' }

const USED: Told = {
  is: 'stopped',
  says: '',
  more: {
    name: 'You’ve used up your time to talk',
    short: 'You can go on in writing.',
    why: 'There is a limit to how long each person can talk with Sophia. Writing to her isn’t part of it.',
  },
  ways: ['write'],
}
const NO_ANSWER: Told = {
  is: 'stuck',
  says: 'can’t talk just now',
  more: { why: 'Her voice doesn’t answer. It isn’t anything you did, and what you write still gets to her.' },
  ways: ['again', 'write'],
}
/** Why there is no talk. */
export const CANNOT: Readonly<Record<Cannot, Told>> = {
  // The person's own to allow: it is said as theirs, and she waits.
  blocked: {
    is: 'yours',
    says: '',
    more: {
      name: 'Your browser is blocking the microphone',
      short: 'Allow it in the address bar.',
      why: 'Browsers ask you before a page may listen. Until you allow it Sophia can’t hear you, and you can write to her.',
      allows: true,
    },
    ways: ['again', 'write'],
  },
  noMic: {
    is: 'stuck',
    says: 'can’t hear you',
    more: {
      short: 'You can write to her meanwhile.',
      why: 'No microphone can be used here. Connect one, or close what else is using it.',
    },
    ways: ['again', 'write'],
  },
  elsewhere: {
    is: 'stopped',
    says: 'is talking with you in another window',
    more: { short: 'Hang up there to talk here.', why: 'Sophia talks with each person in one place at a time.' },
    ways: ['again', 'write'],
  },
  limit: USED,
  unavailable: NO_ANSWER,
}
const CUT_OFF: Told = {
  is: 'stuck',
  says: 'was cut off',
  more: { short: 'All that was said is here.', why: 'The connection to her voice was lost.' },
  ways: ['again', 'write'],
}
/** Why it is over, where the person didn't end it; null where there is nothing to say: all of it went. */
export const OVER: Readonly<Record<Over, Told | null>> = {
  limit: USED,
  lost: CUT_OFF,
  unavailable: {
    ...CUT_OFF,
    more: { ...CUT_OFF.more, why: 'Her voice stopped answering. It isn’t anything you did.' },
  },
  silence: {
    is: 'stopped',
    says: 'stopped listening',
    more: { short: 'Nobody had said anything for a while.' },
    ways: ['again', 'write'],
  },
  erased: null,
}
/** It is said while there is time to end what one was saying, and not before. */
const SOON = 2
export const leftSays = (minutes: number | null): string =>
  minutes === null || minutes > SOON ? '' : minutes > 1 ? 'You have two minutes left.' : 'You have a minute left.'
