// The talk with Sophia on Home, for the page it is on (NextHomeMount.tsx): it begins as one presses her, or writes to her there,
// or comes with a talk that was going on.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { accountOf } from '../../../app/auth-callback.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { isEvening } from '../../../app/time-words.ts'
import { MINUTE, useNow } from '../../../app/use-now.ts'
import { useSpaceGlance } from '../../../features/personal/usePersonal.ts'
import { directorNow } from '../../self/director.ts'
import { comesHome, useElsewhere } from '../../self/elsewhere.ts'
import { useSelf } from '../../self/store.ts'
import { Composer, ComposerHeld } from '../Composer.tsx'
import { IDLE, type Phase } from '../composer-view.ts'
import { HomeTalk } from './HomeTalk.tsx'
import { lastTurn } from './lines.ts'
import { toField, useInvites, useWritesToHer } from './use-calls.ts'
import { Voice } from './Voice.tsx'

/** How what is written on Home goes, and the way to send it again. */
export interface Goes {
  phase: Phase
  going: string | null
  send: () => void
}
const nothing = () => undefined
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
  /** The talk, for the board to have first; null with none. */
  talk: ReactNode
  /** What the person said last aloud, where that is after all that is served. */
  said: string | null
  /** Her light, pressed; and what she says of that until one knows. */
  her: { label: string; hint: string | null; press: () => void }
}

/** Where one writes to her, or talks: it is with her, and only while she is there. */
function useField({ identity, epoch, failed, again, onWords, onPersonal }: Args, onGoes: (goes: Goes) => void) {
  const { talks } = useSelf()
  if (epoch === undefined) return <ComposerHeld failed={failed} onRetry={again} />
  const account = accountOf(identity)
  return (
    <Composer
      key={account}
      {...{ account, epoch, onWords, onGoes, talks }}
      name={identity.name}
      token={identity.token}
      onOpenPersonal={onPersonal}
      beside={<Voice />}
    />
  )
}

export function useHomeTalk(args: Args): HomeTalks {
  const { identity, epoch, typed, onPersonal, onWords, on } = args
  const since = useElsewhere()
  const { live } = useSelf()
  const [goes, onGoes] = useState(AT_REST)
  const evening = isEvening(new Date(useNow(MINUTE)))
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
  const last = live.findLast(({ who }) => who === 'you')
  const later = last !== undefined && last.at.getTime() > Date.parse(turns.at(-1)?.createdAt ?? '1970')
  const { phase, going, send } = goes
  const written = typed !== ''
  const given = { identity, epoch, phase, going, evening, written, field, onSend: send, onPersonal }
  return {
    talk: since && <HomeTalk since={since} {...given} />,
    said: later ? last.words.join(' ') : null,
    her: {
      label: directorNow() ? 'Talk or write to Sophia' : 'Write to Sophia',
      hint: useInvites(since !== null),
      press,
    },
  }
}
