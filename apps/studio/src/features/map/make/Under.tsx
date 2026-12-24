// Something Sophia makes goes on while one is elsewhere in the project (docs/plans/made-on-the-board.md): it comes out of the foot of every other
// section, at which step it is and for how long, and a press goes back to it on its board. Once it is over it says so there. On a
// phone, whose board has room for what matters most alone, it is the way to it in the room too.
import { useNow } from '../../../app/use-now.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { shortOf } from './lines.ts'
import { isUnderWay, lasting, stepsOf, type Making } from './making.ts'
import { openMaking, useOpenMaking } from './open.ts'
import { useMakings } from './use-makings.ts'
import './made.css'

const saysOf = (m: Making, now: number): string =>
  isUnderWay(m) && m.began !== null ? `${shortOf(m)}, ${lasting(now - m.began)}` : shortOf(m)

function OneUnder({ one, onPress }: { one: Making; onPress: () => void }) {
  const now = useNow(isUnderWay(one) ? 1000 : 30_000)
  return (
    <button type="button" className="made-under" data-standing={one.standing} onClick={onPress}>
      <span>
        <b>{one.title}</b>
        <span role="status">{saysOf(one, now)}</span>
      </span>
      <span className="made-under-steps" aria-hidden>
        {stepsOf(one).map(({ step, is }) => (
          <i key={step} data-is={is} />
        ))}
      </span>
    </button>
  )
}

/** The room's own link in the bar, pressed as the person would. */
const toRoom = () => document.querySelector<HTMLAnchorElement>('.view-nav a[href*="/studio"]')?.click()

/** Elsewhere: what goes on, or what one was at as one left the room; anything else is on the board there. */
export function Under({ projectId, identity }: { projectId: string; identity: Identity }) {
  const { all } = useMakings({ projectId, identity })
  const left = useOpenMaking()
  const one = all.find(isUnderWay) ?? all.find((m) => m.id === left && m.standing !== 'asked')
  if (!one) return null
  const goes = () => {
    openMaking(one.id)
    toRoom()
  }
  return <OneUnder one={one} onPress={goes} />
}

/** In the room, where its board has no line for it (made.css). */
export function UnderHere({ all }: { all: readonly Making[] }) {
  const one = all.find(isUnderWay) ?? all.find((m) => m.standing !== 'replaced')
  return one ? <OneUnder one={one} onPress={() => openMaking(one.id)} /> : null
}
