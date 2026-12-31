// A button that asks for one named action. Pressing it shows Sending… with a turning mark (busy and disabled, and still
// focused) until the card has the result. A press that may be made again turns the same pill into Try again, and a
// press that settled the card leaves every pill waiting while the card goes. At most two to a card, of equal width;
// the primary is ink.
import { Button } from '@sophia/ui'
import { useId } from 'react'
import { isLeaving, pillIsBusy, pillIsDisabled, pillRetries } from '../press-state.ts'
import { useRuntime } from '../runtime-context.ts'
import { pillWords } from './pill-view.ts'

export interface PillButtonProps {
  label: string
  primary: boolean
  busy: boolean
  /** Absent when the spec bound no action to the press: the pill then waits, disabled, and says nothing it cannot do. */
  onPress?: (() => void) | undefined
}

export function PillButton({ label, primary, busy, onPress }: PillButtonProps) {
  const { state, begin } = useRuntime()
  const id = useId()
  const sending = busy || pillIsBusy(state, id)
  const again = pillRetries(state, id)
  const waiting = sending || pillIsDisabled(state) || isLeaving(state) || !onPress
  const press = waiting ? undefined : onPress
  return (
    <Button
      kind={primary ? 'primary' : 'pill'}
      className="vs-pill"
      aria-disabled={waiting || undefined}
      aria-busy={sending || undefined}
      data-busy={sending || undefined}
      data-again={again || undefined}
      onClick={() => {
        if (!press) return
        begin(id)
        press()
      }}
    >
      {pillWords(label, sending, again)}
    </Button>
  )
}
