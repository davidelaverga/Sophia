// The figure a person made, told to whoever is in the call with them (docs/plans/table-figures.md), so each is seen as they chose. It is
// said in a packet on its own topic, as a raised hand is (voice/hand-signal.ts): seven small choices, and nothing measured from
// anyone. It is kept by the sender the SFU authenticated, so nobody gives another a figure, and only for as long as this page is there.
// Whoever joins is told by those who are in, and asks for it; whoever is changed says so. Lost, they are their light, as before.
import { ConnectionState, RoomEvent, type Participant, type Room } from 'livekit-client'
import { standingOf } from '../voice/room-view.ts'
import { isSophia } from '../voice/sophia-channel.ts'
import { atPace } from '../voice/at-pace.ts'
import { figureOf, onFigures, seeFigure } from './kept.ts'
import { readLook, type Look } from './look.ts'

export const FIGURE_TOPIC = 'sophia.figure.v1'

type Packet = { figure: Look | null } | { ask: true }

const encoded = (packet: Packet) => new TextEncoder().encode(JSON.stringify(packet))
export const encodeFigure = (figure: Look | null) => encoded({ figure })

/** A figure, none, or an ask for one's own; undefined for anything that isn't whole. */
export function decodeFigure(bytes: Uint8Array): Packet | undefined {
  try {
    const is: unknown = JSON.parse(new TextDecoder().decode(bytes))
    if (typeof is !== 'object' || is === null) return undefined
    if (Object.hasOwn(is, 'ask')) return Reflect.get(is, 'ask') === true ? { ask: true } : undefined
    if (!Object.hasOwn(is, 'figure')) return undefined
    const figure: unknown = Reflect.get(is, 'figure')
    if (figure === null) return { figure }
    const look = readLook(figure)
    return look ? { figure: look } : undefined
  } catch {
    return undefined
  }
}

/** To everyone in the call, or to these alone. */
export type Publish = (data: Uint8Array<ArrayBuffer>, to?: string[]) => Promise<void>

/** Only a member's token can say anything to the room. */
const speaks = (p: Participant) => !isSophia(p) && !['guest', 'unknown'].includes(standingOf(p.metadata))

/** Whoever asks is answered no more often than this; and an ask that wasn't taken is asked again, so many times. */
const PACE = 1000
/** Someone who changes theirs is drawn again no more often than this. */
const SEEN = 300
const AGAIN = { after: 2000, times: 4 }

export function figureSignal(room: Pick<Room, 'on' | 'state' | 'localParticipant'>, publish: Publish): void {
  const mine = () => figureOf(room.localParticipant.identity)
  let said = JSON.stringify(mine())
  const say = (to?: string[]) => {
    if (!to) said = JSON.stringify(mine())
    publish(encodeFigure(mine()), to).catch(() => undefined)
  }
  let turn = 0
  const ask = (which: number, left: number) => {
    publish(encoded({ ask: true })).catch(() => {
      if (which === turn && left > 0) setTimeout(() => ask(which, left - 1), AGAIN.after)
    })
  }
  const begin = () => {
    turn += 1
    say()
    ask(turn, AGAIN.times)
  }
  const answered = new Map<string, number>()
  const answer = (who: string) => {
    const now = performance.now()
    if (now - (answered.get(who) ?? Number.NEGATIVE_INFINITY) < PACE) return
    answered.set(who, now)
    say([who])
  }
  const seen = atPace(SEEN, seeFigure)
  room.on(RoomEvent.DataReceived, (bytes, who, _kind, topic) => {
    if (topic !== FIGURE_TOPIC || !who || !speaks(who)) return
    const packet = decodeFigure(bytes)
    if (!packet) return
    if ('ask' in packet) answer(who.identity)
    else seen.take(who.identity, packet.figure)
  })
  room.on(RoomEvent.ParticipantDisconnected, (who) => seen.forget(who.identity))
  // Whoever comes is told, for a guest can't ask; and is asked, for what they said as they came may have been here before they were.
  room.on(RoomEvent.ParticipantConnected, (who) => {
    if (isSophia(who)) return
    if (mine()) say([who.identity])
    if (speaks(who)) publish(encoded({ ask: true }), [who.identity]).catch(() => undefined)
  })
  // Made, changed or put away in the call: said once it is another.
  const off = onFigures(() => {
    if (JSON.stringify(mine()) !== said) say()
  })
  room.on(RoomEvent.Connected, begin)
  room.on(RoomEvent.Reconnected, begin)
  room.on(RoomEvent.Disconnected, () => {
    turn += 1
    off()
  })
  if (room.state === ConnectionState.Connected) begin()
}
