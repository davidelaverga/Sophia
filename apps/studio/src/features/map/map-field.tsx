// The map's one field (docs/plans/project-map.md): what is typed finds things on the map as it is typed, each lighting
// where it stands; a question goes to Sophia. It says which of the two Enter will do, and the other is one key away.
import { useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { Icon } from '@sophia/ui'
import type { ApiError } from '../../api/client.ts'
import { asks, type Found } from './find.ts'

const MOST_FOUND = 5

export type AskState =
  | { status: 'idle' | 'sending' | 'done' }
  | { status: 'unknown'; args: { question: string } }
  | { status: 'rejected'; args: { question: string }; error: ApiError }

/** Why the question in the field didn't go; null once its words change, for they are another question. */
function failureOf(asking: AskState, words: string): string | null {
  if (!('args' in asking) || asking.args.question !== words.trim()) return null
  return asking.status === 'rejected'
    ? `Nothing was asked. ${asking.error.message}`
    : 'Sophia didn’t answer, so it isn’t known whether she took it.'
}

interface Props {
  words: string
  onWords: (words: string) => void
  found: readonly Found[]
  onOpen: (found: Found) => void
  /** Absent for whoever may only read the project. */
  onAsk?: ((question: string) => void) | undefined
  /** The goal a question would be asked about; null asks about the project. */
  about: string | null
  asking: AskState
  field: RefObject<HTMLInputElement | null>
}

type Choice = { kind: 'found'; found: Found } | { kind: 'ask' }

const choicesOf = (words: string, found: readonly Found[], canAsk: boolean): Choice[] => {
  if (words.trim() === '') return []
  const here = found.slice(0, MOST_FOUND).map((f): Choice => ({ kind: 'found', found: f }))
  return canAsk && words.trim().length > 2 ? [...here, { kind: 'ask' }] : here
}

/** The one Enter takes first: the question when the words ask something, else what they found best. */
const firstOf = (choices: readonly Choice[], words: string) => {
  const ask = choices.findIndex((c) => c.kind === 'ask')
  return ask >= 0 && (asks(words) || choices.length === 1) ? ask : 0
}

/** The choice under the arrow keys, back to the first one whenever the words change. */
function useChoice(choices: readonly Choice[], words: string) {
  const [at, setAt] = useState<{ words: string; index: number } | null>(null)
  const index = at?.words === words ? Math.min(at.index, choices.length - 1) : firstOf(choices, words)
  const move = (by: number) =>
    choices.length > 0 && setAt({ words, index: (index + by + choices.length) % choices.length })
  return { index, chosen: choices[index], move, point: (i: number) => setAt({ words, index: i }) }
}

export function MapField(props: Props) {
  const { words, onWords, found, onOpen, onAsk, about, asking, field } = props
  const list = useId()
  const [away, setAway] = useState(true)
  const sending = asking.status === 'sending'
  const choices = away || sending ? [] : choicesOf(words, found, !!onAsk)
  const { index, chosen, move, point } = useChoice(choices, words)
  const failure = onAsk ? failureOf(asking, words) : null
  const take = (c: Choice | undefined) => {
    if (c?.kind === 'found') onOpen(c.found)
    if (c?.kind === 'ask') onAsk?.(words.trim())
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') move(e.key === 'ArrowDown' ? 1 : -1)
    else if (e.key === 'Escape' && words !== '') onWords('')
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  const box = useRef<HTMLFormElement>(null)
  return (
    <form
      ref={box}
      className="map-field"
      role="search"
      data-own
      data-open={words !== '' || undefined}
      onSubmit={(e) => {
        e.preventDefault()
        if (!sending) take(chosen)
      }}
      onFocus={() => setAway(false)}
      onBlur={(e) => !box.current?.contains(e.relatedTarget) && setAway(true)}
    >
      <Choices {...{ list, choices, index, words, about, point, take }} shown={choices.length > 0 && !failure} />
      <div className="map-field-box">
        <Icon name={chosen?.kind === 'ask' ? 'sophia' : 'search'} />
        <span className="map-field-words">
          <input
            ref={field}
            type="text"
            role="combobox"
            aria-expanded={choices.length > 0 && !failure}
            aria-controls={list}
            aria-activedescendant={choices.length > 0 ? `${list}-${String(index)}` : undefined}
            aria-label={onAsk ? 'Find something on the map, or ask Sophia' : 'Find something on the map'}
            placeholder={onAsk ? 'Find, or ask Sophia' : 'Find on the map'}
            autoComplete="off"
            value={words}
            readOnly={sending}
            onChange={(e) => onWords(e.target.value)}
            onKeyDown={onKey}
          />
        </span>
        <Go chosen={chosen} sending={sending} />
      </div>
      <AskSaid why={failure} retry={() => onAsk?.(words.trim())} />
    </form>
  )
}

/** The press at the field's end says what Enter does: its words change with the choice. */
function Go({ chosen, sending }: { chosen: Choice | undefined; sending: boolean }) {
  if (sending)
    return (
      <span className="map-field-go" data-sending role="status">
        Asking Sophia…
      </span>
    )
  if (!chosen) return null
  return (
    <button type="submit" className="map-field-go">
      {chosen.kind === 'ask' ? 'Ask Sophia' : 'Go to it'}
      <kbd aria-hidden>↵</kbd>
    </button>
  )
}

interface ChoicesProps {
  list: string
  choices: readonly Choice[]
  index: number
  words: string
  about: string | null
  point: (i: number) => void
  take: (c: Choice) => void
  /** Put away while why a question didn't go is said in their place. */
  shown: boolean
}

function Choices({ list, choices, index, words, about, point, take, shown }: ChoicesProps) {
  return (
    <ul className="map-found" id={list} role="listbox" aria-label="Found on the map" data-shown={shown}>
      {choices.map((c, i) => (
        <li
          key={c.kind === 'ask' ? 'ask' : c.found.key}
          id={`${list}-${String(i)}`}
          role="option"
          aria-selected={i === index}
          data-kind={c.kind}
          onPointerMove={() => i !== index && point(i)}
          // The press comes before the field loses the focus, which would take the list away from under it.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => take(c)}
        >
          {c.kind === 'ask' ? (
            <>
              <span className="map-found-title">{words.trim()}</span>
              <span className="map-found-where">{`Ask Sophia about ${about ?? 'the project'}`}</span>
            </>
          ) : (
            <>
              <span className="map-found-title">{c.found.title}</span>
              <span className="map-found-where">{c.found.where}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Why a question didn't go, with the way to send it again; the words stay in the field. */
function AskSaid({ why, retry }: { why: string | null; retry: () => void }) {
  if (!why) return null
  return (
    <p className="map-field-said" role="alert">
      {why}{' '}
      <button type="button" className="text-button" onClick={retry}>
        Try again
      </button>
    </p>
  )
}
