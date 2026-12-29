// What the room's controls are called (docs/plans/room-says.md): today's words, and the pilot's. Nobody who was asked knew what «the
// floor» is: it is whom Sophia hears, and the pilot says that. Nor whether she was listening, so she says it herself, by her
// name, as everyone at the table has theirs. Pure.
import { WAY } from '../../app/way.ts'
import { shortName, type Device, type FloorView, type RoomParticipant } from './room-view.ts'
import type { Shows, SophiaView } from './sophia-view.ts'

export interface DockWords {
  /** The controls that are read more than seen have their state, or their name, beside them. */
  said: boolean
  mic: (on: boolean) => string
  camera: (on: boolean) => string
  leave: string
  /** The same in the palette, where nothing beside it says of what. */
  leaves: string
  /** To go in: whom one will be heard by; null where that isn’t known. */
  join: (who: readonly string[] | null) => string
  /** The same where their names don’t fit; null where it is as short already. */
  joinShort: (who: readonly string[] | null) => string | null
  /** Of the floor: to have it, and to give it to someone. */
  take: string
  pass: (name: string) => string
  passTo: { opens: string; label: string; short?: string }
  /** To have her in: whom she will hear. */
  ask: (floor: FloorView) => string
  askTip: (floor: FloorView) => string
  quiet: string
  end: string
  endTip: string
  chat: string
  people: string
  brief: string
  /** What the browser is asking for now, and what comes of it; null where nothing is said of that. */
  asks: Readonly<Record<Device, string | null>>
}

export const TODAY: DockWords = {
  said: false,
  mic: () => 'Microphone',
  camera: () => 'Camera',
  leave: 'Leave the room',
  leaves: 'Leave the room',
  join: () => 'Join the room',
  joinShort: () => null,
  take: 'Take the floor',
  pass: (name) => `Pass to ${name}`,
  passTo: { opens: 'Pass to…', label: 'Pass the floor to' },
  ask: () => 'Speak with Sophia',
  askTip: () => 'Sophia joins the conversation and hears whoever holds the floor',
  quiet: 'Stop speaking',
  end: 'End',
  endTip: 'Sophia leaves the conversation; her work carries on',
  chat: 'Chat',
  people: 'People',
  brief: 'Brief',
  asks: { microphone: null, camera: null, screen: null },
}

/** «Join the call with Lucía and 2 more». By their names alone nobody could tell what one joins; and one stands in the room already. */
function joinsCall(who: readonly string[] | null): string {
  const [a, ...others] = (who ?? []).map(shortName)
  if (a === undefined) return 'Join the call'
  const [b] = others
  if (b === undefined) return `Join the call with ${a}`
  return `Join the call with ${a} and ${others.length === 1 ? b : `${String(others.length)} more`}`
}

/** Whom she hears once she is in: whoever has the floor, and with nobody whoever asked her (migration 0013). */
const heard = ({ holder, mine }: FloorView): string => (holder && !mine ? shortName(holder.name) : 'you')

export const PILOT: DockWords = {
  ...TODAY,
  said: true,
  mic: (on) => (on ? 'Mic on' : 'Mic off'),
  camera: (on) => (on ? 'Camera on' : 'Camera off'),
  leave: 'Leave',
  leaves: 'Leave the call',
  join: joinsCall,
  joinShort: (who) => (who !== null && who.length > 1 ? `Join the call with ${String(who.length)} people` : null),
  take: 'Let Sophia hear you',
  pass: (name) => `Let Sophia hear ${name}`,
  passTo: { opens: 'Let her hear someone else…', label: 'Whom Sophia hears', short: 'Who she hears' },
  ask: (floor) => `Let Sophia hear ${heard(floor)}`,
  askTip: (floor) => `Of everyone here she’ll hear only ${heard(floor)}. Everyone hears her answers`,
  quiet: 'Interrupt Sophia',
  end: 'Stop Sophia for everyone',
  endTip: 'She stops hearing anyone here. The tasks she already has go on',
  asks: {
    microphone: null,
    camera: 'Your browser is asking for your camera. Allow it, and the others see you',
    screen: 'Choose what to share. The others see only that',
  },
}

export const DOCK: DockWords = WAY ? PILOT : TODAY

/** What someone here shows now, for what is said of her looking at it; today's app says it of the leave to look alone. */
export const showsOf = (people: readonly RoomParticipant[]): Shows | undefined =>
  DOCK.said
    ? ({ participantIdentity, source }) => {
        // Out of the call nobody here knows what they show.
        const person = people.find((p) => p.identity === participantIdentity)
        return !person || (source === 'screen' ? person.screenOn : person.cameraOn)
      }
    : undefined

/** Whether the floor is offered by itself: on the pilot where there is anything to do with it, and while she isn't in having her in
 * gives it too. */
export const offersFloor = (floor: FloorView, exchange: SophiaView['exchange'], pilot = WAY): boolean =>
  !pilot ||
  (exchange === 'none' ? floor.canTake && floor.holder !== null : floor.canTake || floor.passTargets.length > 0)

export interface HerState {
  /** Beside her name. */
  says: string
  /** She hears someone now. */
  hears: boolean
}

const STARTS = 'Sophia is '
/** Only one person's microphone ever goes to her (media-bridge, exchange-state.ts): whoever isn't that one is told so. */
function hearsWhom(label: string, muted: boolean): HerState {
  const who = label.replace('Sophia is listening to ', '')
  if (who !== 'you') return { says: `hears ${who}, not you`, hears: true }
  return muted ? { says: 'can’t hear you: your mic is off', hears: false } : { says: 'hears only you', hears: true }
}

/** With no connection. */
export const REACHES_NOBODY: HerState = { says: 'can’t be reached', hears: false }

/** What is said of her elsewhere in a sentence, beside her name: only what is observed of her (sophia-view.ts). */
export function herState({
  inConversation,
  label,
  note,
  light,
}: Pick<SophiaView, 'inConversation' | 'label' | 'note' | 'light'>): HerState {
  if (!inConversation) return { says: 'not listening', hears: false }
  if (label === 'Sophia is here' || label.startsWith('Sophia is here,'))
    return { says: 'not listening yet', hears: false }
  if (light === 'listen') return hearsWhom(label, note !== null)
  if (label.startsWith('Sophia paused')) return { says: 'paused', hears: false }
  if (label.startsWith(STARTS)) return { says: label.slice(STARTS.length), hears: false }
  if (label.startsWith('Handing over to '))
    return { says: `about to hear ${label.slice(16).replace('…', '')}`, hears: false }
  return { says: label.startsWith('Reconnecting') ? 'reconnecting…' : 'can’t hear anyone now', hears: false }
}

/** With nobody in, that is said, and what whoever is the first in wonders: no email, notification or ring follows a join. */
export const NOBODY_IN = { is: 'Nobody’s in yet.', tells: 'Joining doesn’t notify anyone.' }
