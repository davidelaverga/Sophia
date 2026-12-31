// How one talks with Sophia on Home: the person's own microphone and what is heard, as in their own space (self/Foot.tsx). Only where there is a voice to
// talk with.
import { Icon, Tip } from '@sophia/ui'
import { Hearing } from '../../self/Foot.tsx'
import { directorNow } from '../../self/director.ts'
import { useSelf } from '../../self/store.ts'
import { toField } from './use-calls.ts'

/** Where one writes: to talk instead. */
export function Talk() {
  const director = directorNow()
  if (!director) return null
  return (
    <div className="self-talk">
      <button type="button" className="self-main" onClick={director.talks}>
        Talk
      </button>
    </div>
  )
}
/** Where her voice is seen while she speaks is where one goes in on her: with no line of words for it, as a phone has none. */
export const CutsIn = () => (
  <button type="button" className="ht-cut has-tip" aria-label="Cut in" onClick={() => directorNow()?.cutsIn()}>
    <Tip label="Cut in" side="top" />
  </button>
)
/** On either side of her while one talks: one's own microphone, and to write; and to hang up. `onWrite`: null where there is nothing to write in. */
export function Call({ onWrite = toField }: { onWrite?: (() => void) | null }) {
  const { muted, deaf } = useSelf()
  return (
    <>
      <div className="self-talk" data-talks>
        {onWrite && (
          <button type="button" className="self-mic has-tip" aria-label="Or write" onClick={onWrite}>
            <Icon name="keyboard" />
            <Tip label="Or write" side="top" />
          </button>
        )}
        <Hearing {...{ muted, deaf }} />
      </div>
      <div className="self-talk" data-talks>
        <button type="button" className="self-main" onClick={() => directorNow()?.ends()}>
          Hang up
        </button>
      </div>
    </>
  )
}
