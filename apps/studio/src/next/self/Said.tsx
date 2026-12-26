// One thing that was said in the person's own space, or a day's name, or what goes with it: its own piece of the stage, the same wherever it
// goes (stage.ts). What is served has its own rows (Conversation.tsx), with all they say and offer.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fixed } from './acts.ts'
import { directorNow } from './director.ts'
import type { Entry } from './said.ts'
import { now as selfNow, type Live } from './store.ts'

/** Longer than that, what she says is read, and not said large. */
const LONG = 170
export const isLong = (text: string): boolean => text.length > LONG || text.includes('\n')
/** What she writes with marks, or in parts, has rows that know them. */
const isPlain = (text: string) => !/[*_`#[\]\n|]/u.test(text)

function Words({ words, shown }: { words: readonly string[]; shown: number }) {
  return (
    <p>
      {words.map((word, i) => (
        // Told apart by their place: the same word is said more than once.
        <span key={i}>
          {i > 0 && ' '}
          <span className={`self-w${i < shown ? ' on' : ''}`}>{word}</span>
        </span>
      ))}
    </p>
  )
}

/** What she just answered in writing comes a word after another, by the sheet alone. */
function Comes({ text }: { text: string }) {
  return (
    <p className="self-comes">
      {text.split(' ').map((word, i) => (
        <span key={i}>
          {i > 0 && ' '}
          <span className="self-w" style={{ ['--nth' as string]: i }}>
            {word}
          </span>
        </span>
      ))}
    </p>
  )
}

interface Props {
  entry: Entry
  /** It came while one was here. */
  fresh: boolean
  /** Seen among everything that was said. */
  page: boolean
  /** It was heard wrong, and is being put right. */
  fixing: boolean
  row: ReactNode
}
function within({ entry, page, fixing, row }: Props, comes: boolean): ReactNode {
  const { live, kind, who, text } = entry
  if (live) return <Spoken live={live} fixing={fixing} />
  if (entry.row?.kind === 'day') return <Day label={entry.row.label} note={entry.row.note} />
  // Now it is only said; with everything it has what a row offers: a note of it, a copy, its hour.
  if (kind !== 'said' || page || !isPlain(text)) return row
  return comes && who === 'sophia' ? <Comes text={text} /> : <p>{text}</p>
}
const Day = ({ label, note }: { label: string; note: string | null }) => (
  <h3>
    {label}
    {note && <span>, {note}</span>}
  </h3>
)
const Spoken = ({ live, fixing }: { live: Live; fixing: boolean }) =>
  fixing ? <Fix live={live} /> : <Words words={live.words} shown={live.shown} />

/** What she heard, to be put right where it is: Enter, or going elsewhere, and she has it as it is then; Esc, as it was. */
function Fix({ live }: { live: Live }) {
  const box = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.focus()
    // At its end, and not over all of it: a key pressed changes a word, and doesn't take them all.
    window.getSelection()?.selectAllChildren(el)
    window.getSelection()?.collapseToEnd()
  }, [])
  const ends = (text: string) => {
    if (selfNow().fixing !== live.key) return
    fixed(live.key, text)
    directorNow()?.corrected(live.key)
  }
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape' && box.current) box.current.textContent = live.words.join(' ')
    box.current?.blur()
  }
  return (
    <p
      ref={box}
      className="self-fix"
      role="textbox"
      aria-label="What you said, to put right"
      tabIndex={0}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      onKeyDown={key}
      onBlur={(e) => ends(e.currentTarget.textContent)}
    >
      {live.words.join(' ')}
    </p>
  )
}

export function Said(props: Props) {
  const { entry, page } = props
  const [comes] = useState(props.fresh)
  const { key, kind, who, now, text, at } = entry
  const seen = kind === 'said' && !page
  return (
    <div
      className="self-said"
      data-key={key}
      data-turn={entry.row?.kind === 'turn' ? entry.row.turn?.id : undefined}
      data-kind={kind}
      data-who={who ?? undefined}
      data-now={now || undefined}
      data-long={isLong(text) || undefined}
      data-at={at}
    >
      {seen && who && <span className="sr-only">{who === 'you' ? 'You: ' : 'Sophia: '}</span>}
      {within(props, comes)}
    </div>
  )
}
