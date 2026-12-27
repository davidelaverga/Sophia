import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Compared, Spot, Wants } from './live-ask.ts'
import { chooses, factsOf, points, took } from './live-trip-rules.ts'

const source = { name: '', url: '' }
const spot = (id: string, hours: number | null, depth: number | null): Spot => ({
  id,
  name: id,
  town: id,
  what: '',
  news: '',
  newsSource: '',
  snow: 'unknown',
  source: '',
  at: null,
  way: hours === null ? null : { by: 'car', hours, km: 1, line: '', traffic: true, source },
  sky: {
    hours: [{ hour: 12, temp: -2.4, sky: 'clear', wet: null, wind: null }],
    snow: depth === null ? null : { depth, falls: 0 },
    height: null,
    source,
    snowSource: null,
  },
})
const wants: Wants = {
  what: 'Hike',
  size: 'day',
  things: [],
  arriveBy: null,
  isExact: false,
  breaks: [],
  nights: 'unknown',
  homeFrom: null,
  free: false,
  isFixed: false,
  where: '',
  home: 'Genova',
  by: 'car',
  limit: null,
  needs: 'snow',
  leave: null,
  backBy: null,
  wishes: [],
}
const of = (is: Partial<Wants>, ...spots: Spot[]): Compared => ({
  wants: { ...wants, ...is },
  home: null,
  spots,
  looked: '',
})
const [near, bare, far] = [spot('near', 1.4, 30), spot('bare', 0.8, 0), spot('far', 2.5, 90)]

describe('which place it is', () => {
  it('is the nearest that has the snow, and says where that is only a forecast', () => {
    const is = chooses(of({}, far, bare, near))
    assert.deepEqual([is.spot?.id, is.isWhole], ['near', true])
    assert.match(is.but, /only reckoned by the forecast/u)
  })
  it('takes a place that reports snow before a nearer one where it is only reckoned, unless that is much farther', () => {
    const reports = { ...spot('reports', 1.9, 20), snow: 'yes' as const }
    assert.deepEqual([chooses(of({}, near, reports)).spot?.id, chooses(of({}, near, reports)).but], ['reports', ''])
    assert.equal(chooses(of({}, near, { ...reports, ...spot('reports', 3, 20), snow: 'yes' })).spot?.id, 'near')
  })
  it('is the nearest with snow, and says so, where none within the limit has any', () => {
    const is = chooses(of({ limit: 1 }, far, bare, near))
    assert.deepEqual([is.spot?.id, is.isWhole], ['near', false])
    assert.match(is.but, /Within 1 h none .* enough snow\. The nearest one that has takes 1 h 24/u)
  })
  it('is within the limit where that is all they want', () => {
    assert.equal(chooses(of({ limit: 1, needs: 'none' }, far, near, bare)).spot?.id, 'bare')
  })
  it('says how far it is where all are too far, and that is all that is wrong', () => {
    const is = chooses(of({ limit: 1, needs: 'none' }, far, near))
    assert.deepEqual([is.spot?.id, is.isWhole], ['near', false])
    assert.match(is.but, /1 h 24 away/u)
  })
  it('believes the page of a resort before the model', () => {
    const is = { ...bare, snow: 'yes' as const }
    assert.equal(chooses(of({ limit: 1 }, far, is, near)).spot?.id, 'bare')
    assert.deepEqual(factsOf(is, 'snow').slice(1, 2), ['snow reported from there'])
  })
  it('never takes what isn’t known for snow', () => {
    const is = chooses(of({}, spot('unknown', 0.5, null)))
    assert.equal(is.isWhole, false)
    assert.match(is.but, /couldn’t find out/u)
  })
  it('takes one whose way was not found last of all', () => {
    assert.equal(chooses(of({ needs: 'none' }, spot('lost', null, 10), far)).spot?.id, 'far')
  })
})
describe('what is said of one', () => {
  it('has the way, the snow and the degrees', () => {
    assert.deepEqual(factsOf(near, 'snow'), ['1 h 24 by car', 'about 30 cm of snow by the forecast', '-2 to -2°'])
    assert.deepEqual([took(0.98), took(1), took(1.996)], ['59 min', '1 h', '2 h'])
  })
})
it('reads the line of a route', () => {
  assert.deepEqual(points('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [
    [38.5, -120.2],
    [40.7, -120.95],
    [43.252, -126.453],
  ])
  assert.deepEqual(points(''), [])
})
