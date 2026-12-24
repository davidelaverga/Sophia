// The same as the board says of something Sophia makes, on the page (set/MeetingBoard.tsx): to be heard, for the keyboard, and seen on a phone,
// whose board has room for the thing alone. Its presses are the board's.
import type { ReactNode } from 'react'
import type { Doing } from './make-ink.ts'
import { canAdd, canWrite, LIST, lineKey, NEW_LINE, placeKey } from './make-ink.ts'
import { moreOf, pressesOf, saysOf, STEP_WORDS, stepsOf, type Making, type StepIs } from './making.ts'

interface Props {
  made: Making
  doing: Doing
  now: number
  onPress: (key: string) => void
  onOver: (key: string | null) => void
}

const HEARD: Readonly<Record<StepIs, string>> = {
  done: 'done',
  now: 'under way',
  next: 'to come',
  broke: 'stopped here',
  left: 'was here',
}

function Steps({ made }: { made: Making }) {
  return (
    <ol className="made-steps" aria-label="Steps">
      {stepsOf(made).map(({ step, is }) => (
        <li key={step} data-is={is} aria-current={is === 'now' ? 'step' : undefined}>
          {STEP_WORDS[step]}
          <span className="sr-only">{`, ${HEARD[is]}`}</span>
        </li>
      ))}
    </ol>
  )
}

type Press = (key: string, words: string, first?: boolean) => ReactNode

/** What was asked, each line pressed to change it, for as long as it isn't made. */
const Asked = ({ made, press }: { made: Making; press: Press }) =>
  canWrite(made) ? (
    <ul aria-label="What was asked">
      {made.lines.map((line) => (
        <li key={line.id}>{press(lineKey(line.id), line.text)}</li>
      ))}
      {canAdd(made) && <li>{press(lineKey(NEW_LINE), 'Add a line')}</li>}
    </ul>
  ) : null

export function OnPage({ made, doing, now, onPress, onOver }: Props) {
  const says = saysOf(made, now)
  const more = moreOf(made, now)
  const press: Press = (key, words, first = false) => (
    <button
      type="button"
      className={first ? 'made-first' : undefined}
      onClick={() => onPress(key)}
      onFocus={() => onOver(key)}
      onBlur={() => onOver(null)}
    >
      {words}
    </button>
  )
  const parts = made.standing === 'ready' && doing.is === 'picks' ? (made.places ?? []) : []
  return (
    <section
      className="board-said made-said"
      aria-label={made.title}
      data-made={made.standing}
      data-doing={doing.is}
      data-asking
    >
      <div className="made-head">
        {press(LIST, 'Back')}
        {made.simulated && <small>Simulated</small>}
      </div>
      <h2>{parts.length > 0 ? 'Which part should change?' : made.title}</h2>
      <p role="status" data-tone={says.tone}>
        {says.is}
      </p>
      {more && <p className="made-more">{more}</p>}
      <Steps made={made} />
      <Asked {...{ made, press }} />
      <div className="made-presses" role="group" aria-label="What you can do">
        {doing.is === 'rests' || doing.is === 'writes'
          ? pressesOf(made).map(({ act, label, first }) => <span key={act}>{press(act, label, first)}</span>)
          : press('rest', 'Done', true)}
      </div>
      {parts.length > 0 && (
        <ul className="made-parts" aria-label="Which part">
          {parts.map((part) => (
            <li key={part.id}>{press(placeKey(part.id), part.label)}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
