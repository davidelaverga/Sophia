// Where one writes to Sophia on Home, how to talk with her: the person's own microphone and what is heard, as in their own space
// (self/Foot.tsx). Only where there is a voice to talk with.
import { Hearing } from '../../self/Foot.tsx'
import { directorNow } from '../../self/director.ts'
import { useSelf } from '../../self/store.ts'

export function Voice() {
  const { talks, muted, deaf } = useSelf()
  const director = directorNow()
  if (!director) return null
  return (
    <div className="self-talk" data-talks={talks || undefined}>
      {talks && <Hearing {...{ muted, deaf }} />}
      <button type="button" className="self-main" onClick={talks ? director.ends : director.talks}>
        {talks ? 'Hang up' : 'Talk'}
      </button>
    </div>
  )
}
