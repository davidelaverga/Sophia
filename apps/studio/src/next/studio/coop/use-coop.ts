// The cooperation candidate, held for the Studio loop (VP-08). SIMULATED: the session is a recording stepped by this
// page's clock. What it may do to the loop is narrow: propose a pin the person must confirm, and offer a version made
// in the background, never shown by itself. No beat of the recording writes anything: the version it makes is read.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { ExploreVersion } from '../../../api/managed-explore.ts'
import type { Pin } from '../pins.ts'
import { loopKey, type Loop, type LoopScope } from '../source.ts'
import { FIRST, REPLY_MS, replyTo, typedWords, type Mode } from './mode.ts'
import { proposed, type Proposal } from './proposal.ts'
import { advance, editingWords, leftOf, type Beat } from './script.ts'
import * as S from './session.ts'
import { lastTurn, withStep, withTurn, type Step, type Turn } from './talk.ts'
import { readCoopEdit, readCoopSession, type Coop } from './source.ts'
import { REPLY_NONE, type Edit } from './words.ts'

const STEP_MS = 250
/** A clock that only goes forward: the wall's can be set, and a jump would be counted as live time. */
const monotonic = (): number => performance.now()

interface Around {
  viewed: ExploreVersion
  /** The pins on exactly what is on screen: she edits from these, and starts nothing where there are none. */
  pins: readonly Pin[]
}

/** The background edit: begun at its beat, read once it is due, offered once the loop's next read has it. */
function useEdit(scope: LoopScope) {
  const client = useQueryClient()
  const [edit, setEdit] = useState<Edit>({ kind: 'none' })
  // What it is now, for beats that fall due in one step before the page has drawn again.
  const at = useRef<Edit>(edit)
  const made = useRef(false)
  const flight = useRef<AbortController | null>(null)
  useEffect(() => () => flight.current?.abort(), [])
  const put = (next: Edit) => {
    at.current = next
    setEdit(next)
  }
  /** True once her version is among the loop's versions. Nothing is drawn after the page has gone. */
  const arrive = async (): Promise<boolean> => {
    if (at.current.kind !== 'editing' || flight.current) return false
    const control = new AbortController()
    flight.current = control
    const landed = (next: Edit): boolean => {
      if (control.signal.aborted) return false
      flight.current = null
      put(next)
      return next.kind === 'ready'
    }
    try {
      const versionId = await readCoopEdit(scope, control.signal)
      if (versionId === null) return landed({ kind: 'unavailable' })
      await client.invalidateQueries({ queryKey: loopKey(scope), exact: true })
      const there = client.getQueryData<Loop>(loopKey(scope))?.versions.some((v) => v.id === versionId)
      made.current ||= there === true
      return landed(there ? { kind: 'ready', versionId } : { kind: 'failed' })
    } catch {
      return landed({ kind: 'failed' })
    }
  }
  return {
    edit,
    /** Whether she may start one: only from comments, and only once. */
    may: (pins: readonly Pin[]) => pins.length > 0 && !made.current && at.current.kind === 'none',
    begin: () => put({ kind: 'editing' }),
    /** Whether she is at it now: a step of her work is one only then. */
    busy: () => at.current.kind === 'editing',
    arrive,
    /** The session ended: an edit not yet due stops there. One already being read is let land, and is then offered. */
    stop: () => {
      if (at.current.kind === 'editing' && !flight.current) put({ kind: 'stopped' })
    },
    settle: () => put({ kind: 'none' }),
  }
}

/** What the recording does to the page at each beat: her words, a proposal, the start and the arrival of an edit. */
function useBeats(scope: LoopScope, around: Around) {
  const [turns, setTurns] = useState<readonly Turn[]>([])
  const [steps, setSteps] = useState<readonly Step[]>([])
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const say = (who: Turn['who'], words: string, atMs: number, typed = false) =>
    setTurns((t) => withTurn(t, typed ? { who, words, atMs, typed } : { who, words, atMs }))
  const editing = useEdit(scope)
  const now = useRef({ around, editing })
  now.current = { around, editing }
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const run = (beat: Beat) => {
    const { around: about, editing: edits } = now.current
    if (beat.kind === 'say') say('sophia', beat.words, beat.at)
    if (beat.kind === 'you') say('you', beat.words, beat.at)
    if (beat.kind === 'propose') setProposal(proposed(beat, about.viewed))
    if (beat.kind === 'step' && edits.busy())
      setSteps((s) => withStep(s, { words: beat.words, kind: beat.does, atMs: beat.at }))
    if (beat.kind === 'editing') {
      const starts = edits.may(about.pins)
      if (starts) {
        edits.begin()
        setSteps([])
      }
      const words = editingWords(beat, starts)
      if (words) say('sophia', words, beat.at)
    }
    if (beat.kind === 'ready') {
      void edits.arrive().then((there) => {
        if (there && beat.words && here.current) say('sophia', beat.words, beat.at)
      })
    }
  }
  return { turns, setTurns, steps, proposal, setProposal, editing, run, say }
}

/**
 * The session's clock: counted in steps while live and up to the press on Pause and End, so the time shown
 * are the ones reached, and closed where it ends. `served` is false once what served the session no longer does.
 */
