// What the page has of something Sophia makes while that has the board: its words and presses, what is asked of a part of it, and
// the thing itself once it is opened.
import { useNow } from '../../../app/use-now.ts'
import { ChangeCard } from './ChangeCard.tsx'
import { isUnderWay, type Making } from './making.ts'
import { OnPage } from './OnPage.tsx'
import { OpenPage } from './OpenPage.tsx'
import type { Made } from './use-made.ts'

interface Props {
  made: Made
  open: Making
  onPress: (key: string) => void
  onOver: (key: string | null) => void
}

export function OfMade({ made: { doing, sending, ask, leave }, open, onPress, onOver }: Props) {
  const now = useNow(isUnderWay(open) ? 1000 : 30_000)
  const part = open.places?.find((p) => p.id === doing.place)
  return (
    <>
      <OnPage made={open} {...{ doing, now, onPress, onOver }} />
      {doing.is === 'uses' && <OpenPage key={open.opens} address={open.opens} title={open.title} />}
      {part && <ChangeCard key={part.id} part={part.label} sending={sending} onSend={ask} onClose={leave} />}
    </>
  )
}
