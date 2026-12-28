import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { settledPlan, faults, skyLine, waysLines } from '../plan-rules.mjs'
import { connectionOf, hourAt, inOrder, momentOf, openSky, traveller } from '../travel.mjs'

const DATE = '2027-01-02'
const iso = (hour) => momentOf(DATE, hour).toISOString()
/** As Google gives one: walk, train, walk over, train, walk. */
const ride = (from, to, leaves, arrives, line, type = 'HEAVY_RAIL') => ({
  staticDuration: '3600s',
  transitDetails: {
    stopDetails: {
      departureStop: { name: from },
      arrivalStop: { name: to },
      departureTime: iso(leaves),
      arrivalTime: iso(arrives),
    },
    transitLine: { nameShort: line, agencies: [{ name: 'Railway', uri: 'https://rail.example' }], vehicle: { type } },
    stopCount: 4,
  },
})
const walk = (minutes) => ({ staticDuration: `${String(minutes * 60)}s` })
const route = (...steps) => ({ legs: [{ steps }], localizedValues: { transitFare: { text: '€12.40' } } })

describe('a train as it was looked up', () => {
  it('has its hours, each ride, its changes and the ways on foot', () => {
    const is = connectionOf(
      route(
        walk(6),
        ride('Genova', 'Asti', 8.2, 9.5, 'R1'),
        walk(3),
        ride('Asti', 'Torino', 9.75, 10.25, 'R2'),
        walk(12),
      ),
      DATE,
    )
    assert.equal(is.leaves.toFixed(2), '8.20')
    assert.equal(is.arrives.toFixed(2), '10.25')
    assert.equal(is.changes, 1)
    assert.equal(is.before.toFixed(2), '0.10')
    assert.equal(is.after.toFixed(2), '0.20')
    assert.equal(is.fare, '€12.40')
    assert.deepEqual(
      is.rides.map(({ line, from, to }) => [line, from, to]),
      [
        ['R1', 'Genova', 'Asti'],
        ['R2', 'Asti', 'Torino'],
      ],
    )
  })
  it('is none where only a bus goes', () => {
    assert.equal(connectionOf(route(ride('A', 'B', 8, 9, '12', 'BUS')), DATE), null)
  })
  it('counts on over midnight', () => {
    assert.equal(hourAt(DATE, momentOf('2027-01-03', 0.5)), 24.5)
  })
  it('stands once each, in the order they go', () => {
    const [a, b] = [9, 8].map((hour) => connectionOf(route(ride('A', 'B', hour, hour + 1, 'R')), DATE))
    assert.deepEqual(
      inOrder([a, b, a, null], 't').map(({ id, leaves }) => [id, leaves]),
      [
        ['t1', 8],
        ['t2', 9],
      ],
    )
  })
  it('leaves out one that changes more and takes longer', () => {
    const direct = connectionOf(route(ride('A', 'C', 9, 11, 'IC')), DATE)
    const changed = connectionOf(route(ride('A', 'B', 8.5, 9.5, 'R'), ride('B', 'C', 10, 11.5, 'R')), DATE)
    const sooner = connectionOf(route(ride('A', 'B', 8, 9, 'R'), ride('B', 'C', 9.25, 10, 'R')), DATE)
    assert.deepEqual(
      inOrder([direct, changed, sooner], 't').map(({ leaves }) => leaves),
      [8, 9],
    )
  })
})

const hourly = {
  time: Array.from({ length: 24 }, (_, i) => `${DATE}T${String(i).padStart(2, '0')}:00`),
  temperature_2m: Array.from({ length: 24 }, (_, i) => i / 2 - 6),
  weather_code: Array.from({ length: 24 }, (_, i) => (i < 12 ? 0 : 73)),
  precipitation_probability: Array.from({ length: 24 }, () => 40),
  wind_speed_10m: Array.from({ length: 24 }, () => 5),
  snowfall: Array.from({ length: 24 }, (_, i) => (i < 12 ? 0 : 0.5)),
  snow_depth: Array.from({ length: 24 }, () => 0.374),
}
describe('the sky of a day', () => {
  it('is told by the hour, with the snow in centimetres', () => {
    const is = openSky({ hourly, elevation: 1500 }, DATE)
    assert.equal(is.hours[0].hour, 7)
    assert.equal(is.hours.at(-1).hour, 21)
    assert.deepEqual(is.snow, { depth: 37, falls: 6 })
    assert.match(skyLine(is), /^-2 to 5 degrees, mostly snow, snow from 12:00 to 22:00, 37 cm of snow/u)
  })
})

