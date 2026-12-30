// What can be done with what is open (docs/plans/personal-face-to-face.md), at its side: its versions, who left each and what changed, what
// to take away with one, and, with a part of it looked at, how to change that and where it came from.
import { useState, type Ref } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { closes, goesTo, note, turned } from './acts.ts'
import { ago } from './ago.ts'
import { directorNow } from './director.ts'
import type { Entry } from './said.ts'
import { RESTS } from './Paper.tsx'
import { Looks } from './Taste.tsx'
import { TASTE, type Taste } from './taste.ts'
import type { Mode, Self } from './store.ts'
import type { Thing } from './types.ts'

/** A press here isn't one outside what is looked at: it keeps its place. */
const keeps = (e: React.PointerEvent) => e.preventDefault()

/** Where the person said that, whether they wrote it or said it aloud. */
const saidAs = (entries: readonly Entry[], text: string | null) =>
  text === null ? undefined : entries.findLast((one) => one.who === 'you' && one.text === text)

function Part({ part, entries }: { part: string; entries: readonly Entry[] }) {
  const director = directorNow()
  const from = saidAs(entries, director?.from(part) ?? null)
  const change = (how: 'shorter' | 'warmer' | 'out') => () => director?.changes(part, how)
  return (
    <>
      <p className="self-of">This part</p>
      <button type="button" onPointerDown={keeps} onClick={change('shorter')}>
        Make it shorter
      </button>
      <button type="button" onPointerDown={keeps} onClick={change('warmer')}>
        Make it warmer
      </button>
      <button type="button" onPointerDown={keeps} onClick={change('out')}>
        Take it out
      </button>
      {director?.moves && (
        <>
          <button type="button" onPointerDown={keeps} onClick={() => director.moves?.(part, -1)}>
            Move it up
          </button>
          <button type="button" onPointerDown={keeps} onClick={() => director.moves?.(part, 1)}>
            Move it down
          </button>
        </>
      )}
      <p className="self-quiet">Or write in it yourself</p>
      {from && (
        <>
          <p className="self-from">
            “{from.text}”<small>You said it {ago(new Date(from.at))}</small>
          </p>
          <button type="button" onClick={() => goesTo(from.key)}>
            Go to that moment
          </button>
        </>
      )}
    </>
  )
}

/** Copied, or not and why: it says so for a moment, and is itself again. */
function Copy({ thing }: { thing: Thing }) {
  const [said, setSaid] = useState<string | null>(null)
  const copy = async () => {
    try {
      await thing.copy()
      setSaid('Copied')
    } catch {
      setSaid('Couldn’t copy: the browser didn’t allow it')
    }
    setTimeout(() => setSaid(null), 2600)
  }
  return (
    <button type="button" onClick={() => void copy()}>
      {said ?? 'Copy'}
    </button>
  )
}

interface Sided {
  faces: boolean
  two: boolean
  turnTo: (side: 'letter' | 'picture') => void
}
const hasSides = (thing: Thing): thing is Thing & Sided => 'two' in thing && thing.two === true

function Versions({ thing }: { thing: Thing }) {
  const { versions, at } = thing
  const [is, last] = [versions[at], at === versions.length - 1]
  const step = (by: number) => () => {
    thing.show(at + by)
    turned()
  }
  // One alone is no version: there is nothing before it to go to.
  if (!is || versions.length < 2) return null
  return (
    <>
      <div className="self-vers">
        <button type="button" aria-label="The version before" disabled={at === 0} onClick={step(-1)}>
          ‹
        </button>
        <span>
          Version {at + 1} of {versions.length}
        </span>
        <button type="button" aria-label="The version after" disabled={last} onClick={step(1)}>
          ›
        </button>
      </div>
      <p className="self-quiet">
        {is.by === 'you' ? 'By you' : 'By Sophia'}, {ago(is.when)}
      </p>
      <p className="self-what">{is.what}</p>
    </>
  )
}

/** The last of its versions is taken away with one; an earlier one is gone back to. */
function Taken({ thing, last }: { thing: Thing; last: boolean }) {
  const name = thing.name.toLowerCase()
  const [couldnt, setCouldnt] = useState(false)
  const save = () => {
    try {
      thing.save()
      setCouldnt(false)
      note(`You saved ${name} as a file`)
    } catch {
      setCouldnt(true)
      note(`Couldn’t save ${name} as a file`, 'no')
    }
  }
  const back = () => {
    thing.goBack()
    note(`You went back to an earlier version of ${name}`)
    turned()
  }
  if (!last)
    return (
      <button type="button" className="self-main" onClick={back}>
        Go back to this one
      </button>
    )
  return (
    <>
      <Copy thing={thing} />
      <button type="button" onClick={save}>
        {couldnt ? 'Couldn’t save it: try again' : 'Save as a file'}
      </button>
    </>
  )
}

