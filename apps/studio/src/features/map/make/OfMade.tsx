// What the page has of something Sophia makes while that has the board: its words and presses, what is written of it, the thing itself
// once it is opened, and it on its way to Knowledge once it is kept.
import { useEffect } from 'react'
import { useNow } from '../../../app/use-now.ts'
import type { Size } from '../set/ink.ts'
import { ChangeCard } from './ChangeCard.tsx'
import { turnsTo } from './doing.ts'
import { GoesToKnowledge } from './GoesToKnowledge.tsx'
import { laidOn, partOf, sheetOn } from './laid.ts'
import { isUnderWay, type Making, type Place } from './making.ts'
import { OnPage } from './OnPage.tsx'
import { Opened } from './Opened.tsx'
import type { Made } from './use-made.ts'

interface Props {
  made: Made
  open: Making
  size: Size
  onPress: (key: string) => void
  onOver: (key: string | null) => void
}

const HINT = 'Say it in your own words'
type Writing = Pick<Props, 'made' | 'open'>
/** A line of what is asked, before it is made. */
function WritesLine({ made: { doing, sending, ask, leave }, open }: Writing) {
  const line = open.lines.find((l) => l.id === doing.place)
  return (
    <ChangeCard
      key={doing.place}
      asks={line ? 'What Sophia should make' : 'What else should it have?'}
      was={line?.text ?? ''}
      hint={HINT}
      goes={line ? 'Change it' : 'Add it'}
      onDrop={line && open.lines.length > 1 ? () => ask(null) : undefined}
      {...{ sending }}
      onSend={(text) => ask(text)}
      onClose={leave}
    />
  )
}
/** Of the part that was picked: that it should be otherwise, or only that. Someone's comment can be asked of her as it is, or in other
 * words. */
function WritesOf({ made: { doing, sending, ask, leave }, open, part }: Writing & { part: Place }) {
  const said = open.notes.find((n) => n.id === doing.comment)
  const comments = { goes: 'Only comment', onSend: (text: string) => ask(text, 'comment') }
  return (
    <ChangeCard
      key={`${part.id} ${said?.id ?? ''}`}
      asks={
        <>
          {said ? `${said.who} said this of ` : 'What about '}
          <b>{part.label}</b>
          {!said && '?'}
        </>
      }
      {...(said ? { starts: said.text } : { also: comments })}
      hint={HINT}
      goes="Ask Sophia to change it"
      {...{ sending }}
      onSend={(text) => ask(text)}
      onClose={leave}
    />
  )
}
/** What is written now. */
function Writes(writing: Writing) {
  const { doing } = writing.made
  if (doing.is === 'writes') return <WritesLine {...writing} />
  const part = writing.open.places?.find((p) => p.id === doing.place)
  return part ? <WritesOf {...writing} part={part} /> : null
}

/** By the keyboard: Esc goes back to where the board says all of it, and the arrows go through what is used. */
function useKeys({ doing, leave, turn }: Made, open: Making) {
  const [idle, { back, on }] = [doing.is === 'rests', turnsTo(open, doing.leaf)]
  const uses = doing.is === 'uses'
  useEffect(() => {
    if (idle) return undefined
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const to = e.key === 'ArrowRight' ? on : e.key === 'ArrowLeft' ? back : null
      if (e.key === 'Escape') leave()
      else if (uses && to !== null) turn(to)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
}

export function OfMade({ made, open, size, onPress, onOver }: Props) {
  const { doing, turn } = made
  const now = useNow(isUnderWay(open) ? 1000 : 30_000)
  useKeys(made, open)
  const first = laidOn(open, doing, size).find((l) => l.open)
  return (
    <>
      <OnPage made={open} others={made.others} {...{ doing, now, onPress, onOver }} />
      {doing.is === 'uses' && <Opened key={open.version} made={open} {...{ doing, size, turn }} />}
      <Writes {...{ made, open }} />
      <GoesToKnowledge
        key={open.id}
        kept={open.kept}
        picture={first?.leaf.picture ?? null}
        from={partOf(first?.at ?? sheetOn(size), size)}
      />
    </>
  )
}