const answers = (is) => async (url, more) => {
  const found = Object.entries(is).find(([part]) => url.includes(part))?.[1]
  const value = typeof found === 'function' ? found(url, more) : found
  return {
    ok: value !== undefined,
    status: value === undefined ? 403 : 200,
    json: async () => value ?? { error: { status: 'PERMISSION_DENIED' } },
  }
}
const now = () => momentOf('2026-12-26', 22)
describe('who is asked', () => {
  const free = {
    'geocoding-api': { results: [{ latitude: 44.2, longitude: 7.7 }] },
    'project-osrm': { routes: [{ duration: 5400, distance: 98_400, geometry: '_p~iF~ps|U' }] },
    'open-meteo.com/v1/forecast': { hourly, elevation: 1500 },
  }
  it('is OpenStreetMap and Open-Meteo without a key, and no train is known', async () => {
    const is = traveller({ key: '', get: answers(free), now })
    const at = await is.locates('Prato Nevoso, Cuneo, Italy')
    assert.deepEqual([at.lat, at.lng], [44.2, 7.7])
    const way = await is.drives(at, at, momentOf(DATE, 8))
    assert.deepEqual([way.hours, way.km, way.traffic, way.source.name], [1.5, 98, false, 'OpenStreetMap, OSRM'])
    assert.equal(await is.trains(at, at, { there: DATE, back: DATE }), null)
    assert.equal((await is.sky(at, DATE)).source.name, 'Open-Meteo')
  })
  it('is the town that is where they said', async () => {
    const results = [
      { name: 'Turin', latitude: 34, longitude: -83, country: 'United States' },
      { name: 'Turin', latitude: 45, longitude: 7.7, country: 'Italy', admin1: 'Piedmont' },
    ]
    const is = traveller({ key: '', get: answers({ 'geocoding-api': { results } }), now })
    assert.equal((await is.locates('Turin, Piedmont, Italy')).lat, 45)
  })
  it('is in the country they named, in whatever language, or nowhere', async () => {
    const abroad = [{ name: 'Génova', latitude: 4.2, longitude: -75.8, country: 'Colombia', country_code: 'CO' }]
    const home = [{ name: 'Genoa', latitude: 44.4, longitude: 8.9, country: 'Italy', country_code: 'IT' }]
    const finds = (results) => traveller({ key: '', get: answers({ 'geocoding-api': { results } }), now })
    assert.equal(await finds(abroad).locates('Génova, Italia'), null)
    assert.equal((await finds([...abroad, ...home]).locates('Génova, Italia')).lat, 44.4)
    // No country was named: the larger of them.
    const two = [
      { name: 'Springfield', latitude: 1, longitude: 1, country: 'United States', population: 60_000 },
      { name: 'Springfield', latitude: 2, longitude: 2, country: 'United States', population: 160_000 },
    ]
    assert.equal((await finds(two).locates('Springfield')).lat, 2)
  })
  it('is a museum too, and a town by either of its names, only where they said it is', async () => {
    const one = (name, city, country, lng, lat) => ({
      properties: { name, city, country },
      geometry: { coordinates: [lng, lat] },
    })
    const finds = (url) => ({
      features: url.includes('Mario')
        ? [one('Trattoria Da Mario', 'Frankfurt', 'Germany', 8.7, 50.2)]
        : [one('Genoa', undefined, 'Italy', 8.93, 44.41)],
    })
    const results = [{ name: 'Florence', latitude: 43.8, longitude: 11.3, country: 'Italy' }]
    const is = traveller({ key: '', get: answers({ photon: finds, 'geocoding-api': { results } }), now })
    assert.equal((await is.locates('Genova, Italy')).lat, 44.41)
    // It is in another town than they said: then the town they said is all that is known.
    assert.equal((await is.locates('Trattoria da Mario, Florence')).lat, 43.8)
  })
  it('is reckoned on foot and by bike as well', async () => {
    const asked = []
    const get = async (url) => {
      asked.push(url)
      return {
        ok: true,
        status: 200,
        json: async () => ({ routes: [{ duration: 7200, distance: 9100, geometry: 'a' }] }),
      }
    }
    const is = await traveller({ key: '', get, now }).goes('foot', { lat: 1, lng: 2 }, { lat: 3, lng: 4 })
    assert.deepEqual([is.hours, is.km], [2, 9])
    assert.match(asked[0], /routed-foot\/route\/v1\/driving\/2,1;4,3/u)
  })
  it('is somebody else where Google refuses, and what it refuses is told without the key', async () => {
    const notes = []
    const is = traveller({ key: 'secret', get: answers(free), now, note: (what) => notes.push(what) })
    const way = await is.drives({ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, momentOf(DATE, 8))
    assert.equal(way.source.name, 'OpenStreetMap, OSRM')
    assert.equal((await is.checks()).Routes, 'routes: 403 PERMISSION_DENIED')
    assert.ok(notes.length > 0 && !notes.join().includes('secret'))
  })
  it('gives no forecast for a day that is too far away', async () => {
    assert.equal(await traveller({ key: '', get: answers(free), now }).sky({ lat: 1, lng: 1 }, '2027-02-20'), null)
  })
  it('takes only trains home that are in time', async () => {
    const back = (_, { body }) => {
      const asked = JSON.parse(body)
      const base = asked.arrivalTime ? 17 : 8
      return { routes: [0, 2].map((more) => route(ride('A', 'B', base + more, base + more + 1.9, 'R'))) }
    }
    const is = traveller({ key: 'k', get: answers({ 'routes.googleapis': back }), now })
    const { trains } = {
      trains: await is.trains({ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { there: DATE, back: DATE, by: 20 }),
    }
    assert.deepEqual(
      trains.back.map(({ leaves }) => leaves),
      [17],
    )
    assert.deepEqual(
      trains.there.map(({ leaves }) => leaves),
      [8, 10],
    )
  })
})

const days = [{ date: DATE, name: 'Saturday 2' }]
const block = (is) => ({
  id: 'new',
  name: 'x',
  note: '',
  kind: 'thing',
  by: 'none',
  said: false,
  look: 'own',
  day: 0,
  from: 11,
  len: 2,
  place: null,
  train: null,
  ...is,
})
const source = { name: 'Google Maps', url: 'https://www.google.com/maps' }
const trainsOf = (called, ...hours) =>
  hours.map((leaves, i) => ({
    id: `${called}${String(i + 1)}`,
    leaves,
    arrives: leaves + 1.9,
    changes: 0,
    before: 0.1,
    after: 0.1,
    fare: '',
    rides: [{ line: `R${String(i)}`, from: 'A', to: 'B' }],
  }))
describe('a day round what was looked up', () => {
  const trains = { there: trainsOf('t', 7.9, 8.9), back: trainsOf('r', 16.8, 17.8) }
  const ways = { by: 'train', hours: 2.1, trains, source }
  const plan = (blocks, found) =>
    settledPlan({ title: 't', why: 'w', blocks }, { found: { places: [], ...found }, days, said: '' })
  it('goes when the train goes, by its id or by the nearest hour', () => {
    const is = plan(
      [
        block({ kind: 'there', by: 'train', from: 8, train: 't2' }),
        block({}),
        block({ kind: 'back', by: 'train', from: 17 }),
      ],
      { ways },
    )
    const [there, , back] = is.blocks
    assert.deepEqual([there.from, there.state, there.train], [8.9, 'looked', 't2'])
    assert.deepEqual([back.from, back.state, back.train], [16.8, 'looked', 'r1'])
  })
  it('sets off as long before as the drive takes', () => {
    const car = { by: 'car', hours: 1.35, km: 98, source }
    const is = plan([block({ kind: 'there', by: 'car', from: 9, len: 1 }), block({})], { ways: car })
    assert.deepEqual([is.blocks[0].from, is.blocks[0].len, is.blocks[0].state], [8.5, 1.5, 'looked'])
    assert.match(waysLines(car), /1 h 21 by car, 98 km/u)
  })
  it('is wrong where they are home too late', () => {
    const compared = { wants: { leave: null, backBy: 18 } }
    const is = plan([block({}), block({ kind: 'back', by: 'train', from: 17, train: 'r1' })], { ways, compared })
    assert.match(faults(is).join(' '), /home by 18:00, and not at 18:42/u)
  })
})
