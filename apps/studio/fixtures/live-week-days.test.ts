import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { daysAround, firstSeen, hourOf, weekAt } from './live-week-days.ts'

describe('the days of a calendar', () => {
  it('has today and tomorrow in it, also when the week they mean begins later', () => {
    const { days, week } = daysAround('2026-12-26', '2026-12-28', 7)
    assert.deepEqual([days[0]?.name, days[1]?.name], ['Saturday 26', 'Sunday 27'])
    assert.deepEqual([days[week.from]?.name, days[week.to]?.name], ['Monday 28', 'Sunday 3'])
    assert.equal(days.at(-1)?.name.split(' ')[0], 'Sunday')
    assert.deepEqual(firstSeen(week, 0), { from: 0, to: 8 })
  })
  it('begins with the Monday of a week that has begun', () => {
    const { days, week } = daysAround('2026-12-30', '2026-12-28', 7)
    assert.equal(days[0]?.date, '2026-12-28')
    assert.deepEqual(week, { from: 0, to: 6 })
    assert.deepEqual(firstSeen(week, 2), { from: 0, to: 6 })
  })
  it('goes on as far as another week they mean, and its days stay the same ones', () => {
    const { days } = daysAround('2026-12-30', '2026-12-28', 7)
    const next = weekAt(days, '2027-02-08', 7)
    assert.equal(next?.days[0]?.date, '2026-12-28')
    assert.equal(next?.days[next.week.from]?.date, '2027-02-08')
    assert.equal(weekAt(days, '2026-12-01', 7), null)
  })
  it('knows the hour where they are', () => {
    const now = new Date(2026, 11, 26, 22, 30)
    assert.equal(hourOf(now), 22.5)
  })
})
