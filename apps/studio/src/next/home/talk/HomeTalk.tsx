// Talking with Sophia from Home (docs/plans/talk-on-home.md). It has no window: Home is what one talks of, and what she shows it with. What is said is at the
// foot of the page, on nothing; she is by it, or at the piece she speaks of, which comes first; and where one writes, or talks, comes and goes with her.
import { talksAloud } from '../../../features/figure/attending.ts'
import { useGlad, useNear } from '../../../features/light/her/now.ts'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { useQueryClient } from '@tanstack/react-query'
import { keepPersonalNote } from '../../../api/personal.ts'
import { accountOf } from '../../../app/auth-callback.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { modalOnScreen } from '../../../app/shortcuts.ts'
import { MINUTE, useNow } from '../../../app/use-now.ts'
import { browserStore, sees } from '../../../features/personal/face/answered.ts'
import { useOnline } from '../../../features/personal/online.ts'
import { useSpaceGlance } from '../../../features/personal/usePersonal.ts'
import { answers } from '../../self/acts.ts'
import { directorNow } from '../../self/director.ts'
import { isAt, isShown, leavesHome, useLooks, type Looks, type Since } from '../../self/elsewhere.ts'
import { Running } from '../../self/HerCard.tsx'
import { Comes, Words } from '../../self/Said.tsx'
import { now as selfNow, runsOf, useSelf, workOf, type Act, type HerIs, type Self } from '../../self/store.ts'
import { useSounds } from '../../self/use-self.ts'
import type { Phase } from '../composer-view.ts'
import { isLong, linesOf, sentenceOf, type Line } from './lines.ts'
import { saysOf } from './says.ts'
import { loud, useHer } from './use-her.ts'
import { useFoot } from './use-foot.ts'
import { Call } from './Voice.tsx'
import '../../self/self.css'
import './talk.css'

const Press = ({ act: { label, run, quiet }, first }: { act: Act; first: boolean }) => (
  <button type="button" data-first={(first && !quiet) || undefined} onClick={run}>
    {label}
  </button>
)

