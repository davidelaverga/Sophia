// The same as the board says of something Sophia makes, on the page (set/MeetingBoard.tsx): to be heard, for the keyboard, and seen on a phone,
// whose board has room for the thing alone. Its presses are the board's. Once the thing is used it has the board to itself: what it is, where in
// it one is and the way back are under it, seen by all.
import type { ReactNode } from 'react'
import type { Known } from '../set/knows.ts'
import { commentKey, tickKey } from './doing.ts'
import { canAdd, canWrite, leafKey, LIST, lineKey, NEW_LINE, placeKey, spreadOf, turnsTo, versionKey } from './doing.ts'
import type { Doing } from './doing.ts'
import { choices, toldOf } from './make-ink.ts'
import { stepsOf, stepWord, type Making, type Place, type StepIs } from './making.ts'
import './on-page.css'

interface Props {
  made: Making
  doing: Doing
  now: number
  others: readonly Known[]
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
          {stepWord(made, step)}
          <span className="sr-only">{`, ${HEARD[is]}`}</span>
        </li>
      ))}
    </ol>
  )
}

type Press = (
  key: string,
  words: ReactNode,
  is?: { first?: boolean; off?: boolean; says?: string; here?: boolean },
) => ReactNode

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

/** The versions there are, each a press away. */
function Versions({ made: { past, version, standing }, doing, press }: { made: Making; doing: Doing; press: Press }) {
  if (past.length === 0 || version === null || standing !== 'ready') return null
  const at = doing.is === 'past' ? doing.version : version
  return (
    <div className="made-versions" role="group" aria-label="Versions">
      <span>Versions</span>
      {[...past.map((p) => p.version), version].map((n) => (
        <span key={n}>{press(versionKey(n), String(n), { says: `Version ${String(n)}`, here: n === at })}</span>
      ))}
    </div>
  )
}

/** Where in it one is, with the way on from there and back. */
function Turning({ made, doing, press }: { made: Making; doing: Doing; press: Press }) {
  const all = made.leaves ?? []
  // At rest all of its screens are on the board, and only two of the pages of a report.
  if (all.length < 2 || made.standing !== 'ready' || (made.kind === 'prototype' && doing.is !== 'uses')) return null
  const { back, on } = turnsTo(made, doing.leaf)
  const book = made.kind === 'report'
  const [first, last] = [spreadOf(doing.leaf) + 1, Math.min(all.length, spreadOf(doing.leaf) + 2)]
  const many = String(all.length)
  const said = (nth: number) => `${String(nth + 1)} of ${many}: ${all[nth]?.label ?? ''}`
  const words = book ? `Pages ${String(first)}–${String(last)} of ${many}` : said(doing.leaf)
  const what = book ? 'pages' : 'screen'
  return (
    <div className="made-turns" role="group" aria-label={book ? 'Pages' : 'Screens'}>
      {press(leafKey(back ?? doing.leaf), '‹', { off: back === null, says: `The ${what} before` })}
      <span className="made-at">
        <span aria-live="polite">{words}</span>
        {/* As wide as the widest of them is: what is pressed stays where it is. */}
        {!book && all.map(({ id }, nth) => <i key={id} aria-hidden data-says={said(nth)} />)}
      </span>
      {press(leafKey(on ?? doing.leaf), '›', { off: on === null, says: `The next ${what}` })}
    </div>
  )
}

/** What else she makes for the project, a press away. */
const Others = ({ others, press }: { others: readonly Known[]; press: Press }) =>
  others.length > 0 ? (
    <ul className="made-others" aria-label="What else she makes">
      {others.map(({ key, text, says }) => (
        <li key={key}>
          {press(
            key,
            <>
              {text} <em>{says}</em>
            </>,
          )}
        </li>
      ))}
    </ul>
  ) : null

/** What was asked, a line each, to be ticked by whoever approves it. */
const Ticks = ({ made, doing, press }: { made: Making; doing: Doing; press: Press }) =>
  doing.is === 'checks' ? (
    <ul className="made-ticks" aria-label="What was asked for">
      {made.lines.map(({ id, text }) => (
        <li key={id}>{press(tickKey(id), text, { here: doing.ticked.includes(id) })}</li>
      ))}
    </ul>
  ) : null

/** What people said of it, and only that: a press has the part it is of there, with their words. */
function Comments({ made, press }: { made: Making; press: Press }) {
  const all = made.notes.filter((n) => n.kind === 'comment' && n.on === made.version)
  return all.length > 0 ? (
    <ul className="made-comments" aria-label="Comments">
      {all.map(({ id, who, text }) => (
        <li key={id}>
          {press(
            commentKey(id),
            <>
              <b>{who}</b> {text}
            </>,
          )}
        </li>
      ))}
    </ul>
  ) : null
}

const Parts = ({ parts, press }: { parts: readonly Place[]; press: Press }) =>
  parts.length > 0 ? (
    <ul className="made-parts" aria-label="Which part">
      {parts.map((part) => (
        <li key={part.id}>{press(placeKey(part.id), part.label)}</li>
      ))}
    </ul>
  ) : null

/** What is pressed there; at the keyboard it is lit on the board too. */
const pressing =
  (onPress: Props['onPress'], onOver: Props['onOver']): Press =>
  (key, words, { first = false, off = false, says, here } = {}) => (
    <button
      type="button"
      className={first ? 'made-first' : undefined}
      disabled={off}
      aria-label={says}
      aria-pressed={here}
      onClick={() => onPress(key)}
      onFocus={() => onOver(key)}
      onBlur={() => onOver(null)}
    >
      {words}
    </button>
  )

/** What it is; on a phone, what there is to pick, while one does; and used, an invented one is called that there too. */
const Title = ({ made, doing }: { made: Making; doing: Doing }) => (
  <h2>
    {doing.is === 'picks' && made.standing === 'ready' ? 'Which part is it about?' : made.title}
    {doing.is === 'uses' && made.simulated && <small> Simulated</small>}
  </h2>
)

export function OnPage({ made, doing, now, others, onPress, onOver }: Props) {
  const says = toldOf(made, doing, now)
  const press = pressing(onPress, onOver)
  const parts = made.standing === 'ready' && doing.is === 'picks' ? (made.places ?? []) : []
  return (
    <section
      className="board-said made-said"
      aria-label={made.title}
      data-made={made.standing}
      data-kind={made.kind}
      data-doing={doing.is}
      data-asking
    >
      <div className="made-head">
        {press(LIST, 'Back')}
        {made.simulated && <small>Simulated</small>}
      </div>
      <Title {...{ made, doing }} />
      <p role="status" data-tone={says.tone}>
        {says.is}
      </p>
      {says.more && <p className="made-more">{says.more}</p>}
      <Steps made={made} />
      <Asked {...{ made, press }} />
      {doing.is !== 'picks' && doing.is !== 'checks' && <Turning {...{ made, doing, press }} />}
      <div className="made-presses" role="group" aria-label="What you can do">
        {choices(made, doing).map(({ act, label, first }) => (
          <span key={act}>{press(act, label, { first })}</span>
        ))}
      </div>
      {doing.is !== 'picks' && doing.is !== 'uses' && <Versions {...{ made, doing, press }} />}
      {doing.is === 'rests' && <Others {...{ others, press }} />}
      {doing.is === 'rests' && <Comments {...{ made, press }} />}
      <Ticks {...{ made, doing, press }} />
      <Parts {...{ parts, press }} />
    </section>
  )
}
