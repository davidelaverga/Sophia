// What a talk with Sophia is made of, the same wherever one talks with her but in the person's own space: at the foot of Home (HomeTalk.tsx) and of a
// project (next/room/InRoom.tsx). What one said, what she says a word after another, what can be answered, and by her name what goes on.
import { useState } from 'react'
import { answers } from '../../self/acts.ts'
import { Comes, Words } from '../../self/Said.tsx'
import type { Act, HerIs, Self } from '../../self/store.ts'
import { isLong, sentenceOf, type Line } from './lines.ts'

const Press = ({ act: { label, run, quiet }, first }: { act: Act; first: boolean }) => (
  <button type="button" data-first={(first && !quiet) || undefined} onClick={run}>
    {label}
  </button>
)

/** By her name, what goes on; why, for whoever asks; and what can be done. */
export function Says({ her }: { her: HerIs }) {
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

/** Written, what she says comes word by word too; what one said is there at once. `last`: said, the last sentence of it stays, and not all of it again. */
export function Said({ line: { who, text, live }, last = false }: { line: Line; last?: boolean }) {
  const at = live && (who === 'sophia' ? sentenceOf(live, last) : { ...live, from: 0 })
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

export function Choices({ choices }: Pick<Self, 'choices'>) {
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