/** By her name, what goes on; why, for whoever asks; and what can be done. */
function Says({ her }: { her: HerIs }) {
  const [asked, setAsked] = useState(false)
  // What can be done besides goes on her own line.
  const aside = her.acts.every(({ quiet }) => quiet)
  return (
    <div className="ht-says" data-is={her.is} data-aside={aside || undefined}>
      <p role="status">
        <strong>{her.name}</strong> {her.says}{' '}
        {her.why && (
          <button type="button" className="ht-ask" aria-expanded={asked} onClick={() => setAsked(!asked)}>
            Why?
          </button>
        )}
      </p>
      {her.short && <p className="ht-short">{her.short}</p>}
      {asked && <p className="ht-short">{her.why}</p>}
      {her.acts.length > 0 && (
        <div className="ht-acts">
          {her.acts.map((act, i) => (
            <Press key={act.label} act={act} first={i === 0} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Written, what she says comes word by word too; what one said is there at once. */
function Said({ line: { who, text, live } }: { line: Line }) {
  const at = live && (who === 'sophia' ? sentenceOf(live) : { ...live, from: 0 })
  return (
    <div
      key={at?.from}
      className="ht-said"
      data-who={who}
      data-long={isLong(at ? at.words.join(' ') : text) || undefined}
    >
      <span className="sr-only">{who === 'you' ? 'You: ' : 'Sophia: '}</span>
      {at ? <Words live={at} /> : who === 'sophia' ? <Comes text={text} /> : <p dir="auto">{text}</p>}
    </div>
  )
}

/** As one leaves Home by any other way than to their own space, she hears no more. */
const HERS = '/personal'
function useGoesOn(identity: Identity, epoch: number | undefined) {
  const client = useQueryClient()
  const gone = useRef<ReturnType<typeof setTimeout>>(undefined)
  const keep = useRef<(text: string) => Promise<boolean>>(() => Promise.resolve(false))
  keep.current = async (text) => {
    if (epoch === undefined) return false
    const kept = await keepPersonalNote(identity.token, crypto.randomUUID(), epoch, { text }).then(
      () => true,
      () => false,
    )
    if (kept) void client.invalidateQueries({ queryKey: ['personal', identity.name], exact: true })
    return kept
  }
  useEffect(() => {
    isShown()
    directorNow()?.begins({ keep: (text) => keep.current(text) })
    clearTimeout(gone.current)
    return () => {
      // Not where React only takes it up again.
      gone.current = setTimeout(() => {
        leavesHome()
        if (selfNow().talks && window.location.pathname !== HERS) directorNow()?.ends()
      })
    }
  }, [])
}

/** Hung up, with nothing asked and nothing under way, it goes back to its place once what was said last was read. */
const READS = 1900
function useEnds({ talks, choices, her }: Self, close: () => void): boolean {
  const talked = useRef(talks)
  if (talks) talked.current = true
  const over = talked.current && !talks && choices.length === 0 && her === null
  useEffect(() => {
    if (!over) return undefined
    const done = setTimeout(close, READS)
    return () => clearTimeout(done)
  }, [over, close])
  return over
}
/** Esc goes in on her while she speaks, and else puts the talk away; what is written in the field has its own. */
function useEscape(close: () => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || modalOnScreen()) return
      // A menu that is open has it first.
      if (e.target instanceof Element && e.target.closest('[role="menu"], [role="dialog"]')) return
      if (e.target instanceof HTMLTextAreaElement && e.target.value !== '') return
      e.preventDefault()
      e.stopPropagation()
      const { talks, her } = selfNow()
      if (talks && her?.is === 'speak') directorNow()?.cutsIn()
      else close()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [close])
}

/** With nothing said nor written, a press anywhere else is all it takes. */
function useAway(on: boolean, close: () => void) {
  useEffect(() => {
    if (!on) return undefined
    const press = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest('.ht')) close()
    }
    window.addEventListener('pointerdown', press)
    return () => window.removeEventListener('pointerdown', press)
  }, [on, close])
}

export interface HomeTalkProps {
  identity: Identity
  since: Since
  epoch: number | undefined
  /** How what was written here goes: it is with the field (Composer.tsx). */
  phase: Phase
  going: string | null
  written: boolean
  evening: boolean
  /** Where one writes to her, or talks: it is with her. */
  field: ReactNode
  onSend: () => void
  /** To all of it, in their own space. */
  onPersonal: () => void
}
const SECOND = 1000
const NONE: readonly never[] = []
const NOTHING = { yours: null, hers: null }

/** What is by her name, and what was said last. */
function useSaid({ identity, since, phase, going, written, onSend, onPersonal }: HomeTalkProps, self: Self) {
  const space = useSpaceGlance(identity).is
  const turns = space?.turns ?? NONE
  // What she answered is read here: nowhere is it news any more.
  useEffect(() => {
    if (space) sees(browserStore(), accountOf(identity), space)
  }, [space, identity])
  const [sent, setSent] = useState<number | null>(null)
  if ((phase.kind === 'sending') !== (sent !== null)) setSent(phase.kind === 'sending' ? Date.now() : null)
  const at = useNow(turns.at(-1)?.author === 'person' || sent !== null ? SECOND : MINUTE)
  const can = space?.companion !== 'unavailable'
  const goes = { turns, phase, can, sending: sent, online: useOnline(), written, at }
  const open: Act = { label: 'Open Personal', run: onPersonal }
  const send: Act = { label: 'Send it again', run: onSend }
  const her = self.her ?? saysOf({ ...goes, open, send })
  // What didn't get there is in the field, and what was said before isn't what failed: it makes way.
  return { her, ...(phase.kind === 'failed' ? NOTHING : linesOf(turns, self.live, since, going)) }
}

function Choices({ choices }: Pick<Self, 'choices'>) {
  const here = choices.filter(({ there }) => !there)
  if (here.length === 0) return null
  return (
    <div className="ht-acts">
      {here.map((choice, i) => (
        <Press key={choice.label} act={{ ...choice, run: () => answers(choice) }} first={i === 0 && !choice.equal} />
      ))}
    </div>
  )
}

/** What is said now. Of what a piece of the board says, only as she says it: it is there. What she asks is seen until it is answered. */
function seenNow({ yours, hers }: ReturnType<typeof useSaid>, looks: Looks | null, mode: string, asks: boolean) {
  if (looks === null || looks.piece === 'waits' || mode === 'speak' || asks) return { yours, hers }
  return { yours: hers ? null : yours, hers: null }
}

/** Where one writes; and the way out, which in a talk is to hang up. */
const Field = ({ field, talks, onClose }: { field: ReactNode; talks: boolean; onClose: () => void }) => (
  <div className="ht-field">
    <div>
      {field}
      {!talks && (
        <button type="button" className="ht-close has-tip" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
          <Tip label="Close" side="top" align="end" />
        </button>
      )}
    </div>
  </div>
)
const given = (is: boolean) => is || undefined

/** Her, wherever she is on the page as one talks. */
const herself = () => {
  const { left, top, width, height } =
    document.querySelector('.ht-her canvas')?.getBoundingClientRect() ?? new DOMRect()
  return width > 0 ? { x: left + width / 2, y: top + height / 2 } : null
}
/** One's own figure talks with one's own voice, and hears her out (features/figure/attending.ts). */
function useAloud(talks: boolean, hers: boolean) {
  const speaks = useRef(hers)
  speaks.current = hers
  useEffect(() => {
    if (!talks) return undefined
    talksAloud({ loud, hers: () => speaks.current, at: herself })
    return () => talksAloud(null)
  }, [talks])
}

export function HomeTalk(props: HomeTalkProps) {
  const { identity, epoch, evening, written, field } = props
  const self = useSelf()
  const looks = useLooks()
  const said = useSaid(props, self)
  const { her } = said
  const { is: mode } = her
  const near = useNear(her.near)
  const { talks, muted, tried, choices } = self
  const glad = useGlad(self.glad)
  // What happens to a talk aloud is heard here too.
  useSounds(self, near, mode)
  const place = useHer(
    { mode, near, at: her.at, tried, muted: talks && muted, glad, works: workOf(self), runs: runsOf(self) },
    evening,
  )
  useAloud(talks, mode === 'speak')
  const close = useCallback(() => {
    if (selfNow().talks) directorNow()?.ends()
    leavesHome()
  }, [])
  useGoesOn(identity, epoch)
  const ends = useEnds(self, close)
  useEscape(close)
  useAway(said.yours === null && said.hers === null && !talks && !written && props.phase.kind === 'idle', close)
  const { foot, outer, inner } = useFoot(talks)
  const { yours, hers } = seenNow(said, looks, mode, choices.length > 0)
  return (
    <section
      ref={foot}
      className="ht"
      tabIndex={-1}
      aria-label="Talking with Sophia"
      data-talks={given(talks)}
      data-ends={given(ends)}
      data-written={given(written)}
      // She is at a piece of the board, or at her work: what is by her place here closes up.
      data-away={given(isAt(looks, mode) || her.at !== null)}
    >
      <div ref={outer} className="ht-out">
        <div ref={inner} className="ht-in">
          {[yours, hers].map((line) => line && <Said key={line.key} line={line} />)}
          <Choices choices={choices} />
        </div>
      </div>
      <div className="ht-row">
        <div ref={place} className="ht-place" />
        {talks && <Call />}
      </div>
      <Says key={`${her.name} ${her.says}`} her={her} />
      <Running works={self.works} her={her} />
      <Field {...{ field, talks }} onClose={close} />
    </section>
  )
}
