// The cooperation candidate, held for the Studio loop (VP-08). SIMULATED: the session is a recording stepped by this
// page's clock. What it may do to the loop is narrow: propose a pin the person must confirm, and ask for a version in
// the background that is then offered, never shown by itself.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { ExploreVersion } from '../../../api/managed-explore.ts'
import type { Pin } from '../pins.ts'
import { askNewVersion, loopKey, type Asked, type Loop, type LoopScope } from '../source.ts'
import { proposed, type Proposal } from './proposal.ts'
import { advance, captionAt, type Beat } from './script.ts'
import * as S from './session.ts'
import { readCoopSession } from './source.ts'
import type { Edit } from './words.ts'

const STEP_MS = 250

interface Around {
  viewed: ExploreVersion
  /** The pins on exactly what is on screen: a version made in the background is asked from these. */
  pins: readonly Pin[]
}

/** The background edit: asked for at its beat, offered once the read that follows has it. */
function useEdit(scope: LoopScope) {
  const client = useQueryClient()
  const [edit, setEdit] = useState<Edit>({ kind: 'none' })
  const asked = useRef<Promise<Asked | null> | null>(null)
  const begin = ({ viewed, pins }: Around) => {
    setEdit({ kind: 'editing' })
    asked.current = askNewVersion(scope, viewed, pins, crypto.randomUUID()).catch(() => null)
  }
  const arrive = async () => {
    const answer = await asked.current
    if (!answer) return setEdit({ kind: 'failed' })
    if (answer.kind === 'unavailable') return setEdit({ kind: 'unavailable' })
    await client.invalidateQueries({ queryKey: loopKey(scope), exact: true })
    const there = client.getQueryData<Loop>(loopKey(scope))?.versions.some((v) => v.id === answer.versionId)
    setEdit(there ? { kind: 'ready', versionId: answer.versionId } : { kind: 'failed' })
  }
  return { edit, begin, arrive: () => void arrive(), settle: () => setEdit({ kind: 'none' }) }
}

export function useCoop(scope: LoopScope, around: Around) {
  const read = useQuery({
    queryKey: ['next-studio-coop', scope.projectId, scope.sessionId],
    queryFn: ({ signal }) => readCoopSession(scope, signal),
    retry: false,
    refetchOnWindowFocus: false,
  })
  const coop = read.data ?? null
  const [session, setSession] = useState<S.Session>(S.OFF)
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const editing = useEdit(scope)
  const now = useRef({ session, around, coop, editing })
  now.current = { session, around, coop, editing }
  const live = session.phase === 'live'
  useEffect(() => {
    if (!live) return undefined
    let last = Date.now()
    const run = (beat: Beat) => {
      const at = now.current
      if (beat.kind === 'propose') setProposal(proposed(beat, at.around.viewed))
      if (beat.kind === 'editing') at.editing.begin(at.around)
      if (beat.kind === 'ready') at.editing.arrive()
    }
    const timer = setInterval(() => {
      const at = now.current
      if (!at.coop) return
      const t = Date.now()
      const { session: next, beats } = advance(at.session, t - last, at.coop.terms, at.coop.script)
      last = t
      now.current = { ...at, session: next }
      setSession(next)
      beats.forEach(run)
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [live])
  const move = (change: (s: S.Session) => S.Session) => setSession(change(now.current.session))
  return {
    /** Terms and script where a recording serves them; null where it is not served; undefined while it is read. */
    coop: read.isPending ? undefined : coop,
    unread: read.isError,
    session,
    caption: coop && S.under(session) ? captionAt(coop.script, session.liveMs) : null,
    proposal,
    edit: editing.edit,
    settleEdit: editing.settle,
    dismiss: () => setProposal(null),
    ask: () => move(S.ask),
    notNow: () => move(S.notNow),
    start: () => move(S.start),
    pause: () => move(S.pause),
    resume: () => move(S.resume),
    end: () => move(S.end),
  }
}

export type CoopState = ReturnType<typeof useCoop>
