// What holds the project up, and what comes next (docs/plans/map-from-above.md): of each goal the one task that says how it
// goes now, how many wait for that one, and what follows; and of all of them which is read first. A plan says which of its
// tasks can't begin before which others, inside one goal: nothing is known between goals, so nothing is said of it. Pure.
import { WAITS_ON_YOU } from '../../app/yours.ts'
import type { Island, TaskPiece } from './map-model.ts'

/** How a goal goes: this person holds it, something else does, it is under way, nobody has begun, or it is reached. */
export type Pace = 'yours' | 'held' | 'moving' | 'next' | 'reached'

export interface GoalNow {
  island: Island
  pace: Pace
  /** The task that says so; none of a goal that is reached, or has no plan yet. */
  tip: TaskPiece | null
  /** What can't begin before it, one after another as they can. */
  behind: readonly TaskPiece[]
  /** All of its tasks as they are gone through: what is done and what else is begun, then it, what waits for it, and the rest. */
  way: readonly TaskPiece[]
}

const isOver = ({ state }: TaskPiece) => state === 'Cancelled' || state === 'Replaced'
const isDone = (t: TaskPiece) => t.standing === 'done' || isOver(t)
/** It was begun, and nobody goes on with it until someone does something. */
const isStuck = (t: TaskPiece) => t.standing === 'waiting' || (t.standing === 'stopped' && !isOver(t))

/** All that waits for this one, directly or through another, of what isn't done. */
export function behindOf(id: string, tasks: readonly TaskPiece[]): TaskPiece[] {
  const held = new Set([id])
  // A plan may name them in any order: again until no other joins.
  for (let was = 0; was !== held.size;) {
    was = held.size
    for (const t of tasks) if (!isDone(t) && t.after?.some((a) => held.has(a))) held.add(t.id)
  }
  held.delete(id)
  return ordered(tasks.filter((t) => held.has(t.id)))
}

/** Each after all it waits for; what goes round in a ring, as the plan has it. */
export function ordered(tasks: readonly TaskPiece[]): TaskPiece[] {
  const [left, out] = [[...tasks], [] as TaskPiece[]]
  while (left.length > 0) {
    const free = left.findIndex((t) => !t.after?.some((a) => left.some((l) => l.id === a)))
    out.push(...left.splice(Math.max(0, free), 1))
  }
  return out
}

/** The one of them that most waits for; the first of those that are even. */
function heaviest(some: readonly TaskPiece[], tasks: readonly TaskPiece[]): TaskPiece | null {
  let [most, first]: [number, TaskPiece | null] = [-1, null]
  for (const t of some) {
    const n = behindOf(t.id, tasks).length
    if (n > most) [most, first] = [n, t]
  }
  return first
}

/** What it goes by: what this person holds, else what is stuck and holds others or leaves nothing under way, else what moves. */
function tipOf(tasks: readonly TaskPiece[]): { pace: Pace; tip: TaskPiece | null } {
  const yours = heaviest(
    tasks.filter((t) => t.standing === 'yours'),
    tasks,
  )
  if (yours) return { pace: 'yours', tip: yours }
  const moving = tasks.find((t) => t.standing === 'moving') ?? null
  const stuck = heaviest(tasks.filter(isStuck), tasks)
  if (stuck && (!moving || behindOf(stuck.id, tasks).length > 0)) return { pace: 'held', tip: stuck }
  if (moving) return { pace: 'moving', tip: moving }
  const next = ordered(tasks.filter((t) => t.standing === 'planned'))[0] ?? null
  // Between two tasks with none under way it was begun all the same.
  return { pace: tasks.some((t) => t.standing === 'done') && next ? 'moving' : 'next', tip: next }
}

const HELD: ReadonlySet<string> = new Set(['held', 'holding', 'stopped', 'stopping'])

export function nowOf(island: Island): GoalNow {
  const { tasks, goal } = island
  const plain = { island, behind: [] }
  if (goal?.status === 'completed') return { ...plain, pace: 'reached', tip: null, way: ordered(tasks) }
  const { pace: goes, tip } = tipOf(tasks)
  // A goal that was put on hold stands still whatever its tasks say.
  const pace = goal && HELD.has(goal.status) && goes !== 'yours' ? 'held' : goes
  const behind = tip ? behindOf(tip.id, tasks) : []
  const done = tasks.filter(isDone)
  const rest = tasks.filter((t) => !isDone(t) && t !== tip)
  const begun = rest.filter((t) => t.standing !== 'planned')
  const left = ordered(rest.filter((t) => t.standing === 'planned'))
  return {
    island,
    pace,
    tip,
    behind,
    // Between it and the last that waits for it there is nothing that doesn't.
    way: [...done, ...begun, ...(tip ? [tip] : []), ...behind, ...left.filter((t) => !behind.includes(t))],
  }
}

