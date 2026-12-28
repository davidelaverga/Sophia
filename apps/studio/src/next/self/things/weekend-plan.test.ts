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

  it('keeps to the hours of each day, and says which they are', () => {
    const open = [
      { day: 0, from: 10, until: 18 },
      { day: 2, from: 10, until: 13 },
    ]
    const of = plan({ walk: { open } })
    assert.match(
      refuses(to('walk', 1, 14), of).why,
      /closed on Saturday. It’s open Friday 10:00 to 18:00, Sunday 10:00 to 13:00/u,
    )
    assert.match(refuses(to('walk', 0, 17), of).why, /On Friday it’s open 10:00 to 18:00/u)
    assert.equal(fits(of, to('walk', 0, 15)).no, false)
  })
  it('moves nothing out of its hours to make room', () => {
    const of = plan({ walk: { open: [{ day: 0, from: 16, until: 18 }] } })
    assert.match(refuses(to('dinner', 0, 15.5), of).why, /^The walk would have to make way/u)
  })
  it('says of a way that is no train how one goes', () => {
    const goes = { leaves: 'You leave', arrives: 'You get there', why: 'Tell me when you want to leave instead.' }
    const of = plan({ train: { goes }, home: { goes } })
    assert.deepEqual(
      [refuses(to('train', 0, 12), of).says, refuses(to('train', 0, 12), of).why],
      ['You leave at 10:00', goes.why],
    )
    assert.match(refuses(to('lunch', 0, 11), of).why, /^You get there at 12:00/u)
    assert.equal(refuses(to('breakfast', 2, 12), of).says, 'You’d be on the way home')
  })
  it('tells the quarters as well', () => assert.equal(clock(8.25), '8:15'))
})

describe('what is done at home', () => {
  const at = { day: 1, from: 17.5, len: 2.5 }
  const week: Plan = {
    days: ['Sat 9', 'Fri 15', 'Sat 16'],
    hours: { from: 9, to: 21 },
    blocks: [
      { id: 'make', day: 0, from: 10, len: 3, name: 'Make the gears', home: true, sure: true },
      { id: 'train', ...at, name: 'Train', kind: 'train', way: 'there', sure: true },
    ],
  }
  it('is done before they leave, also on that day', () => {
    assert.equal(fits(week, { id: 'make', day: 1, from: 10 }).no, false)
  })
  it('isn’t, once they have left', () => {
    for (const late of [
      { day: 1, from: 16 },
      { day: 2, from: 10 },
    ]) {
      const is = fits(week, { id: 'make', ...late })
      assert.equal(is.no && is.says, 'You’ll have left by then')
    }
  })
})
