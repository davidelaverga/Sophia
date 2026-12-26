// Talking with Sophia from Home (docs/plans/talk-on-home.md): what comes first there is what matters now, and while one talks with her that
// is the talk. It is the piece of their conversation that comes to the front, and goes back to its place once it is over; the rest of the
// day stays as it was, a press away. She is the same as in the person's own space, and so is what is said.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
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
import { answers, thingOf } from '../../self/acts.ts'
import { directorNow } from '../../self/director.ts'
import { isShown, leavesHome, type Since } from '../../self/elsewhere.ts'
import { Comes, Words } from '../../self/Said.tsx'
import { now as selfNow, useSelf, type Act, type HerIs, type Self } from '../../self/store.ts'
import { useSounds } from '../../self/use-self.ts'
import type { Phase } from '../composer-view.ts'
import { linesOf, type Line } from './lines.ts'
import { saysOf } from './says.ts'
import { useHer } from './use-her.ts'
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
const Said = ({ line: { who, text, live } }: { line: Line }) => (
  <div className="ht-said" data-who={who} data-long={text.length > 120 || undefined}>
    <span className="sr-only">{who === 'you' ? 'You: ' : 'Sophia: '}</span>
    {live ? <Words live={live} /> : who === 'sophia' ? <Comes text={text} /> : <p dir="auto">{text}</p>}
  </div>
)

/** What she makes as one talks, being made: the thing itself, as wide as there is room for. */
function Made({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const [el, thing] = [box.current, thingOf(id)]
    if (!el || !thing) return undefined
    for (const name of ['data-mini', 'style']) thing.el.removeAttribute(name)
    thing.el.toggleAttribute('data-open', true)
    thing.el.style.width = `${String(thing.wide)}px`
    el.append(thing.el)
    const fits = () => {
      const s = el.clientWidth / thing.wide
      thing.el.style.scale = String(s)
      el.style.height = `${String(thing.el.offsetHeight * s)}px`
    }
    const sizes = new ResizeObserver(fits)
    sizes.observe(el)
    sizes.observe(thing.el)
    let [frame, last] = [0, performance.now()]
    const step = (at: number) => {
      thing.draw?.(Math.min(0.05, (at - last) / 1000))
      last = at
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      if (thing.el.parentElement === el) thing.el.remove()
      thing.el.removeAttribute('style')
    }
  }, [id])
  return <div ref={box} className="ht-made" inert />
}
/** The one she is at, from when she began it here. */
function useMade({ her, open }: Self): string | null {
  const [made, setMade] = useState<string | null>(null)
  if (her?.is === 'write' && open !== null && open !== made) setMade(open)
  return made
}

/** It grows and shrinks as what is in it does, and what is under it goes with it. */
function useGrows() {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const [box, is] = [outer.current, inner.current]
    if (!box || !is) return undefined
    const sizes = new ResizeObserver(() => (box.style.height = `${String(is.offsetHeight)}px`))
    sizes.observe(is)
    return () => sizes.disconnect()
  }, [])
  return { outer, inner }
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
function useEnds({ talks, choices, her }: Self, close: () => void) {
  const talked = useRef(talks)
  if (talks) talked.current = true
  const over = talked.current && !talks && choices.length === 0 && her === null
  useEffect(() => {
    if (!over) return undefined
    const done = setTimeout(close, READS)
    return () => clearTimeout(done)
  }, [over, close])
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
      if (e.target instanceof Element && !e.target.closest('.hb-talk')) close()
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
  const goes = { turns, phase, sending: sent, online: useOnline(), written, at }
  const open: Act = { label: 'Open Personal', run: onPersonal }
  const send: Act = { label: 'Send it again', run: onSend }
  const her = self.her ?? saysOf({ ...goes, open, send })
  // What didn't get there is in the field, and what was said before isn't what failed: it makes way.
  return { her, ...(phase.kind === 'failed' ? NOTHING : linesOf(turns, self.live, since, going)) }
}

const Choices = ({ choices }: Pick<Self, 'choices'>) =>
  choices.length > 0 && (
    <div className="ht-acts">
      {choices.map((choice, i) => (
        <Press key={choice.label} act={{ ...choice, run: () => answers(choice) }} first={i === 0 && !choice.equal} />
      ))}
    </div>
  )

export function HomeTalk(props: HomeTalkProps) {
  const { identity, epoch, evening, written, field, onPersonal } = props
  const self = useSelf()
  const { her, yours, hers } = useSaid(props, self)
  const { is: mode, near } = her
  // What happens to a talk aloud is heard here too.
  useSounds(self, near, mode)
  const place = useHer({ mode, near, tried: self.tried, muted: self.talks && self.muted, glad: self.glad }, evening)
  const made = useMade(self)
  const close = useCallback(() => {
    if (selfNow().talks) directorNow()?.ends()
    leavesHome()
  }, [])
  useGoesOn(identity, epoch)
  useEnds(self, close)
  useEscape(close)
  useAway(yours === null && hers === null && !self.talks && !written && props.phase.kind === 'idle', close)
  const { outer, inner } = useGrows()
  return (
    <div ref={outer} className="ht">
      <div ref={inner} className="ht-in">
        <button type="button" className="ht-close has-tip" aria-label="Close" onClick={close}>
          <Icon name="close" />
          <Tip label="Close" side="bottom" align="end" />
        </button>
        <div ref={place} className="ht-place" />
        <Says key={`${her.name} ${her.says}`} her={her} />
        {yours && <Said key={yours.key} line={yours} />}
        {hers && <Said key={hers.key} line={hers} />}
        {made && <Made key={made} id={made} />}
        <Choices choices={self.choices} />
        <div className="ht-field">{field}</div>
        <p className="ht-ways">
          <button type="button" onClick={onPersonal}>
            Everything we’ve said
          </button>
        </p>
      </div>
    </div>
  )
}