/** To the other side of a card. */
function TurnOver({ thing }: { thing: Thing & Sided }) {
  const { faces } = thing
  const turn = () => {
    thing.turnTo(faces ? 'letter' : 'picture')
    turned()
  }
  return (
    <button type="button" className="self-main" onClick={turn}>
      {faces ? 'Turn to the letter' : 'Turn to the picture'}
    </button>
  )
}
function Takes({ thing, taste }: { thing: Thing; taste: Taste | null }) {
  const last = thing.at === thing.versions.length - 1
  const faces = hasSides(thing) && thing.faces
  return (
    <>
      {hasSides(thing) && <TurnOver thing={thing} />}
      {thing.at > 0 && thing.comparable && !faces && <Compares thing={thing} />}
      <Taken {...{ thing, last }} />
      {last && taste && <Looks thing={thing} taste={taste} />}
      {last && <Last thing={thing} faces={faces} />}
    </>
  )
}
/** Of how it is now, and not of an earlier version. */
const Last = ({ thing, faces }: { thing: Thing; faces: boolean }) => (
  <>
    <Away id={thing.id} />
    {!thing.compares && thing.how && <How thing={thing} faces={faces} />}
  </>
)
/** Where it is kept it can be thrown away. */
function Away({ id }: { id: string }) {
  const away = directorNow()?.away
  return (
    away && (
      <button type="button" onClick={() => away(id)}>
        Throw it away
      </button>
    )
  )
}
function Compares({ thing }: { thing: Thing }) {
  const compare = () => {
    thing.compare(!thing.compares)
    turned()
  }
  return (
    <button type="button" aria-pressed={thing.compares} onClick={compare}>
      {thing.compares ? 'Hide what changed' : 'See what changed'}
    </button>
  )
}
function How({ thing, faces }: { thing: Thing; faces: boolean }) {
  const marked = !faces && thing.el.querySelector('.self-yours') !== null
  return (
    <p className="self-quiet self-how">
      {marked && (
        <span className="self-key">
          <mark>Marked</mark> is what you said yourself.
        </span>
      )}
      {thing.how}
    </p>
  )
}

/** What is said by her name says it too, with what can be done: here it is once that is over. */
const SAYS: ReadonlySet<Mode> = new Set<Mode>(['write', 'check', 'think', 'speak', 'stuck', 'stopped', 'offline'])
/** It isn't as it was asked: it is gone on with, saved, or thrown away, whenever one comes back to it. */
function Left({ thing, at }: { thing: Thing; at: Mode }) {
  const director = directorNow()
  if (!thing.rests || SAYS.has(at)) return null
  const { id, rests } = thing
  return (
    <>
      <p className="self-of">{RESTS[rests]}</p>
      {rests !== 'later' && (
        <button type="button" className="self-main" onClick={() => director?.goesOn(id)}>
          {rests === 'unsaved' ? 'Save it again' : 'Go on with it'}
        </button>
      )}
      {rests === 'unsaved' && <Copy thing={thing} />}
      {rests === 'unfinished' && (
        <button type="button" onClick={() => director?.throws(id)}>
          Throw it away
        </button>
      )}
    </>
  )
}

/** The way out, where every panel has it: at its corner, before all that can be done with it. */
const Shut = () => (
  <button type="button" className="round has-tip" data-closes aria-label="Close" onClick={closes}>
    <Icon name="close" />
    <Tip label="Close" keys="Esc" side="top" />
  </button>
)
/** There is none while she makes it for the first time: there is nothing to close yet. */
const shuts = (thing: Thing, whole: boolean, { her }: Self): boolean =>
  whole || thing.id === TASTE || (thing.rests !== null && !SAYS.has(her?.is ?? 'rest'))

interface Props {
  box: Ref<HTMLElement>
  self: Self
  entries: readonly Entry[]
}
/** What can be done with it as it is, or with the part of it one is at. */
interface WholeProps extends Pick<Props, 'entries'> {
  thing: Thing
  part: string | null
  taste: Taste | null
}
function Whole({ thing, part, entries, taste }: WholeProps) {
  if (part !== null) return <Part {...{ part, entries }} />
  return (
    <>
      <Versions thing={thing} />
      <Takes thing={thing} taste={taste} />
    </>
  )
}
export function Beside({ box, self, entries }: Props) {
  const thing = self.things.find((one) => one.id === self.open)
  return (
    <aside ref={box} className="self-margin" aria-label="What you can do with it">
      {/* What can be done in a place is said there. */}
      {thing && !thing.isPlace && <Can {...{ thing, self, entries }} />}
    </aside>
  )
}
function Can({ thing, self, entries }: Omit<Props, 'box'> & { thing: Thing }) {
  const whole = thing.versions.length > 0 && thing.rests !== 'unsaved'
  const part = thing.at === thing.versions.length - 1 ? self.part : null
  return (
    <>
      {shuts(thing, whole, self) && <Shut />}
      {whole && <Whole {...{ thing, part, entries }} taste={self.taste} />}
      {!whole && <Left thing={thing} at={self.her?.is ?? 'rest'} />}
    </>
  )
}
