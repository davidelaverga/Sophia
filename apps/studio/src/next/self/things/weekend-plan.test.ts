import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  clock,
  dayName,
  fits,
  within,
  type Block,
  type Fits,
  type Move,
  type Plan,
  type Refused,
} from './weekend-plan.ts'

const block = (id: string, day: number, from: number, len: number, more: Partial<Block> = {}): Block => ({
  id,
  day,
  from,
  len,
  name: `The ${id}`,
  sure: true,
  ...more,
})
const plan = (more: Partial<Record<string, Partial<Block>>> = {}): Plan => ({
  days: ['Friday 5', 'Saturday 6', 'Sunday 7'],
  hours: { from: 9, to: 22 },
  blocks: [
    block('train', 0, 10, 2, { kind: 'train', way: 'there' }),
    block('lunch', 0, 12.5, 1.5),
    block('walk', 0, 16, 2),
    block('dinner', 0, 20, 1.5),
    block('market', 1, 9.5, 1.5, { opens: { day: 1, until: 14 } }),
    block('rest', 1, 12, 5, { kind: 'free' }),
    block('supper', 1, 19, 2),
    block('breakfast', 2, 10, 1.5),
    block('home', 2, 13, 2, { kind: 'train', way: 'back' }),
  ].map((b) => ({ ...b, ...more[b.id] })),
})
const to = (id: string, day: number, from: number): Move => ({ id, day, from })
const refuses = (move: Move, of: Plan = plan()): Refused => {
  const is = fits(of, move)
  if (!is.no) assert.fail(`${move.id} fits there`)
  return is
}
const takes = (move: Move, of: Plan = plan()): Fits => {
  const is = fits(of, move)
  if (is.no) assert.fail(is.says)
  return is
}

describe('what a move does to the rest', () => {
  it('leaves the rest where it is while there is room', () => {
    assert.deepEqual([...takes(to('dinner', 0, 18)).moved], [])
    // One right after another isn't one over another.
    assert.deepEqual([...takes(to('walk', 0, 14)).moved], [])
    assert.deepEqual([...takes(to('dinner', 0, 14.5)).moved], [])
  })

  it('has whatever it falls on begin once it ends, in the order of the day', () => {
    assert.deepEqual([...takes(to('dinner', 0, 13)).moved], [['lunch', 14.5]])
    // What was pushed pushes what comes next, and no further than it has to.
    const near = plan({ walk: { from: 14 } })
    assert.deepEqual(
      [...takes(to('dinner', 0, 13), near).moved],
      [
        ['lunch', 14.5],
        ['walk', 16],
      ],
    )
  })

  it('moves nothing of another day', () => {
    // It leaves Friday, where the walk begins at the hour the supper does on Saturday.
    const same = plan({ walk: { from: 19 }, dinner: { from: 14 } })
    assert.deepEqual([...takes(to('lunch', 1, 18), same).moved], [['supper', 19.5]])
  })

  it('goes over what is free: that is the room there is', () => {
    assert.deepEqual([...takes(to('supper', 1, 13)).moved], [])
  })
})

describe('why a move can’t be', () => {
  it('a train leaves when it leaves, or that isn’t known yet', () => {
    const known = refuses(to('train', 0, 12))
    assert.equal(known.says, 'The train leaves at 10:00')
    assert.match(known.why, /timetable/)
    assert.match(refuses(to('train', 0, 12), plan({ train: { sure: false } })).why, /isn’t checked yet/)
  })

  it('what isn’t always open is only there while it is', () => {
    const { says, why } = refuses(to('market', 0, 16))
    assert.equal(says, 'The market can’t go there')
    assert.equal(why, 'It’s only open on Saturday, until 14:00. I left it where it was.')
    assert.equal(refuses(to('market', 1, 13)).says, says)
    takes(to('market', 1, 12.5))
  })

  it('nobody is there before the train gets in', () => {
    const { says, why } = refuses(to('lunch', 0, 11.5))
    assert.equal(says, 'You aren’t there yet at that time')
    assert.match(why, /gets in at 12:00/)
    takes(to('lunch', 0, 12))
  })

  it('and what makes way is never the train', () => {
    const { says, why } = refuses(to('supper', 2, 10))
    assert.equal(says, 'The supper can’t go there')
    assert.match(why, /would run into the train at 13:00/)
  })
  it('nor once the train home has left', () => {
    const { says, why } = refuses(to('walk', 2, 11.5))
    assert.equal(says, 'You’d be on the train home')
    assert.match(why, /on Sunday at 13:00/)
    takes(to('dinner', 2, 11.5))
  })

  it('a day ends when it ends, with all that was pushed', () => {
    const { says, why } = refuses(to('walk', 1, 18.5))
    assert.equal(says, 'It doesn’t fit there')
    assert.equal(why, 'Saturday would go on past 22:00. I left it where it was.')
  })
})

describe('where it is let go', () => {
  it('is within the weekend, and whole within the day', () => {
    const [walk, of] = [block('walk', 0, 16, 2), plan()]
    assert.deepEqual(within(of, walk, to('walk', -1, 3)), to('walk', 0, 9))
    assert.deepEqual(within(of, walk, to('walk', 5, 21.5)), to('walk', 2, 20))
    assert.deepEqual(within(of, walk, to('walk', 1, 12.5)), to('walk', 1, 12.5))
  })

  it('is said by the hour, and by the day’s own name', () => {
    assert.equal(clock(9), '9:00')
    assert.equal(clock(10.5), '10:30')
    assert.equal(dayName(['Friday 5'], 0), 'Friday')
    assert.equal(dayName(['Friday 5'], 3), '')
  })
})
