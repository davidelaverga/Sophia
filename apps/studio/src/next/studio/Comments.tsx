// The comment column of the Studio loop (VP-08): every pin as a PinNote, said to be on the version it was made on, the
// form that pins a new one, and the press that asks for a new version from them.
import { useId } from 'react'
import { PinNote } from '../surface/components/PinNote.tsx'
import { elementName, type ElementBox } from './elements.ts'
import { PIN_WORDS_MOST, pinWordsAllowed, placeWords, STALE_NOTE, type Numbered } from './pins.ts'
import { ELEMENTS_NOTE, NO_PINS_TO_ASK, NOT_KEPT, SIMULATED } from './words.ts'

export interface Draft {
  elementId: string | null
  words: string
}

interface ListProps {
  pins: readonly Numbered[]
  boxes: readonly ElementBox[]
  /** B1, B2: the name of the version a pin was made on, or null when that version is no longer here. */
  labelFor: (versionId: string) => string | null
}

export function PinList({ pins, boxes, labelFor }: ListProps) {
  if (pins.length === 0) return <p className="vt-note">No comments yet.</p>
  return (
    <ol className="vt-pins">
      {pins.map(({ pin, index, place }) => (
        <li key={pin.id} className="vt-pin" data-place={place} data-pin={index}>
          <PinNote
            index={index}
            text={pin.words}
            author={pin.author}
            versionLabel={placeWords(place, labelFor(pin.versionId) ?? 'a version no longer here')}
            resolved={false}
          />
          {place === 'here' && <p className="vt-where">Pinned to {elementName(boxes, pin.elementId)}</p>}
          {place === 'stale' && <p className="vt-where vt-stale">{STALE_NOTE}</p>}
        </li>
      ))}
    </ol>
  )
}

interface FormProps {
  boxes: readonly ElementBox[]
  draft: Draft | null
  onDraft: (draft: Draft | null) => void
  onPin: () => void
  sending: boolean
  /** A comment was sent and no reply came: it can go again, as itself. */
  pending: boolean
  again: () => Promise<void>
  note: string | null
  /** Why nothing can be pinned to this version, in words; null where something can, or while the map is read. */
  noMap: string | null
  label: string
}

function Placing({ boxes, draft, onDraft, onPin, sending, label }: FormProps & { draft: Draft }) {
  const wordsId = useId()
  const ready = draft.elementId !== null && pinWordsAllowed(draft.words) && !sending
  return (
    <form
      className="vt-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (ready) onPin()
      }}
    >
      <fieldset className="vt-about">
        <legend>What on {label} is it about? Choose here or in the preview.</legend>
        {boxes.map((box) => (
          <button
            key={box.id}
            type="button"
            className="vt-chip"
            aria-pressed={draft.elementId === box.id}
            onClick={() => onDraft({ ...draft, elementId: box.id })}
          >
            {box.label}
          </button>
        ))}
      </fieldset>
      <label htmlFor={wordsId}>Your comment</label>
      <textarea
        id={wordsId}
        className="vt-words"
        rows={3}
        maxLength={PIN_WORDS_MOST}
        value={draft.words}
        onChange={(event) => onDraft({ ...draft, words: event.target.value })}
      />
      <div className="vt-row">
        <button type="submit" className="vn-pill" data-kind="primary" aria-disabled={!ready}>
          {sending ? 'Pinning…' : 'Pin comment'}
        </button>
        <button type="button" className="vn-pill" onClick={() => onDraft(null)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

export function CommentForm(props: FormProps) {
  const { boxes, draft, onDraft, note, noMap, pending, again, sending } = props
  return (
    <div className="vt-new">
      {draft ? (
        <Placing {...props} draft={draft} />
      ) : (
        <button
          type="button"
          className="vn-pill"
          data-kind="primary"
          aria-disabled={boxes.length === 0}
          onClick={() => boxes.length > 0 && onDraft({ elementId: null, words: '' })}
        >
          Pin a comment
        </button>
      )}
      {noMap && (
        <p className="vt-note" role="status" data-no-map>
          {noMap}
        </p>
      )}
      {note && (
        <p className="vt-note" role="status" data-comment-note>
          {note}
        </p>
      )}
      {pending && !draft && (
        <button type="button" className="vn-pill" aria-disabled={sending} onClick={() => !sending && void again()}>
          Send that comment again
        </button>
      )}
    </div>
  )
}

interface AskProps {
  /** How many comments the new version would be asked from: those on the version on screen, in this render. */
  count: number
  label: string
  asking: boolean
  onAsk: () => void
  /** What the last press came to, in words; null before any. */
  result: string | null
}

export function Regenerate({ count, label, asking, onAsk, result }: AskProps) {
  const noteId = useId()
  return (
    <div className="vt-ask">
      <button
        type="button"
        className="vn-pill"
        aria-disabled={count === 0 || asking}
        aria-describedby={noteId}
        onClick={() => count > 0 && !asking && onAsk()}
      >
        {asking ? 'Asking…' : 'Regenerate'}
      </button>
      <p id={noteId} className="vt-note">
        {count === 0
          ? NO_PINS_TO_ASK
          : `A new version from the ${count === 1 ? 'comment' : `${String(count)} comments`} on ${label}. ${label} stays.`}
      </p>
      {result && (
        <p className="vt-result" role="status" data-regenerate>
          <span className="vt-tag">{SIMULATED}</span> {result}
        </p>
      )}
    </div>
  )
}

/** `mapped`: where each comment is pinned comes from a recorded map. Without one nothing is simulated: nothing can be pinned, and that is said. */
export function CommentsHead({ kept, mapped }: { kept: boolean; mapped: boolean }) {
  return (
    <>
      <h2 className="vt-head">Comments {mapped && <span className="vt-tag">{SIMULATED}</span>}</h2>
      {mapped && <p className="vt-note">{ELEMENTS_NOTE}</p>}
      {!kept && (
        <p className="vt-note" role="status">
          {NOT_KEPT}
        </p>
      )}
    </>
  )
}
