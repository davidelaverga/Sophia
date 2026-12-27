// What the field's words offer (docs/plans/project-map.md): what they find on the map and a question to Sophia, the one
// they most look like first. The row that is picked and the piece it names are one thing: picking either shows both.
import { useMemo, useState } from 'react'
import { asks, find, type Found } from './find.ts'
import type { Chart, Spot } from './map-layout.ts'
import type { Island } from './map-model.ts'

export type Choice = { kind: 'found'; found: Found } | { kind: 'ask' }

/** What can be done with the words: their question first when they ask one, else what they found. */
export function choicesOf(words: string, found: readonly Found[], canAsk: boolean): Choice[] {
  const here = found.map((f): Choice => ({ kind: 'found', found: f }))
  if (!canAsk || words.trim().length < 3) return here
  return asks(words) ? [{ kind: 'ask' }, ...here] : [...here, { kind: 'ask' }]
}

/** The row picked: the one of the piece under the pointer, else where the arrows left it, else the first. */
export function rowOf(choices: readonly Choice[], pointed: string | null, left: number): number {
  const under = pointed === null ? -1 : choices.findIndex((c) => c.kind === 'found' && c.found.key === pointed)
  return under >= 0 ? under : Math.max(0, Math.min(left, choices.length - 1))
}

/** What stands named on the model: the piece under the pointer, else what the picked row is, a piece or a goal. */
function namedBy(row: Choice | undefined, pointed: Spot | null, spots: ReadonlyMap<string, Spot>) {
  if (pointed || row?.kind !== 'found') return { pointed, goal: null }
  const { key, piece, island } = row.found
  return piece ? { pointed: spots.get(key) ?? null, goal: null } : { pointed: null, goal: island }
}

export interface Seek {
  words: string
  onWords: (words: string) => void
  choices: readonly Choice[]
  index: number
  move: (by: number) => void
  pick: (index: number) => void
}

/** What the words find of what stands here: another section's pieces aren't in this one. */
const here = (found: readonly Found[], { lands }: Chart, spots: ReadonlyMap<string, Spot>) =>
  found.filter((f) => (f.piece ? spots.has(f.key) : lands.some((l) => l.island.id === f.island.id)))

export function useSeek(islands: readonly Island[], chart: Chart, spots: ReadonlyMap<string, Spot>, canAsk: boolean) {
  const [words, setWords] = useState('')
  const [pointed, setPointed] = useState<Spot | null>(null)
  // Other words are other rows: the pick goes back to the first.
  const [left, setLeft] = useState({ words: '', index: 0 })
  const found = useMemo(
    () => (words.trim().length > 1 ? here(find(words, islands), chart, spots) : []),
    [words, islands, chart, spots],
  )
  const choices = useMemo(() => choicesOf(words, found, canAsk), [words, found, canAsk])
  const index = rowOf(choices, pointed?.piece.key ?? null, left.words === words ? left.index : 0)
  const pick = (i: number) => {
    setPointed(null)
    setLeft({ words, index: i })
  }
  const move = (by: number) => choices.length > 0 && pick((index + by + choices.length) % choices.length)
  // The model moves under the pointer as words are typed, so what it was on is let go.
  const onWords = (next: string) => {
    setPointed(null)
    setWords(next)
  }
  const seek: Seek = { words, onWords, choices, index, move, pick }
  return {
    seek,
    setWords,
    setPointed,
    ...namedBy(choices[index], pointed, spots),
    /** What stands up out of the model; a question leaves the model as it is, and offers what it found beside it. */
    shown: found.length > 0 && !asks(words) ? found : null,
  }
}
