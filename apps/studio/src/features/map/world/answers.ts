// Sophia's light on the room is what she feels (docs/plans/one-sophia.md), and takes part in whatever is asked: it breathes faster while something is
// on its way, a ring of it goes out over the room as it gets there, there is less of it for a moment where it was lost, and none while she can't
// be reached.
import { herNow, onHer, type HerNow } from '../../light/her/now.ts'
import { feelingOf } from '../../light/her/feels.ts'
import type { Answers } from '../scene/answers.ts'
import { roomNow } from './world.ts'

const PALE = { far: 0.6, weak: 0.4, comes: 0, here: 0 } as const

/** What her light does by that; null: nothing of its own. */
const answerOf = ({ near, lost, works }: HerNow, isGlad: boolean): Answers | null => {
  if (near === 'far') return 'gone'
  if (lost) return 'lost'
  if (isGlad) return 'done'
  return works > 0 ? 'works' : null
}

export function answersInRoom(): () => void {
  let [was, glad]: [Answers | null, number] = [null, herNow().glad]
  const tells = () => {
    const scene = roomNow()?.scene
    if (!scene) return
    const now = herNow()
    const [isGlad, runs] = [now.glad > glad, now.works > 0 ? 'thinks' : null] as const
    glad = now.glad
    scene.feels(
      feelingOf(now.lost || (now.troubled && now.works === 0) ? 'stuck' : 'rest', now.near, false, runs),
      runs,
      PALE[now.near],
    )
    if (isGlad) scene.rings()
    const [before, is] = [was, answerOf(now, isGlad)]
    was = is
    // What ends by itself is let end: it isn't cut short by there being nothing after it.
    const ends = is === null && before !== 'works' && before !== 'gone'
    if (is !== before && !ends) scene.answers(is)
  }
  tells()
  return onHer(tells)
}
