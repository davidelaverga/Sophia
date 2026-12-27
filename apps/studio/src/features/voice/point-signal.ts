// Where each person points on a screen that is shared (docs/plans/call-thread.md): said to everyone in the call in a packet on its own topic,
// as a hand is (hand-signal.ts), and kept by the sender the SFU authenticated, so nobody points for another. It is a place on the picture and
// never what is there. It goes by itself after a while, when they say so, and when they leave; what is lost on the way is gone with it.
import { RoomEvent, type Participant, type Room } from 'livekit-client'
import { atPace } from './at-pace.ts'
import { standingOf } from './room-view.ts'
import { isSophia } from './sophia-channel.ts'

export const POINT_TOPIC = 'sophia.point.v1'

/** On whose screen, and where on it: parts of its width and its height, from its upper left. */
export interface Point {
  on: string
  x: number
  y: number
}

export const encodePoint = (point: Point | null) =>
  new TextEncoder().encode(
    JSON.stringify(point && { on: point.on, x: Number(point.x.toFixed(4)), y: Number(point.y.toFixed(4)) }),
  )

const isPart = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1
/** The longest an identity is taken for one. */
const NAMED = 128

/** A place, or null for whoever points no more; undefined for anything else. */
export function decodePoint(bytes: Uint8Array): Point | null | undefined {
  try {
    const is: unknown = JSON.parse(new TextDecoder().decode(bytes))
    if (is === null) return null
    if (typeof is !== 'object') return undefined
    const [on, x, y] = ['on', 'x', 'y'].map((key): unknown => Reflect.get(is, key))
    if (typeof on !== 'string' || on === '' || on.length > NAMED || !isPart(x) || !isPart(y)) return undefined
    return { on, x, y }
  } catch {
    return undefined
  }
}

/** For so long one points, in milliseconds. */
export const POINTS_FOR = 9000
/** A hand that goes over the picture says where it is no more often than this; and anyone's is taken no more often than half of it. */
const EACH = 120

/** Only a member's token can say anything to the room; a guest's, Sophia's or nobody's isn't heard. */
const speaks = (p: Participant) => !isSophia(p) && !['guest', 'unknown'].includes(standingOf(p.metadata))

export interface PointSignal {
  all: () => ReadonlyMap<string, Point>
  /** This person points there, or no more. */
  set: (point: Point | null) => void
}

type Publish = (data: Uint8Array<ArrayBuffer>) => Promise<void>

export function pointSignal(
  room: Pick<Room, 'on'>,
  me: () => string,
  publish: Publish,
  onChange: () => void,
): PointSignal {
  const all = new Map<string, Point>()
  const goes = new Map<string, ReturnType<typeof setTimeout>>()
  const keep = (who: string, point: Point | null) => {
    clearTimeout(goes.get(who))
    const had = all.delete(who)
    if (point) {
      all.set(who, point)
      goes.set(
        who,
        setTimeout(() => keep(who, null), POINTS_FOR),
      )
    }
    if (point || had) onChange()
  }
  let [last, next] = [Number.NEGATIVE_INFINITY, undefined as ReturnType<typeof setTimeout> | undefined]
  const say = (point: Point | null) => {
    clearTimeout(next)
    const wait = last + EACH - performance.now()
    if (wait > 0) {
      next = setTimeout(() => say(point), wait)
      return
    }
    last = performance.now()
    publish(encodePoint(point)).catch(() => undefined)
  }
  const taken = atPace(EACH / 2, keep)
  room.on(RoomEvent.DataReceived, (bytes, who, _kind, topic) => {
    if (topic !== POINT_TOPIC || !who || !speaks(who)) return
    const point = decodePoint(bytes)
    if (point !== undefined) taken.take(who.identity, point)
  })
  room.on(RoomEvent.ParticipantDisconnected, (who) => {
    taken.forget(who.identity)
    keep(who.identity, null)
  })
  room.on(RoomEvent.Disconnected, () => {
    clearTimeout(next)
    for (const who of all.keys()) keep(who, null)
  })
  return {
    all: () => new Map(all),
    set: (point) => {
      keep(me(), point)
      say(point)
    },
  }
}
