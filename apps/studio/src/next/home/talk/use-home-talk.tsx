// The talk with Sophia on Home, for the page it is on (NextHomeMount.tsx): it begins as one presses her, or writes to her there,
// or comes with a talk that was going on.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { SpaceRead } from '../../../api/personal.ts'
import { accountOf } from '../../../app/auth-callback.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { useNight } from '../../../app/night.ts'
import type { HomeBoardProps } from '../../../features/home/HomeBoard.tsx'
import { useSpaceGlance } from '../../../features/personal/usePersonal.ts'
import { directorNow } from '../../self/director.ts'
import { comesHome, isAt, useElsewhere, useLooks } from '../../self/elsewhere.ts'
import { runsOf, useSelf, type Self } from '../../self/store.ts'
import { Composer, ComposerHeld } from '../Composer.tsx'
import { IDLE, type Phase } from '../composer-view.ts'
import { HomeTalk } from './HomeTalk.tsx'
import { lastTurn } from './lines.ts'
import { takes } from './does.ts'
import { Made, useMade, useWatches } from './Makes.tsx'
import { Mic } from './Mic.tsx'
import { toField, useInvites, useWritesToHer } from './use-calls.ts'
import { Talk } from './Voice.tsx'

/** How what is written on Home goes, and the way to send it again. */
export interface Goes {
  phase: Phase
  going: string | null
  send: () => void
}
const nothing = () => undefined
const hears = (onHeard: (heard: string) => void) => <Mic key="mic" onHeard={onHeard} />
const NONE: readonly never[] = []
const AT_REST: Goes = { phase: IDLE, going: null, send: nothing }

interface Args {
  identity: Identity
  epoch: number | undefined
  /** Why there is no epoch to write in, where it couldn't be read; and to read it again. */
  failed: boolean
  again: () => void
  /** What is written to her so far, and where that is told: Home brings forward what it is about. */
  typed: string
  onWords: (text: string) => void
  onPersonal: () => void
  /** There is a board for it to be on. */
  on: boolean
}
export interface HomeTalks {
  /** What is said, and where one writes or talks: at the foot of the page; null with no talk. */
  foot: ReactNode
  onBoard: Pick<HomeBoardProps, 'talks' | 'looks' | 'makes' | 'said' | 'her'>
}

/** Where one writes to her, or talks: it is with her, and only while she is there. */
function useField({ identity, epoch, failed, again, onWords, onPersonal }: Args, onGoes: (goes: Goes) => void) {
  const { talks } = useSelf()
  const can = useSpaceGlance(identity).is?.companion !== 'unavailable'
  if (epoch === undefined) return <ComposerHeld failed={failed} onRetry={again} />
  const account = accountOf(identity)
  return (
    <Composer
      key={account}
      {...{ account, epoch, onWords, onGoes, talks, can, takes }}
      name={identity.name}
      token={identity.token}
      onOpenPersonal={onPersonal}
      beside={!talks && <Talk key="talk" />}
      {...(directorNow() === null && { mic: hears })}
    />
  )
}

/** The last they said aloud, if nothing served is later: for the piece of their conversation, once it isn't at the foot of the page. */
function saidLast(live: Self['live'], turns: SpaceRead['turns']): string | null {
  const last = live.findLast(({ who }) => who === 'you')
  const later = last !== undefined && last.at.getTime() > Date.parse(turns.at(-1)?.createdAt ?? '1970')
  return later ? last.words.join(' ') : null
}
/** What the board has of it: what she speaks of, and where; what she makes; and what was said last. */
function useOnBoard(on: boolean, turns: SpaceRead['turns']) {
  const self = useSelf()
  const looks = useLooks()
  const made = useMade(self, on)
  const runs = runsOf(self)
  useWatches(made, self.her?.is === 'write' || runs === 'makes' || runs === 'looksUp')
  return {
    talks: on,
    looks: looks && { ...looks, item: isAt(looks, self.her?.is ?? 'rest') ? looks.item : null },
    makes: made && <Made key={made} id={made} busy={self.her?.is === 'write'} />,
    said: on ? null : saidLast(self.live, turns),
  }
}

export function useHomeTalk(args: Args): HomeTalks {
  const { identity, epoch, typed, onPersonal, onWords, on } = args
  const since = useElsewhere()
  const [goes, onGoes] = useState(AT_REST)
  const evening = useNight()
  const turns = useSpaceGlance(identity).is?.turns ?? NONE
  const turn = lastTurn(turns)
  const field = useField(args, onGoes)
  const calls = useCallback(() => comesHome(turn), [turn])
  const press = useCallback(() => {
    flushSync(calls)
    // On a phone what one writes with would be over her.
    if (!window.matchMedia('(pointer: coarse)').matches) toField()
  }, [calls])
  useWritesToHer(on && since === null, calls)
  // It goes with her: what was written is kept on the device, and Home is as it was.
  useEffect(() => {
    if (since !== null) return
    onGoes(AT_REST)
    onWords('')
  }, [since, onWords])
  const { phase, going, send } = goes
  const given = { identity, epoch, phase, going, evening, written: typed !== '', field, onSend: send, onPersonal }
  const onBoard = useOnBoard(since !== null, turns)
  const aloud = directorNow() !== null
  const hint = useInvites(since !== null, aloud)
  const label = aloud ? 'Talk or write to Sophia' : 'Write to Sophia'
  return {
    foot: since && <HomeTalk since={since} {...given} />,
    onBoard: { ...onBoard, her: { label, hint, press } },
  }
}
