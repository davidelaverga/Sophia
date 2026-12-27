// Where nobody tells the talk what goes on aloud (self/director.ts), one speaks to Home all the same: what is said is heard on this device and by nobody else
// (features/personal/dictation.ts), and is done there or is in the field to be read and sent, as if it was written. A browser that can't hear on the
// device has no microphone here.
import { useEffect } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { useDictation } from '../../../features/personal/dictation.ts'
import { hers, rest } from '../../self/acts.ts'
import { now } from '../../self/store.ts'

const SPEAK = 'Speak instead'

export function Mic({ onHeard }: { onHeard: (heard: string) => void }) {
  const { available, listening, said, start, stop } = useDictation(onHeard, false)
  // She is seen to listen, and why it stopped is said by her name.
  useEffect(() => {
    if (!listening) return undefined
    hers('listen', 'is listening', { short: 'Your voice stays on this device.' })
    return () => {
      if (now().her?.is === 'listen') rest()
    }
  }, [listening])
  useEffect(() => {
    if (said) hers('stopped', '', { name: said, acts: [{ label: 'OK', quiet: true, run: rest }] })
  }, [said])
  if (!available) return null
  return (
    <button
      type="button"
      className="ht-mic has-tip"
      aria-pressed={listening}
      aria-label={SPEAK}
      onClick={listening ? stop : start}
    >
      <Icon name={listening ? 'stop' : 'mic'} />
      <Tip label={`${SPEAK}. Your voice stays on this device.`} side="top" align="end" />
    </button>
  )
}
