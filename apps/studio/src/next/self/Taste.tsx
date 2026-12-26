// The person's taste, on a paper of its own that is made as they like (taste.ts): what Sophia knows of it, from where, and how to change or forget each part; and
// the same ways to choose, beside any one thing, for that thing alone.
import { useState } from 'react'
import { Tip } from '@sophia/ui'
import { hers, note, rest, says, turned } from './acts.ts'
import { directorNow } from './director.ts'
import { now, set } from './store.ts'
import { forgets, isSame, knows, learns, LETTERS, lookOf, PAPERS, type Look, type Taste } from './taste.ts'
import type { Thing } from './types.ts'

/** By their names, in the order they are listed. */
const listed = <Key extends string>(all: Readonly<Record<Key, string>>): readonly (readonly [Key, string])[] => {
  const keys: Key[] = []
  for (const key in all) keys.push(key)
  return keys.map((key) => [key, all[key]])
}
const PAPER = listed(PAPERS)
const LETTER = listed(LETTERS)

interface WaysProps<Is> {
  /** Null where it isn't known: none of them is marked. */
  is: Is | null
  choose: (is: Is) => void
}
const Papers = ({ is, choose }: WaysProps<Look['paper']>) => (
  <div className="self-ways" role="group" aria-label="Paper">
    {PAPER.map(([one, name]) => (
      <button
        key={one}
        type="button"
        className="self-dot has-tip"
        data-paper={one}
        aria-label={name}
        aria-pressed={one === is}
        onClick={() => choose(one)}
      >
        <Tip label={name} side="top" />
      </button>
    ))}
  </div>
)
const LetterWays = ({ is, choose }: WaysProps<Look['letters']>) => (
  <div className="self-ways" role="group" aria-label="Writing">
    {LETTER.map(([one, name]) => (
      <button key={one} type="button" data-letters={one} aria-pressed={one === is} onClick={() => choose(one)}>
        {name}
      </button>
    ))}
  </div>
)

/** Where it comes from, and out of it; or that nothing of it is known. */
interface FromProps<Is extends string> {
  known: { is: Is; from: string } | null
  names: Readonly<Record<Is, string>>
  forget: () => void
}
function From<Is extends string>({ known, names, forget }: FromProps<Is>) {
  return (
    <p className="self-from">
      {known ? `${names[known.is]}. ${known.from}.` : 'Nothing kept'}
      {known && (
        <button type="button" onClick={forget}>
          Forget
        </button>
      )}
    </p>
  )
}

const HERE = 'You chose it here'
/** It is forgotten as it is asked, she says so, and for a while it can be had back. */
const WHILE = 8000
function forgot(was: Taste): void {
  note('Sophia forgot a part of your taste')
  says('sophia', 'Forgotten.', null, true)
  const back = () => {
    set({ taste: was })
    note('You had it kept again')
    says('sophia', 'Kept again.', null, true)
    rest()
  }
  hers('rest', 'is here', { acts: [{ label: 'Put it back', quiet: true, run: back }] })
  const mine = now().her
  setTimeout(() => {
    if (now().her === mine) rest()
  }, WHILE)
}
/** What is on that paper. */
export function TasteSheet({ taste }: { taste: Taste }) {
  const chooses = (part: Partial<Look>) => {
    const only = { ...lookOf(taste), ...part }
    const next = learns(taste, only, HERE)
    // The other part isn't chosen by choosing this one.
    set({
      taste: { paper: part.paper ? next.paper : taste.paper, letters: part.letters ? next.letters : taste.letters },
    })
    note('You changed your taste')
  }
  const forget = (part: keyof Look) => () => {
    set({ taste: forgets(taste, part) })
    forgot(taste)
  }
  return (
    <div className="self-in">
      <h2>Your taste</h2>
      <p className="self-quiet">How you like what Sophia makes for you.</p>
      <h3>Paper</h3>
      <Papers is={taste.paper?.is ?? null} choose={(paper) => chooses({ paper })} />
      <From known={taste.paper} names={PAPERS} forget={forget('paper')} />
      <h3>Writing</h3>
      <LetterWays is={taste.letters?.is ?? null} choose={(letters) => chooses({ letters })} />
      <From known={taste.letters} names={LETTERS} forget={forget('letters')} />
      <p className="self-quiet">Only you see this. Sophia asks before adding to it.</p>
    </div>
  )
}

/** How one thing is seen: in one's own style or not, and how to have this one another way. */
export function Looks({ thing, taste }: { thing: Thing; taste: Taste }) {
  const [changes, setChanges] = useState(false)
  const { look } = thing
  if (!look) return null
  const wears = (part: Partial<Look>) => {
    thing.wears({ ...look, ...part })
    turned()
    directorNow()?.dressed(thing.id)
  }
  return (
    <div className="self-look">
      {knows(taste) && (
        <p className="self-of">{isSame(look, lookOf(taste)) ? 'As you like it' : 'Just this one is different'}</p>
      )}
      <button type="button" aria-expanded={changes} onClick={() => setChanges(!changes)}>
        Change how it looks
      </button>
      {changes && (
        <>
          <Papers is={look.paper} choose={(paper) => wears({ paper })} />
          <LetterWays is={look.letters} choose={(letters) => wears({ letters })} />
        </>
      )}
    </div>
  )
}
