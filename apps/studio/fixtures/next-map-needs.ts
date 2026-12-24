// What needs the page's own person on Home when the project is the map's (`fx=map`, next-map.ts): the two that wait on
// the map, by the names its board gives them, so a card on Home and the piece under it are one thing; the guest is the
// one at the room's own door. Simulated.
import { askId, GOALS, taskId, type TaskMade } from './next-map-data.ts'
import { waitingAtTheDoor } from './report-data.ts'

export const DECISION = 'map-decision'

/** Whether the person has answered it: it needs them no more. */
let done = false
export const answered = () => {
  done = true
}

/** `decide=conflict`: it moved to its second revision while the person was choosing on the first. */
let revision = 1
export const reworded = () => {
  revision = 2
}

interface Found {
  task: TaskMade
  id: string
  /** What its tool asked, by the board's name for it. */
  request: string
}

function find(is: (t: TaskMade) => boolean): Found | null {
  for (const [g, goal] of GOALS.entries()) {
    const i = goal.tasks.findIndex(is)
    const task = goal.tasks[i]
    if (task) return { task, id: taskId(g, i), request: askId(g, i) }
  }
  return null
}

const decides = find((t) => t.decide !== undefined)
const waits = find((t) => t.waits?.yours === true)

/** The decision as it is asked now. */
export const askedNow = () => ({
  revision,
  question:
    revision === 1
      ? (decides?.task.decide?.question ?? '')
      : 'Should the checklist go to a new admin by itself once the old one has been gone for a week?',
})

type Need = Record<string, unknown>

const refOf = (n: Need): Need => {
  const ref = n['ref']
  return typeof ref === 'object' && ref !== null ? { ...ref } : {}
}

export const needsOnMap = (needs: readonly Need[]): Need[] =>
  needs.flatMap((n) => {
    // As the service gives them: a guest's name alone, and the first words of what she wrote.
    if (n['kind'] === 'guest') return [{ ...n, title: waitingAtTheDoor.displayName }]
    if (n['kind'] === 'reply')
      return [{ ...n, title: 'The launch date depends on two answers: yours, and the printer’s.' }]
    if (n['kind'] === 'decision' && decides) {
      const ref = { ...refOf(n), id: DECISION, within: decides.id }
      return done ? [] : [{ ...n, id: `decision:${DECISION}`, title: askedNow().question, ref }]
    }
    if (n['kind'] === 'permission' && waits)
      return [
        {
          ...n,
          title: 'Claude Code asks to run the help panel’s tests',
          ref: { ...refOf(n), id: waits.request, within: waits.id },
        },
      ]
    return [n]
  })
