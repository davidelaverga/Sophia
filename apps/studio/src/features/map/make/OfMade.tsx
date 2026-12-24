// What the page has of something Sophia makes while that has the board: its words and presses, what is written of it, the thing itself
// once it is opened, and it on its way to Knowledge once it is kept.
import { useEffect } from 'react'
import { useNow } from '../../../app/use-now.ts'
import type { Size } from '../set/ink.ts'
import { ChangeCard } from './ChangeCard.tsx'
import { turnsTo } from './doing.ts'
import { GoesToKnowledge } from './GoesToKnowledge.tsx'
import { laidOn, partOf, sheetOn } from './laid.ts'
import { isUnderWay, type Making } from './making.ts'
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

/** What is written now: a line of what is asked, or a change at the part that was picked. */
function Writes({ made: { doing, sending, ask, leave }, open }: Pick<Props, 'made' | 'open'>) {
  if (doing.is === 'writes') {
    const line = open.lines.find((l) => l.id === doing.place)
    return (
      <ChangeCard
        key={doing.place}
        asks={line ? 'What Sophia should make' : 'What else should it have?'}
        was={line?.text ?? ''}
        hint="Say it in your own words"
        goes={line ? 'Change it' : 'Add it'}
        onDrop={line && open.lines.length > 1 ? () => ask(null) : undefined}
        {...{ sending }}
        onSend={ask}
        onClose={leave}
      />
    )
  }
  const part = open.places?.find((p) => p.id === doing.place)
  if (!part) return null
  const asks = (
    <>
      What should change in <b>{part.label}</b>?
    </>
  )
  return (
    <ChangeCard
      key={part.id}
      {...{ asks, sending }}
      hint="Say it in your own words"
      goes="Ask Sophia"
      onSend={ask}
      onClose={leave}
    />
  )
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