/** Which of the wall's parts a goal is on: what goes on, what nobody has begun, and what is reached. */
export type Part = 'now' | 'next' | 'reached'
export const PARTS: readonly Part[] = ['now', 'next', 'reached']
const partOf = ({ pace }: GoalNow): Part => (pace === 'next' || pace === 'reached' ? pace : 'now')

const FIRST: readonly Pace[] = ['yours', 'held', 'moving', 'next', 'reached']

/** The goals of each part: what this person holds first, then what else is held up, then what moves; in each, what holds most. */
export function partsOf(all: readonly Island[]): Readonly<Record<Part, readonly GoalNow[]>> {
  const nows = all
    .filter((i) => i.goal !== null)
    .map(nowOf)
    .toSorted((a, b) => FIRST.indexOf(a.pace) - FIRST.indexOf(b.pace) || b.behind.length - a.behind.length)
  const of = (part: Part) => nows.filter((n) => partOf(n) === part)
  return { now: of('now'), next: of('next'), reached: of('reached') }
}

const some = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n === 1 ? one : many}`

/** The answer in one sentence or two: what waits for this person; with nothing of theirs, what else is held up, or what moves. */
export function headOf({ now, next, reached }: ReturnType<typeof partsOf>): string {
  const yours = now.filter((n) => n.pace === 'yours').length
  if (yours > 0) return `${some(yours, 'goal waits', 'goals wait')} on you`
  const stuck = now.filter((n) => n.pace === 'held').length
  if (stuck > 0) return `Nothing waits on you. ${some(stuck, 'goal is', 'goals are')} held up`
  if (now.length > 0) return `Nothing waits on you. ${some(now.length, 'goal')} under way`
  if (next.length > 0) return 'Nothing has begun yet'
  return reached.length > 0 ? 'Every goal is done' : 'No goals yet'
}

const who = ({ doer }: TaskPiece) => doer ?? 'Nobody'

/** What one that is stuck needs, where someone else is named for it and where nobody is: who that is the board doesn't say. */
const NEEDS: Readonly<Record<string, readonly [string, string]>> = {
  'Ready for review': ['Someone else has to review it', 'It needs a review, and nobody is named for it'],
  'Changes asked for': ['It has to be changed first', 'It has to be changed first'],
  'On hold': ['It is on hold', 'It is on hold'],
  Failed: ['It failed', 'It failed'],
  Stopped: ['It was stopped', 'It was stopped'],
}
const needOf = ({ state, waits, theirs }: TaskPiece) => NEEDS[state]?.[theirs ? 0 : 1] ?? waits ?? 'It is waiting'

/** How a goal stands, in as few words as say it: under its name while it is pointed at. */
export function standsSaid({ pace, tip, island }: GoalNow): string {
  if (pace === 'reached') return 'Done'
  if (!tip) return island.total > 0 ? 'Every task is done' : 'It has no plan yet'
  if (pace === 'yours') return WAITS_ON_YOU
  if (pace === 'held') return needOf(tip)
  if (tip.standing === 'planned') return pace === 'next' ? 'Not started' : 'Its next task is free'
  return `${who(tip)} is on it`
}

/** Under the task that is there now, from near: who has it and what was last heard of it, or what it needs. */
export function underNow(task: TaskPiece): string {
  if (task.standing === 'planned') return task.doer ? `${task.doer} has it, not begun` : 'Nobody has it yet'
  if (task.standing !== 'moving') return needOf(task)
  return [`${who(task)} is on it`, task.said && `Last heard: ${task.said}`].filter(Boolean).join('. ')
}

/** What a task asks of this person: its question, or that a command waits to be allowed, and that. */
export function askOf(task: TaskPiece): { call: string; code: string | null } | null {
  if (task.standing !== 'yours') return null
  if (task.decisionId) return { call: task.asks ?? '', code: null }
  return { call: `${task.doer ?? 'Someone'} asks you to allow a command. It hasn’t run`, code: task.asks }
}
