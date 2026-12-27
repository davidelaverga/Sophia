import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lenOf, settledBrief, stopsOn } from '../brief.mjs'
import { chooser, intoWay, isOut, pictureIn, pictureOf } from '../options.mjs'
import { settledPlan } from '../plan-rules.mjs'
import { pointOn, pointsOf } from '../see.mjs'
import { takes } from '../table.mjs'

const page = (html, status = 200, headers = {}) =>
  new Response(status >= 300 && status < 400 ? null : html, {
    status,
    headers: { 'content-type': 'text/html', ...headers },
  })
const thinks = (by) =>
  Object.fromEntries(
    Object.entries(by).map(([name, all]) => [
      name,
      { probabilities: Object.entries(all).map(([value, probability]) => ({ value, probability })) },
    ]),
  )

describe('a stop on the way', () => {
  const wants = {
    breaks: [
      { name: 'Break', len: 0.25, way: 'back', place: '' },
      {
        name: 'Lunch',
        len: 0.75,
        way: 'there',
        place: 'Area Esino Est',
        at: { town: 'Italy', source: 'https://example.org/', after: 1.44, of: 5.1, km: 471, key: 'k' },
      },
    ],
  }
  it('makes the way as long as it takes with it, and has its hour in it', () => {
    assert.equal(lenOf(wants, 4.9, 'there'), 6)
    assert.equal(lenOf(wants, 4.9, 'back'), 5.25)
    assert.deepEqual(stopsOn(wants, 'there'), [
      { name: 'Lunch', place: 'Area Esino Est', after: 1.5, len: 0.75, source: 'https://example.org/' },
    ])
    assert.deepEqual(stopsOn(wants, 'back'), [])
  })
  it('stands in the way of the plan, which goes on for that long', () => {
    const days = [{ date: '2027-01-02', name: 'Sat 2' }]
    const way = {
      id: 'b1',
      name: 'Drive to Ancona',
      kind: 'there',
      by: 'car',
      look: 'own',
      day: 0,
      from: 9,
      len: 5,
      note: '',
      place: null,
    }
    const found = {
      places: [],
      days,
      ways: { by: 'car', hours: 4.9, km: 465, source: { url: 'https://www.google.com/maps' } },
      compared: { wants: { ...wants, things: [], leave: null, isExact: false } },
    }
    const [b] = settledPlan({ title: 'Dinner', why: '', blocks: [way] }, { found, days }).blocks
    // They still get there at two, and set off an hour earlier.
    assert.deepEqual(
      [b.from, b.len, b.stops?.[0]?.place, b.note],
      [8, 6, 'Area Esino Est', '471 km, with a 45-minute stop'],
    )
  })
  it('stays where it was found as long as it is the same place', () => {
    const told = {
      told: [],
      what: 'Dinner',
      size: 'only',
      things: [],
      isFixed: true,
      where: 'Ancona',
      home: 'Genoa',
      by: 'car',
      limit: null,
      needs: 'none',
      arriveBy: null,
      leave: null,
      isExact: false,
      nights: 'none',
      homeFrom: null,
      backBy: null,
      free: false,
      wishes: [],
    }
    const again = (place) =>
      settledBrief(
        { ...told, breaks: [{ name: 'Lunch', len: 1, way: 'there', place }] },
        {},
        { was: { ...wants, things: [] } },
      ).breaks[0]
    assert.equal(again('area Esino Est').at?.after, 1.44)
    assert.equal(again('Area Conero Ovest').at, undefined)
    assert.equal(again('').at, undefined)
  })
  it('is looked for where they are at that hour', () => {
    assert.equal(intoWay({ seeks: 'lunch', leaves: 9, hours: 5 }), 4)
    assert.equal(intoWay({ seeks: 'lunch', leaves: 12.75, hours: 5 }), 1)
    assert.equal(intoWay({ seeks: 'coffee', leaves: 9, hours: 5 }), 2.25)
    assert.equal(intoWay({ seeks: 'lunch', at: 14.5, leaves: 12.5, hours: 5 }), 2)
    assert.deepEqual(pointsOf('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ])
    assert.equal(pointOn('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 0.2)?.lat, 40.7)
    assert.equal(pointOn('', 0.5), null)
  })
})

describe('the picture a page gives for a link to it', () => {
  it('is the one it names, from the web and nowhere else', () => {
    assert.equal(
      pictureIn('<meta property="og:image" content="/sea.jpg?a=1&amp;b=2">', 'https://example.org/x'),
      'https://example.org/sea.jpg?a=1&b=2',
    )
    assert.equal(
      pictureIn("<meta content='https://cdn.example.org/a.webp' name='twitter:image'>", 'https://example.org/'),
      'https://cdn.example.org/a.webp',
    )
    assert.equal(
      pictureIn('<meta property="og:image" content="https://example.org/logo.png">', 'https://example.org/'),
      '',
    )
    assert.equal(pictureIn('<meta property="og:image" content="http://127.0.0.1/a.jpg">', 'https://example.org/'), '')
    for (const url of [
      'http://localhost/',
      'http://127.0.0.1/',
      'http://[::1]/',
      'file:///etc/passwd',
      'http://printer.local/',
      'http://a.example.org:8080/',
      'https://me:pw@example.org/',
      'http://intranet/',
    ])
      assert.equal(isOut(url), false, url)
    assert.equal(isOut('https://www.example.org/a'), true)
  })
  it('is asked of no address in this house, also where a page sends one there', async () => {
    const asked = []
    const get = (url) => {
      asked.push(url)
      return Promise.resolve(page('', 302, { location: 'http://192.168.1.1/admin' }))
    }
    assert.equal(await pictureOf('https://example.org/', get), '')
    assert.deepEqual(asked, ['https://example.org/'])
    assert.equal(await pictureOf('https://example.org/', () => Promise.reject(new Error('no'))), '')
  })
})

describe('some next to each other', () => {
  const found = (names, on = {}) => ({
    is: {
      options: names.map((name) => ({
        name,
        town: 'Ancona, Italy',
        what: 'A place.',
        facts: ['Fish'],
        best: '',
        but: '',
        on: on[name] ?? 'off',
        source: name === 'Invented' ? 'https://nowhere.example/' : 'https://example.org/',
      })),
    },
    seen: new Set(),
  })
  const by = (names, reckoned = () => Promise.resolve({ facts: null, line: '' }), { told = {}, on = {} } = {}) =>
    chooser({
      shaped: () =>
        Promise.resolve({
          title: 'Dinner in Ancona',
          kind: 'place',
          seeks: 'fish',
          where: 'Ancona',
          names: [],
          many: 3,
          rows: ['Kitchen', 'Price'],
          for: 'trip',
          ask: '',
          answers: [],
          ...told,
        }),
      searched: () => Promise.resolve(found(names, on)),
      talk: () => '',
      model: 'm',
      travel: { locates: (name) => Promise.resolve({ id: `g-${name.split(',')[0]}`, url: '' }) },
      reckoned,
      seenOnly: (url) => (url.includes('nowhere') ? '' : url),
      get: () => Promise.resolve(page('<meta property="og:image" content="https://example.org/sea.jpg"></head>')),
    })
  it('has only what a page tells of, each with its number, its place on Google’s card and an answer to every question', async () => {
    const is = await by(['Da Leo', 'Invented', 'Sole']).options({ lines: [], latest: '' })
    assert.deepEqual(
      is.options.map(({ id, name, place, picture, facts }) => [id, name, place, picture, facts]),
      [
        ['o1', 'Da Leo', 'g-Da Leo', '', ['Fish', '']],
        ['o2', 'Sole', 'g-Sole', '', ['Fish', '']],
      ],
    )
  })
  it('looks for nothing where it is a stop on a drive, or where one thing has to be known first', async () => {
    const stop = await by(['Da Leo'], undefined, { told: { for: 'stop' } }).options({ lines: [], latest: '' })
    assert.deepEqual([stop.for, stop.seeks, stop.options], ['stop', 'fish', []])
    const open = { told: { ask: 'Is the dog coming along?', answers: ['Yes', 'No'] } }
    const first = await by(['Da Leo'], undefined, open).options({ lines: [], latest: '' })
    assert.deepEqual([first.ask, first.answers, first.options], ['Is the dog coming along?', ['Yes', 'No'], []])
    // It is asked only once.
    const then = await by(['Da Leo'], undefined, open).options({ lines: [], latest: '', asked: true })
    assert.deepEqual([then.ask, then.options.length], [undefined, 1])
  })
  const way = { from: 'Genoa', to: 'Ancona', stops: [], by: 'car', without: [] }
  /** So many hours there, and so much longer with it, for each by its name. */
  const drive =
    (all) =>
    ({ stops }) => {
      const [after, adds] = all[stops[0]?.split(',')[0]] ?? [5, 0]
      const legs = stops.length === 0 ? [5] : [after, 5 + adds - after]
      return Promise.resolve({ line: '', facts: { hours: 5 + adds, km: 465, over: 'A14', legs } })
    }
  it('stays on the motorway where they want no detour, however near something else lies', async () => {
    const all = { 'Area Esino Est': [1.4, 0.09], 'Outlet Village': [1.3, 0.02], 'Area Conero Est': [1.6, 0.6] }
    const on = { 'Area Esino Est': 'motorway', 'Area Conero Est': 'motorway' }
    const asked = { way, seeks: 'lunch', after: 1.25, most: 1.5, leaves: 12.75 }
    const none = await by(Object.keys(all), drive(all), { on }).stops({ ...asked, detour: 'none' })
    assert.deepEqual(
      none.options.map(({ name, facts }) => [name, facts.slice(0, 2)]),
      [['Area Esino Est', ['about 14:10', 'none, on the motorway']]],
    )
    assert.equal(none.further, 2)
    const short = await by(Object.keys(all), drive(all), { on }).stops({ ...asked, detour: 'short' })
    assert.deepEqual(
      short.options.map(({ name, facts }) => [name, facts[1]]),
      [
        ['Area Esino Est', 'none, on the motorway'],
        ['Outlet Village', 'under 3 minutes'],
      ],
    )
  })
  it('says of a stop that comes later than they wanted by how much, and has it after the others', async () => {
    const all = { 'Area Esino Est': [1.65, 0], 'Area Conero Ovest': [1.2, 0] }
    const on = { 'Area Esino Est': 'motorway', 'Area Conero Ovest': 'motorway' }
    const is = await by(Object.keys(all), drive(all), { on }).stops({ way, seeks: 'lunch', most: 1.5, leaves: 13 })
    assert.deepEqual(
      is.options.map(({ name, but }) => [name, but]),
      [
        ['Area Conero Ovest', ''],
        ['Area Esino Est', '1 h 40 after you leave, and you wanted 1 h 30 at most'],
      ],
    )
    assert.equal(intoWay({ after: 1.25, most: 1.5, seeks: 'lunch', leaves: 9, hours: 5 }), 1.25)
  })
  it('leaves out a stop that is far from the way, and tells when they would be at the others', async () => {
    const reckoned = ({ stops }) =>
      Promise.resolve({
        line: '',
        facts:
          stops.length === 0
            ? { hours: 5, km: 465, over: 'A14', legs: [5] }
            : stops[0].startsWith('Da Leo')
              ? { hours: 5.2, km: 470, over: 'A14', legs: [1.5, 3.7] }
              : { hours: 6.5, km: 560, over: 'A1', legs: [3, 3.5] },
      })
    const is = await by(['Da Leo', 'Sole'], reckoned).stops({
      way: { from: 'Genoa', to: 'Ancona', stops: [], by: 'car', without: [] },
      seeks: 'lunch',
      detour: 'short',
      date: '2027-01-02',
      leaves: 12.75,
    })
    assert.deepEqual(is.rows, ['There at', 'Detour', 'What there is', 'Price', 'Open that day'])
    assert.deepEqual(
      is.options.map(({ name, facts }) => [name, facts]),
      [['Da Leo', ['about 14:15', '12 minutes', 'Fish', '', '']]],
    )
  })
  it('one is taken where it is clear which, and only spoken of otherwise', () => {
    assert.deepEqual(takes(thinks({ action: { replan: 0.8, choose: 0.2 }, option: { o2: 0.9, none: 0.1 } })), {
      option: 'o2',
      isTaken: true,
    })
    assert.deepEqual(takes(thinks({ action: { choose: 0.7 }, option: { none: 0.6, o1: 0.4 } })), {
      option: null,
      isTaken: false,
    })
    assert.deepEqual(takes(thinks({ action: { weather: 0.9 }, option: { o1: 0.95 } })), {
      option: null,
      isTaken: false,
    })
  })
})
