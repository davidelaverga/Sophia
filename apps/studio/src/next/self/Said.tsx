// One thing that was said in the person's own space, or a day's name, or what goes with it: its own piece of the stage, the same wherever it
// goes (stage.ts). What is served has its own rows (Conversation.tsx), with all they say and offer.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Tip } from '@sophia/ui'
import { fixed, readsBack } from './acts.ts'
import { directorNow } from './director.ts'
import type { Entry } from './said.ts'
import { SENDING } from './stage.ts'
import { now as selfNow, useSelf, type Live } from './store.ts'

/** Longer than that, what she says is read, and not said large. */
const LONG = 170
export const isLong = (text: string): boolean => text.length > LONG || text.includes('\n')
/** What she writes with marks, or in parts, has rows that know them. */
const isPlain = (text: string) => !/[*_`#[\]\n|]/u.test(text)

/**
 * Written from the right, its words are told in their order only where they run as one line: each in its own box would stand from left to right.
 */
const RIGHT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/u
const runs = (text: string) => RIGHT.test(text) || undefined

export function Words({ live: { words, shown, doubt, put }, after }: { live: Live; after?: ReactNode }) {
  return (
    <p dir="auto" data-runs={runs(words.join(' '))}>
      {words.map((word, i) => (
        // Told apart by their place: the same word is said more than once.
        <span key={i}>
          {i > 0 && ' '}
          <span
            className={`self-w${i < shown ? ' on' : ''}`}
            data-nth={i}
            data-doubt={i === doubt || undefined}
            data-put={i === put || undefined}
          >
            {word}
          </span>
        </span>
      ))}
      {after}
    </p>
  )
}

/** What she just answered in writing comes a word after another, by the sheet alone. */
export function Comes({ text }: { text: string }) {
  return (
    <p className="self-comes" dir="auto" data-runs={runs(text)}>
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
  /** Her answer is waited for: what one said last is on its way to her, or with her. */
  waits: boolean
  /** It was heard wrong, and is being put right. */
  fixing: boolean
  row: ReactNode
}
function within({ entry, page, waits, fixing, row }: Props, comes: boolean): ReactNode {
  const { live, kind, who, text } = entry
  if (live) return <Spoken live={live} fixing={fixing} />
  if (entry.row?.kind === 'day') return <Day label={entry.row.label} note={entry.row.note} />
  // Now it is only said; with everything it has what a row offers: a note of it, a copy, its hour.
  if (kind !== 'said' || page || !isPlain(text)) return row
  if (who === 'sophia') return comes ? <Comes text={text} /> : <p dir="auto">{text}</p>
  return <Yours text={text} got={gotOf(entry, waits)} />
}
const gotOf = ({ key, now }: Entry, waits: boolean) => (key === SENDING ? 'going' : waits && now ? 'there' : null)
const Yours = ({ text, got }: { text: string; got: 'going' | 'there' | null }) => (
  <p dir="auto">
    {text}
    {got && <Got is={got} />}
  </p>
)
/** After what one said: the arrow it was sent with, while it goes; and once she has it, that. */
const Got = ({ is }: { is: 'going' | 'there' }) => (
  <svg className="self-got" viewBox="0 0 24 24" data-is={is} aria-hidden>
    <path d={is === 'going' ? 'M12 19V5M6 11l6-6 6 6' : 'M5 12.5l4.5 4.5L19 7.5'} />
  </svg>
)
const Day = ({ label, note }: { label: string; note: string | null }) => (
  <h3>
    {label}
    {note && <span>, {note}</span>}
  </h3>
)
function Spoken({ live, fixing }: { live: Live; fixing: boolean }) {
  const { talks, deaf, her } = useSelf()
  if (fixing) return <Fix live={live} />
  const goesOn = talks && deaf === null && her?.is !== 'offline'
  const heard = goesOn && live.who === 'you' && live.line !== null && live.shown === live.words.length
  return heard && live.doubt === null ? <Heard live={live} /> : <Words live={live} />
}

/** What she made of what one said: the word that isn't it is pressed, or all of it, and changed there. */
function Heard({ live }: { live: Live }) {
  const box = useRef<HTMLSpanElement>(null)
  const { key } = live
  useEffect(() => {
    // Each word takes a press, and to whoever hears the page they are one sentence, with one button after it.
    const words = box.current?.parentElement
    if (!words) return undefined
    const press = (e: MouseEvent) => {
      const word = e.target instanceof Element && e.target.closest<HTMLElement>('.self-w')
      if (word) directorNow()?.wrong(key, Number(word.dataset['nth']))
    }
    words.addEventListener('click', press)
    return () => words.removeEventListener('click', press)
  }, [key])
  return (
    <Words
      live={live}
      after={
        <span ref={box} className="self-wrong">
          <button
            type="button"
            className="has-tip"
            aria-label="That’s not what I said"
            onClick={() => directorNow()?.wrong(key, null)}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M5 19l1-4L16.5 4.5a2 2 0 0 1 3 3L9 18z" />
            </svg>
            <Tip label="That’s not what I said" side="bottom" />
          </button>
        </span>
      }
    />
  )
}

/** What she heard, to be put right where it is: Enter, or going elsewhere, and she has it as it is then; Esc, as it was. */
function Fix({ live }: { live: Live }) {
  const box = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.focus()
    const { word } = selfNow()
    if (word !== null && takes(el, live.words, word)) return
    // At its end, and not over all of it: a key pressed changes a word, and doesn't take them all.
    window.getSelection()?.selectAllChildren(el)
    window.getSelection()?.collapseToEnd()
    // As one began: what is written in it since is the person's.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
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
      dir="auto"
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

/** That word is taken, so that what is written is instead of it. */
function takes(el: HTMLElement, words: readonly string[], word: number): boolean {
  const text = el.firstChild
  const from = words.slice(0, word).join(' ').length + (word > 0 ? 1 : 0)
  // Not its comma, or its full stop.
  const long = (words[word] ?? '').replace(/[.,?!]+$/u, '').length
  if (!text || from + long > (text.textContent ?? '').length) return false
  window.getSelection()?.setBaseAndExtent(text, from, text, from + long)
  return true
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
      // Cut, for want of room, all of it is where everything is.
      onClick={(e) => {
        if (e.currentTarget.hasAttribute('data-cut')) readsBack()
      }}
    >
      {seen && who && <span className="sr-only">{who === 'you' ? 'You: ' : 'Sophia: '}</span>}
      {within(props, comes)}
    </div>
  )
}
