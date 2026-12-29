// The map's one field (docs/plans/project-map.md), at the head of the column where everything read beside the map is: at
// rest a line, and as words are typed it opens under itself with what they find and the question they could be. Nothing of
// it lies over the model, which moves aside.
import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { asks, type Found } from './find.ts'
import { haveField, useSpeaks, type Speaks } from './hers.ts'
import { failureOf, type AskState } from './use-ask.ts'
import type { Choice, Seek } from './use-seek.ts'

interface Props {
  seek: Seek
  onOpen: (found: Found) => void
  /** Absent for whoever may only read the project. */
  onAsk?: ((question: string) => void) | undefined
  /** It is asked in the room's chat, and not from here. */
  inRoom: boolean
  /** What is looked in is all of their projects. */
  inAll: boolean
  /** The goal a question would be asked about; null asks about the project. */
  about: string | null
  asking: AskState
  field: RefObject<HTMLInputElement | null>
}

/** What it is called, by what can be done in it. */
function namesOf(canAsk: boolean, inAll: boolean) {
  if (canAsk) return { 'aria-label': 'Find something on the map, or ask Sophia', placeholder: 'Find, or ask Sophia' }
  if (inAll) return { 'aria-label': 'Find something in all projects', placeholder: 'Find in all projects' }
  return { 'aria-label': 'Find something on the map', placeholder: 'Find on the map' }
}

export function MapField({ seek, onOpen, onAsk, inRoom, about, asking, field, inAll }: Props) {
  const { words, onWords, choices, index, move } = seek
  const list = useId()
  useHeard(onWords, field)
  const sending = asking.status === 'sending'
  const failure = onAsk ? failureOf(asking, words) : null
  const open = words.trim() !== ''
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
  const listed = open && !failure && choices.length > 0
  return (
    <form
      className="map-field"
      role="search"
      data-own
      data-open={open || undefined}
      onSubmit={(e) => {
        e.preventDefault()
        if (!sending) take(choices[index])
      }}
    >
      <div className="map-field-box">
        <Sign asks={onAsk !== undefined} />
        <input
          ref={field}
          type="text"
          role="combobox"
          aria-expanded={listed}
          aria-controls={list}
          aria-activedescendant={listed ? `${list}-${String(index)}` : undefined}
          {...namesOf(onAsk !== undefined, inAll)}
          autoComplete="off"
          value={words}
          readOnly={sending}
          onChange={(e) => onWords(e.target.value)}
          onKeyDown={onKey}
        />
        <End {...{ words, sending }} asks={onAsk !== undefined} clear={() => (onWords(''), field.current?.focus())} />
      </div>
      {open && (
        <div className="map-offers">
          {failure ? (
            <AskSaid why={failure} retry={() => onAsk?.(words.trim())} />
          ) : (
            <Offers {...{ list, seek, about, take, sending, inRoom }} />
          )}
        </div>
      )}
    </form>
  )
}

/** What it is; a phone's bar has room for no more, and in use it says the rest. */
const Sign = ({ asks: canAsk }: { asks: boolean }) => (
  <>
    <Icon name="search" />
    <span className="map-field-short" aria-hidden>
      {canAsk ? 'Ask' : 'Find'}
    </span>
  </>
)

/** What was heard, and is still to be sent, is in it. */
function useHeard(onWords: (words: string) => void, field: Props['field']) {
  const latest = useRef(onWords)
  useEffect(() => {
    latest.current = onWords
  })
  useEffect(
    () =>
      haveField((words) => {
        // Only called to, what is in it stays.
        if (words !== '') latest.current(words)
        field.current?.focus()
      }),
    [field],
  )
}

/** To say it instead. */
const Speak = ({ label, on, run }: Speaks) => (
  <button
    type="button"
    className="map-field-clear map-field-speak has-tip"
    aria-label={label}
    aria-pressed={on}
    onClick={run}
  >
    <Icon name={on ? 'stop' : 'mic'} size={16} />
    <Tip label={label} side="top" align="end" />
  </button>
)

interface EndProps {
  words: string
  sending: boolean
  asks: boolean
  clear: () => void
}
/** At the field's end: to say it instead, and the key that brings one here; or the way to empty it. */
function End({ words, sending, asks: canAsk, clear }: EndProps) {
  const speaks = useSpeaks()
  if (words === '')
    return (
      <>
        {canAsk && speaks && <Speak {...speaks} />}
        <kbd aria-hidden>/</kbd>
      </>
    )
  if (sending) return null
  return (
    <button type="button" className="map-field-clear" aria-label="Clear" onClick={clear}>
      <Icon name="close" size={14} />
    </button>
  )
}

interface OffersProps {
  list: string
  seek: Seek
  about: string | null
  take: (c: Choice) => void
  sending: boolean
  inRoom: boolean
}

/** What the words find and the question they could be; once it is being asked, only the question. */
function Offers({ list, seek, about, take, sending, inRoom }: OffersProps) {
  const { words, choices, index, pick } = seek
  const rows = useRef<HTMLUListElement>(null)
  useEffect(() => {
    rows.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])
  // A question has its answer in asking it: that nothing on the map says it is no news.
  const askable = asks(words) && choices.length > 0
  const none = words.trim().length > 1 && !askable && !choices.some((c) => c.kind === 'found')
  return (
    <>
      {none && !sending && <p className="map-offers-none">{`Nothing matches “${words.trim()}”`}</p>}
      <ul id={list} ref={rows} role="listbox" aria-label="Found on the map">
        {choices.map((c, i) =>
          sending && c.kind === 'found' ? null : (
            <li
              key={c.kind === 'ask' ? 'ask' : c.found.key}
              id={`${list}-${String(i)}`}
              role="option"
              aria-selected={i === index}
              data-kind={c.kind}
              onPointerMove={() => i !== index && pick(i)}
              // The field keeps the focus, so the arrows go on from the row that was pointed at.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => !sending && take(c)}
            >
              {c.kind === 'ask' ? <Ask {...{ words, about, sending, inRoom }} /> : <Hit found={c.found} />}
              {!sending && <kbd aria-hidden>↵</kbd>}
            </li>
          ),
        )}
      </ul>
    </>
  )
}

/** Something found, with the mark it has on the model. */
function Hit({ found }: { found: Found }) {
  const { piece } = found
  return (
    <>
      <span className="piece-mark" data-kind={piece?.kind ?? 'goal'} data-standing={piece?.standing} />
      <span className="map-offer-words">
        <b>{found.title}</b>
        {found.where}
      </span>
    </>
  )
}

function Ask({ words, about, sending, inRoom }: Pick<OffersProps, 'about' | 'sending' | 'inRoom'> & { words: string }) {
  return (
    <>
      <span className="map-offer-sophia" data-sending={sending || undefined}>
        <Icon name="sophia" size={15} />
      </span>
      <span className="map-offer-words" role={sending ? 'status' : undefined}>
        <b>{words.trim()}</b>
        {sending
          ? 'Asking Sophia…'
          : inRoom
            ? 'Ask Sophia in the room’s chat'
            : `Ask Sophia about ${about ?? 'the project'}`}
      </span>
    </>
  )
}

/** Why a question didn't go, with the way to send it again; the words stay in the field. */
function AskSaid({ why, retry }: { why: string; retry: () => void }) {
  return (
    <p className="map-field-said" role="alert">
      {why}{' '}
      <button type="button" className="text-button" onClick={retry}>
        Try again
      </button>
    </p>
  )
}
