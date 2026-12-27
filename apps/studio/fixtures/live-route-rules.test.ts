import assert from 'node:assert/strict'
import { test } from 'node:test'
import { embedOf, full, isAsLong, isSameWay, linkOf, short, wayInWords, type WayAsked } from './live-route-rules.ts'

const way: WayAsked = { from: 'Genoa, Italy', to: 'Prato Nevoso, Cuneo, Italy', stops: [], by: 'car', without: [] }
const of = (url: string) => new URL(url)

test('a way is asked of the map in the page as its service wants it', () => {
  const is = of(embedOf({ ...way, stops: ['Mondovì, Italy', 'Ceva, Italy'], without: ['motorway', 'tolls'] }, 'k&1'))
  assert.equal(`${is.origin}${is.pathname}`, 'https://www.google.com/maps/embed/v1/directions')
  assert.equal(is.searchParams.get('key'), 'k&1')
  assert.equal(is.searchParams.get('waypoints'), 'Mondovì, Italy|Ceva, Italy')
  assert.equal(is.searchParams.get('avoid'), 'highways|tolls')
  assert.equal(is.searchParams.get('mode'), 'driving')
})
test('by train nothing is avoided and nobody stops', () => {
  const is = of(embedOf({ ...way, by: 'train', stops: ['Ceva'], without: ['tolls'] }, 'k'))
  assert.equal(is.searchParams.get('mode'), 'transit')
  assert.equal(is.searchParams.has('waypoints') || is.searchParams.has('avoid'), false)
})
test('the same way opens in Google Maps without a key', () => {
  const is = of(linkOf({ ...way, stops: ['Ceva'], without: ['motorway', 'ferry'] }))
  assert.equal(is.searchParams.get('api'), '1')
  assert.equal(is.searchParams.get('travelmode'), 'driving')
  assert.equal(is.searchParams.get('avoid'), 'highways,ferries')
  assert.equal(is.searchParams.has('key'), false)
})
test('it is said in few words', () => {
  assert.equal(wayInWords(way), 'from Genoa to Prato Nevoso by car')
  assert.equal(
    wayInWords({ ...way, stops: ['Ceva, Italy'], without: ['motorway'] }),
    'from Genoa to Prato Nevoso by car, with a stop in Ceva, without the motorway',
  )
  assert.equal(short('Prato Nevoso, Cuneo, Italy'), 'Prato Nevoso')
  assert.equal(full('Prato Nevoso', 'Prato Nevoso, Cuneo, Italy'), 'Prato Nevoso, Cuneo, Italy')
  assert.equal(full('Il Rifugio', 'Prato Nevoso, Italy'), 'Il Rifugio, Prato Nevoso, Italy')
})
test('the same way is known as the same', () => {
  assert.equal(isSameWay(way, { ...way }), true)
  assert.equal(isSameWay(way, { ...way, by: 'foot' }), false)
  assert.equal(isAsLong({ hours: 1.5, km: 90, over: 'A' }, { hours: 1.51, km: 90, over: 'B' }), true)
  assert.equal(isAsLong(null, { hours: 1, km: 1, over: '' }), false)
})
