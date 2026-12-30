// The person's own space, face to face with Sophia (docs/plans/personal-face-to-face.md): what there is to see and to press. Where each piece
// stands and how it goes there is the stage's (use-stage.ts); what is served, its words and its writes are the personal space's own.
import { useNear } from '../../features/light/her/now.ts'
import { useMemo, useRef, type MouseEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { daysOf, type Row } from '../../features/personal/conversation-view.ts'
import { FindLens } from '../../features/personal/Find.tsx'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import { answers, goesTo, opens, readsBack, spreads, toNow } from './acts.ts'
import { Beside } from './Beside.tsx'
import { Foot } from './Foot.tsx'
import { HerCard } from './HerCard.tsx'
import { NOTES } from './notes.ts'
import { Paper } from './Paper.tsx'
import { entriesOf } from './said.ts'
import type { Stage } from './stage.ts'
import { set, useSelf, type Act, type HerIs, type Mode, type Self } from './store.ts'
import { Talked } from './Talked.tsx'
import { lookOf, TASTE } from './taste.ts'
import { TasteSheet } from './Taste.tsx'
import {
  AT_REST,
  useAnswered,
  useBegins,
  useHints,
  useNotes,
  useOfIt,
  useOwn,
  useSounds,
  useTaste,
} from './use-self.ts'
import { useKeys } from './use-keys.ts'
import { useStage } from './use-stage.ts'
import { useTold } from './use-told.ts'
import { useKept } from './use-kept.ts'
import { useBrings } from './use-brings.ts'
import { useWheel } from './use-wheel.ts'
import '../theme/self.css'
import './things/things.css'
import './self.css'
import './pills.css'

const dayOf = (when: Date) =>
  when.toDateString() === new Date().toDateString()
    ? 'Today'
    : when.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
/** From so many on, they are gone to by their name too. */
const DAYS = 4

/** What was made, and the days there were, to go to by their name. */
function Rail({ self, rows }: { self: Self; rows: readonly Row[] }) {
  const made = self.things.filter(({ id }) => id !== NOTES && id !== TASTE)
  const days = daysOf(rows)
  return (
    <div className="self-rail">
      {made.length > 0 && (
        <nav aria-label="What we’ve made">
          <strong>What we’ve made</strong>
          {made.map(({ id, name, made: at }) => (
            <button key={id} type="button" aria-current={self.open === id} onClick={() => opens(id, true)}>
              {name}
              <small>{dayOf(at)}</small>
            </button>
          ))}
        </nav>
      )}
      {days.length >= DAYS && (
        <nav aria-label="Days">
          <strong>Days</strong>
          {days.map(({ key, label }) => (
            <button key={key} type="button" onClick={() => goesTo(key)}>
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}

interface ChoicesProps {
  box: RefObject<HTMLDivElement | null>
  self: Self
  stage: RefObject<Stage | null>
}
function Choices({ box, self: { choices, picks, up }, stage }: ChoicesProps) {
  const over = (pick: string | undefined) => () => {
    if (picks.length > 0 && up !== (pick ?? null)) set({ up: pick ?? null })
  }
  const press = (choice: Act) => (e: MouseEvent<HTMLButtonElement>) => {
    if (!choice.aside) stage.current?.presses(e.currentTarget)
    answers(choice)
  }
  return (
    <div ref={box} className="self-choices">
      {choices.map((choice, i) => (
        <button
          key={choice.label}
          type="button"
          data-first={(i === 0 && !choice.aside && !choice.equal) || undefined}
          // Over one of the ways it is shown, or over its button, both are seen to be the one.
          data-up={(picks[i] !== undefined && up === picks[i]) || undefined}
          onPointerMove={over(picks[i])}
          onPointerLeave={over(undefined)}
          onClick={press(choice)}
        >
          {choice.label}
        </button>
      ))}
    </div>
  )
}

interface HintsProps {
  box: RefObject<HTMLDivElement | null>
  hints: readonly string[]
  onSay: (words: string) => void
}
function Hints({ box, hints, onSay }: HintsProps) {
  return (
    <div ref={box} className="self-hints">
      {hints.map((words) => (
        <button key={words} type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => onSay(words)}>
          {words}
        </button>
      ))}
    </div>
  )
}

interface TurnProps {
  button: RefObject<HTMLButtonElement | null>
  page: boolean
  /** Something is open: on a phone there is no room for it beside that. */
  open: boolean
  hidden: boolean
}
function Turn({ button, page, open, hidden }: TurnProps) {
  return (
    <button
      ref={button}
      type="button"
      className="self-turn"
      data-back={page || undefined}
      data-over={(open && !page) || undefined}
      hidden={hidden}
      onClick={page ? toNow : readsBack}
    >
      {page ? 'Back to now' : 'Everything we’ve said'}
    </button>
  )
}

/** What is put away and there is no room for; how many they are is known once it is laid out. */
const Rest = ({ spreads: all }: Pick<Self, 'spreads'>) => (
  <button type="button" className="self-rest" onClick={all ? readsBack : spreads} />
)

/** Find is of everything, and goes to what it has found. */
const seenIn = (self: Self, { needsAll, lens }: SelfSpaceProps): Self =>
  needsAll ? { ...self, reads: true, open: null, back: lens?.current?.key ?? self.back } : self

const AT_EASE: ReadonlySet<Mode> = new Set<Mode>(['rest', 'wait', 'listen', 'stopped'])
/** What goes on here, or what the talk says of itself where that isn't as it was asked. Without a word from either, it is said under her. */
const saysOf = (here: HerIs | null, told: HerIs | null): HerIs | null =>
  !here || (told && told.is !== 'rest' && AT_EASE.has(here.is)) ? told : here

/** What is said under her name says it. */
const UNSAID = { is: 'stuck', near: 'here' } as const
/** How it is seen, for the sheet: all of it, something open, and what was written that isn't with her. */
const marksOf = ({ reads, open, picks, spreads: all }: Self, { unsent }: SelfSpaceProps, her: HerIs | null) => ({
  'data-near': her?.near ?? 'here',
  // It is said by her name, and not at the foot of the page too (room-look/goes.css).
  'data-says-link': (her !== null && her.near !== 'here') || undefined,
  'data-page': reads || undefined,
  'data-open': open !== null || undefined,
  'data-spreads': all || undefined,
  'data-picks': picks.length > 0 || undefined,
  'data-unsent': unsent !== null || undefined,
  // It is sent again by her name, and there is one button for it.
  'data-again': unsent?.same || undefined,
})

/** All that was said, and what is said by her name now. */
function useSaid(props: SelfSpaceProps, is: Self, page: boolean) {
  const { rows } = props
  // What didn't get there is in the box, and what was said before isn't what failed: it makes way.
  const only = props.unsent !== null
  const entries = useMemo(
    () => entriesOf(rows, is.live).map((one) => (only ? { ...one, now: false } : one)),
    [rows, is.live, only],
  )
  const begun = is.did.length > 0 || entries.some((one) => one.now && one.who === 'you')
  const talked = useRef(false)
  if (is.talks) talked.current = true
  const told = useTold(props, { begun, talked: talked.current, answered: useAnswered(entries, page) })
  const waits = props.sending !== null || rows.some((row) => row.kind === 'typing')
  const seen = useOfIt(entries, is, waits)
  const more = seen.some((one) => !one.now && one.kind !== 'day')
  return { entries: seen, her: saysOf(is.her, told), more }
}

export function SelfSpace(props: SelfSpaceProps) {
  const { needsAll, notes, rows } = props
  useOwn(props.whose)
  const is = useSelf()
  const self = seenIn(is, props)
  const page = self.reads
  const panel = useNotes(props, is.open)
  const sheet = useTaste(is.taste, is.open)
  const { entries, her, more } = useSaid(props, is, page)
  const { is: mode, near: told } = her ?? UNSAID
  const near = useNear(told)
  useSounds(is, near, mode)
  const { refs, stage, last, lays } = useStage({ self, mode, near, evening: props.evening, hidden: props.hidden })
  const hints = useHints(refs.foot, !AT_REST.has(mode) || is.choices.length > 0)
  const elsewhere = page || self.spreads
  useWheel(refs.root, last, needsAll || !more)
  useKept(refs.root)
  useBrings(refs.root, props)
  useBegins(props, stage)
  useKeys(props.covered || props.hidden || needsAll)
  return (
    <FindLens value={props.lens}>
      <div ref={refs.root} className="self" {...marksOf(self, props, her)} data-typing-scope inert={props.covered}>
        <div ref={refs.tint} className="self-tint" aria-hidden />
        <div ref={refs.glow} className="self-glow" aria-hidden />
        <Talked {...{ props, entries, page }} />
        {/* What she asks comes after what she said, and before all that can be done with what there is. */}
        <HerCard card={refs.her} her={her} did={is.did} works={is.works} />
        <Choices box={refs.choices} self={is} stage={stage} />
        <div className="self-things" />
        <div className="self-tabs" hidden={page}>
          {is.things.map((thing) => (
            <Paper key={thing.id} {...{ thing, stage, lays }} on={thing.id === TASTE ? lookOf(is.taste) : thing.look} />
          ))}
        </div>
        {notes.open && createPortal(props.notesPanel, panel)}
        {is.taste && createPortal(<TasteSheet taste={is.taste} />, sheet)}
        {page && <Rail {...{ self, rows }} />}
        <Beside box={refs.margin} {...{ self, entries }} />
        <canvas ref={refs.orb} className="self-orb" data-her-light aria-hidden />
        <Hints box={refs.hints} hints={hints} onSay={(words) => void props.actions.start(words)} />
        <Rest spreads={self.spreads} />
        <Turn button={refs.back} page={elsewhere} hidden={needsAll || !(elsewhere || more)} open={self.open !== null} />
        <Foot foot={refs.foot} composer={props.composer} {...{ talks: is.talks, muted: is.muted, deaf: is.deaf }} />
      </div>
    </FindLens>
  )
}
