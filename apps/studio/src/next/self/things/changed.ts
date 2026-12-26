// What changed from one text to the next, word by word: what stays, what went and what is new, in the order it is read. Pure.
export type How = 'same' | 'gone' | 'new'
export type Change = readonly [how: How, word: string]

const wordsIn = (text: string) => text.split(/\s+/).filter((word) => word !== '')

/** How many words both have in common, in order, from each place of one and of the other to their ends. */
function shared(was: readonly string[], is: readonly string[]): (i: number, j: number) => number {
  const wide = is.length + 1
  const all = new Uint16Array((was.length + 1) * wide)
  const at = (i: number, j: number) => all[i * wide + j] ?? 0
  for (let i = was.length - 1; i >= 0; i -= 1)
    for (let j = is.length - 1; j >= 0; j -= 1)
      all[i * wide + j] = was[i] === is[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
  return at
}

export function changed(before: string, after: string): Change[] {
  const [was, is] = [wordsIn(before), wordsIn(after)]
  const left = shared(was, is)
  const all: Change[] = []
  let [i, j] = [0, 0]
  while (i < was.length || j < is.length) {
    const [gone, comes] = [was[i], is[j]]
    if (gone !== undefined && gone === comes) {
      all.push(['same', gone])
      i += 1
      j += 1
    } else if (gone !== undefined && (comes === undefined || left(i + 1, j) >= left(i, j + 1))) {
      // Of two ways to tell it, what went is said before what came.
      all.push(['gone', gone])
      i += 1
    } else {
      all.push(['new', comes ?? ''])
      j += 1
    }
  }
  return all
}