function useClock(coop: Coop | null, served: boolean, beats: ReturnType<typeof useBeats>) {
  const [session, setSession] = useState<S.Session>(S.OFF)
  const now = useRef({ session, coop, beats })
  now.current = { ...now.current, coop, beats }
  // The moment time was last counted to, and how much of the recording earlier sessions played.
  const last = useRef(0)
  const played = useRef(0)
  // What the recording answers to typed messages, as beats of the session under way.
  const answers = useRef<Beat[]>([])
  const put = (next: S.Session) => {
    now.current.session = next
    setSession(next)
  }
  /** A session that has just ended: what it played stays played, and an edit not yet due stops. */
  const close = (ended: S.Session) => {
    played.current += ended.liveMs
    now.current.beats.editing.stop()
  }
  /** Counts the time since the last count, however long, and runs what fell due in it. */
  const step = (): S.Session => {
    const at = now.current
    const t = monotonic()
    const dt = t - last.current
    last.current = t
    if (at.session.phase !== 'live' || !at.coop) return at.session
    const script = [...leftOf(at.coop.script, played.current), ...answers.current].toSorted((a, b) => a.at - b.at)
    const moved = advance(at.session, dt, at.coop.terms, script)
    put(moved.session)
    moved.beats.forEach(at.beats.run)
    if (moved.session.phase === 'ended') close(moved.session)
    return moved.session
  }
  const live = session.phase === 'live'
  useEffect(() => {
    if (!live) return undefined
    last.current = monotonic()
    const timer = setInterval(step, STEP_MS)
    return () => clearInterval(timer)
    // `step` reads everything through refs: one interval for each stretch of live time.
  }, [live])
  /** A change the person asks for. One that stops the clock counts the time up to the press first. */
  const move = (change: (s: S.Session) => S.Session, stops = false) => {
    const reached = stops ? step() : now.current.session
    const next = change(reached)
    if (next === reached) return
    put(next)
    if (next.phase === 'ended') close(next)
  }
  // What served the session stopped serving it while it ran: it ends there, in words.
  const lost = !served && S.under(session)
  useEffect(() => {
    if (lost) move(S.gone)
  }, [lost])
  /** A line the recording says `afterMs` from now, in answer to what was typed. A new session has none waiting. */
  const answer = (words: string, afterMs: number) => {
    answers.current.push({ at: now.current.session.liveMs + afterMs, kind: 'say', words })
  }
  const fresh = () => {
    answers.current = []
  }
  return { session, move, answer, fresh, at: () => now.current.session }
}

/**
 * Typing to her (SIMULATED): the words become the person's turn on this page and nowhere else, and the recording
 * answers with its next recorded answer. Typing is speaking, so it breaks the quiet and a paused session goes on.
 */
function useTyping(coop: Coop | null, beats: ReturnType<typeof useBeats>, clock: ReturnType<typeof useClock>) {
  const sent = useRef(0)
  return (raw: string): boolean => {
    const words = typedWords(raw)
    if (words === null || !coop || !S.under(clock.at())) return false
    clock.move((s) => S.heard(S.resume(s)), true)
    const at = clock.at()
    if (at.phase !== 'live') return false
    beats.say('you', words, at.liveMs, true)
    clock.answer(replyTo(coop.replies, sent.current, REPLY_NONE), REPLY_MS)
    sent.current += 1
    return true
  }
}

export function useCoop(scope: LoopScope, around: Around) {
  const read = useQuery({
    queryKey: ['next-studio-coop', scope.projectId, scope.sessionId],
    queryFn: ({ signal }) => readCoopSession(scope, signal),
    retry: false,
    refetchOnWindowFocus: false,
  })
  const coop = read.data ?? null
  const beats = useBeats(scope, around)
  const clock = useClock(coop, read.isPending || coop !== null, beats)
  const { session, move } = clock
  const [mode, setMode] = useState<Mode>(FIRST)
  const type = useTyping(coop, beats, clock)
  return {
    /** How the live session is drawn, by voice or by text: changing it changes nothing of the session. */
    mode,
    toVoice: () => setMode('voice'),
    toText: () => setMode('text'),
    /** Sends what was typed to this page's talk: true where it was taken. */
    type,
    /** Terms and script where a recording serves them; null where it is not served; undefined while it is read. */
    coop: read.isPending ? undefined : coop,
    unread: read.isError,
    session,
    /** The talk of the session under way, and the one turn of it the stage shows. */
    turns: beats.turns,
    turn: S.under(session) ? lastTurn(beats.turns) : null,
    /** What she has done for the edit under way or just ended, oldest first. */
    steps: beats.steps,
    proposal: beats.proposal,
    edit: beats.editing.edit,
    settleEdit: beats.editing.settle,
    dismiss: () => beats.setProposal(null),
    ask: () => move(S.ask),
    notNow: () => move(S.notNow),
    start: () => {
      beats.setTurns([])
      clock.fresh()
      setMode(FIRST)
      move(S.start)
    },
    pause: () => move(S.pause, true),
    resume: () => move(S.resume),
    end: () => move(S.end, true),
  }
}

export type CoopState = ReturnType<typeof useCoop>
