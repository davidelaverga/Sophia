// What the service keeps of all that was asked is said by her name (goals.ts): whoever has it gives it here each time any of it is another. How one ended is noted once.
import { note } from './acts.ts'
import { goingOf, type GoalEvent, type GoalSeen } from './goals.ts'
import { now, set } from './store.ts'

const noted = new Set<string>()
export function goalsAre(goals: readonly GoalSeen[], events: readonly GoalEvent[]): void {
  const { works, ended } = goingOf(goals, events, Date.now() - performance.now())
  // What the page itself has running stays as it is.
  const others = now().works.filter(({ key }) => !key.startsWith('goal '))
  set({ works: [...others, ...works] })
  for (const [id, { what, how, when }] of ended) {
    const key = `${id} ${String(when.getTime())}`
    if (noted.has(key)) continue
    noted.add(key)
    note(what, how)
  }
}
