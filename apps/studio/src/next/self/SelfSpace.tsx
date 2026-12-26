// The person's own space, face to face with Sophia (docs/plans/personal-face-to-face.md): what there is to see and to press. Where each piece
// stands and how it goes there is the stage's (use-stage.ts); what is served, its words and its writes are the personal space's own.
import { useMemo, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { daysOf, type Row } from '../../features/personal/conversation-view.ts'
import { FindLens } from '../../features/personal/Find.tsx'
import { useOnline } from '../../features/personal/online.ts'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import { answers, goesTo, opens, readsBack, toNow } from './acts.ts'
import { Beside } from './Beside.tsx'
import { Foot } from './Foot.tsx'
import { HerCard } from './HerCard.tsx'
import { NOTES } from './notes.ts'
import { Paper } from './Paper.tsx'
import { entriesOf, type Entry } from './said.ts'
import { useSelf, type Act, type Self } from './store.ts'
import { Talked } from './Talked.tsx'
import { AT_REST, lineOf, modeOf, useAnswered, useBegins, useHints, useNotes, useOwn } from './use-self.ts'
import { useKeys } from './use-keys.ts'
import { useStage } from './use-stage.ts'
import { useWheel } from './use-wheel.ts'
import '../theme/self.css'
import './things/things.css'
import './self.css'

const dayOf = (when: Date) =>
  when.toDateString() === new Date().toDateString()
    ? 'Today'
    : when.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
/** From so many on, they are gone to by their name too. */
const DAYS = 4

/** What was made, and the days there were, to go to by their name. */
function Rail({ self, rows }: { self: Self; rows: readonly Row[] }) {
  const made = self.things.filter((one) => one.id !== NOTES)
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

function Choices({ box, choices }: { box: RefObject<HTMLDivElement | null>; choices: readonly Act[] }) {
  return (
    <div ref={box} className="self-choices">
      {choices.map((choice, i) => (
        <button key={choice.label} type="button" data-first={i === 0 || undefined} onClick={() => answers(choice)}>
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

/** Find is of everything, and goes to what it has found. */
const seenIn = (self: Self, { needsAll, lens }: SelfSpaceProps): Self =>
  needsAll ? { ...self, reads: true, open: null, back: lens?.current?.key ?? self.back } : self
const hasMore = (entries: readonly Entry[]) => entries.some((one) => !one.now && one.kind !== 'day')

export function SelfSpace(props: SelfSpaceProps) {
  const { needsAll, notes, rows } = props
  useOwn(props.whose)
  const is = useSelf()
  const self = seenIn(is, props)
  const page = self.reads
  const panel = useNotes(props, is.open)
  const entries = useMemo(() => entriesOf(rows, is.live), [rows, is.live])
  const begun = is.did.length > 0 || entries.some((one) => one.now && one.who === 'you')
  const online = useOnline()
  const line = lineOf(props, { online, begun, answered: useAnswered(entries, page) })
  const mode = modeOf(is, props, { line, online })
  const { refs, stage, last, lays } = useStage({ self, mode, evening: props.evening, hidden: props.hidden })
  const hints = useHints(refs.foot, !AT_REST.has(mode) || is.choices.length > 0)
  useWheel(refs.root, last, needsAll || !hasMore(entries))
  useBegins(props, stage)
  useKeys(props.covered || props.hidden || needsAll)
  return (
    <FindLens value={props.lens}>
      <div
        ref={refs.root}
        className="self"
        data-page={page || undefined}
        data-open={self.open !== null || undefined}
        data-typing-scope
        inert={props.covered}
      >
        <div ref={refs.tint} className="self-tint" aria-hidden />
        <div ref={refs.glow} className="self-glow" aria-hidden />
        <Talked {...{ props, entries, page }} />
        <div className="self-things" />
        <div className="self-tabs" hidden={page}>
          {is.things.map((thing) => (
            <Paper key={thing.id} {...{ thing, stage, lays }} />
          ))}
        </div>
        {notes.open && createPortal(props.notesPanel, panel)}
        {page && <Rail {...{ self, rows }} />}
        <Beside box={refs.margin} {...{ self, entries, page }} />
        <canvas ref={refs.orb} className="self-orb" aria-hidden />
        <HerCard card={refs.her} her={is.her} line={line} did={is.did} />
        <Choices box={refs.choices} choices={is.choices} />
        <Hints box={refs.hints} hints={hints} onSay={(words) => void props.actions.start(words)} />
        <Turn
          button={refs.back}
          page={page}
          hidden={needsAll || (!page && !hasMore(entries))}
          open={self.open !== null}
        />
        <Foot foot={refs.foot} composer={props.composer} talks={is.talks} muted={is.muted} />
      </div>
    </FindLens>
  )
}
