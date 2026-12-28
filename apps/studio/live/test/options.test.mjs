import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lenOf, settledBrief, skyFor, stopsOn } from '../brief.mjs'
import { wayside } from '../areas.mjs'
import { isOut, looker, pictureIn, pictureOf } from '../look.mjs'
import { chooser, fitsIn, intoWay } from '../options.mjs'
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

/** What is understood of what they want to choose from. */
const WHICH = {
  title: 'Tonight',
  kind: 'event',
  seeks: 'a party',
  where: 'Ancona',
  names: [],
  many: 3,
  rows: ['Begins'],
  for: 'trip',
  ask: '',
  answers: [],
}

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
  it('sets off no quarter of an hour earlier for a few minutes, and has the sky until the evening is over', () => {
    const none = { breaks: [] }
    assert.deepEqual([lenOf(none, 4.57, 'there'), lenOf(none, 4.6, 'there')], [4.5, 4.75])
    const things = [{ from: 22.5, len: 3, usual: 20, usualLen: 2 }]
    assert.deepEqual([skyFor({ things }).to, skyFor({ things: [] }).to], [26, 21])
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
  const night = { kind: 'event', hours: { from: 24, until: null } }
  const event = (name, begins, ends, more = {}) => ({
    name,
    town: 'Ancona, Italy',
    venue: '',
    what: 'Music.',
    facts: [],
    best: '',
    but: '',
    begins,
    ends,
    can: 'yes',
    source: 'https://example.org/',
    ...more,
  })
  /** What is seen of these events by somebody who asked for some after midnight. */
  const after = async (events, told = night, more = {}) => {
    const seen = []
    const is = await chooser({
      shaped: () => Promise.resolve({ ...WHICH, ...told }),
      searched: (_what, { content }) => {
        seen.push(content)
        return Promise.resolve({ is: { options: seen.length === 1 ? events : [] }, seen: new Set() })
      },
      talk: () => '',
      model: 'm',
      travel: { locates: () => Promise.resolve(null) },
      reckoned: () => Promise.resolve({ facts: null, line: '' }),
      seenOnly: (url) => url,
      get: () => Promise.resolve(page('<head></head>')),
    }).options({ lines: [], latest: '', ...more })
    return { is, many: seen.length, asked: seen[0] ?? '' }
  }
  it('has the hours of an event that they asked for, and leaves out what is over by then', async () => {
    const { is } = await after([event('Night of Songs', 17, 4), event('Gala', 19, 23), event('Late Set', 0.5, 5)])
    assert.deepEqual(
      is.options.map(({ name, begins, ends, fits }) => [name, begins, ends, fits]),
      [
        ['Night of Songs', 17, 28, { from: 24, until: 28 }],
        ['Late Set', 24.5, 29, { from: 24.5, until: 29 }],
      ],
    )
    assert.deepEqual(
      [is.rows[0], is.options.map(({ facts }) => facts[0])],
      ['At your hour', ['0:00 to 4:00', '0:30 to 5:00']],
    )
  })
  it('says honestly where no page tells whether it still goes on then', async () => {
    const { is } = await after([event('Night of Songs', 17, null), event('Midnight Dance', 24, null)])
    assert.deepEqual(
      is.options.map(({ but, fits }) => [but, fits?.from]),
      [
        ['No page says whether it still goes on then', 24],
        ['', 24],
      ],
    )
  })
  it('looks for that night, and not for the one it is now', async () => {
    const { asked } = await after([event('Dance', 22, 28)], { ...night, day: '2026-12-31' })
    assert.match(asked, /The day: Thursday, 31 December 2026, and no other.*Friday, 1 January 2027/u)
  })
  it('never offers what is sold out, cancelled or not wanted', async () => {
    const { is } = await after([
      event('Gala', 22, 27, { can: 'no' }),
      event('Late Set', 23, 29),
      event('Dance', 22, 28),
    ])
    assert.deepEqual(
      is.options.map(({ name }) => name),
      ['Late Set', 'Dance'],
    )
  })
  it('looks for nothing a second time that lies there already', async () => {
    const again = { ...night, isThere: true }
    const [there, gone] = [await after([], again, { open: true }), await after([event('Dance', 22, 28)], again)]
    assert.deepEqual([there.is.isThere, there.many], [true, 0])
    assert.ok(gone.many > 0)
  })
  it('keeps its own hours where they asked for none', () => {
    assert.deepEqual(fitsIn({ begins: 21, ends: 26 }, {}), { fits: null, isOut: false })
    assert.deepEqual(fitsIn({ begins: null, ends: null }, { from: 24 }).fits, { from: 24, until: null })
    assert.deepEqual(fitsIn({ begins: 21, ends: null }, { until: 24 }).fits, { from: 21, until: 24 })
    assert.equal(fitsIn({ begins: 25, ends: 28 }, { from: 20, until: 24 }).isOut, true)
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
  it('looks once more and further around where fewer than two were found, and says so', async () => {
    const asked = []
    const is = await chooser({
      shaped: () => Promise.resolve(WHICH),
      searched: (_what, { content }) => {
        asked.push(content)
        return Promise.resolve(found(asked.length === 1 ? ['Winter Night'] : ['Winter Night', 'Harbour Party']))
      },
      talk: () => '',
      model: 'm',
      travel: { locates: () => Promise.resolve(null) },
      reckoned: () => Promise.resolve({ facts: null, line: '' }),
      seenOnly: (url) => url,
      get: () => Promise.resolve(page('<head></head>')),
    }).options({ lines: [], latest: '' })
    assert.deepEqual([asked.length, is.wider], [2, true])
    assert.match(asked[1], /not to be given again: Winter Night/u)
    assert.deepEqual(
      is.options.map(({ name }) => name),
      ['Winter Night', 'Harbour Party'],
    )
  })
  it('looks at every service area the map has there until there is a choice', async () => {
    const spots = { 'Area Esino Est': 43.1, 'Area Conero Ovest': 43.2, 'Area Metauro Est': 43.3 }
    const asked = []
    const is = await chooser({
      shaped: () => Promise.resolve({}),
      searched: (_what, { content }) => {
        asked.push(content)
        const names = asked.length === 1 ? ['Area Esino Est'] : ['Area Conero Ovest', 'Area Metauro Est']
        return Promise.resolve(found(names, Object.fromEntries(names.map((name) => [name, 'motorway']))))
      },
      talk: () => '',
      model: 'm',
      travel: {
        locates: (name) =>
          Promise.resolve({ id: name, lat: spots[name.split(',')[0]] ?? 43.2, lng: 13, url: '', photos: 1 }),
      },
      // The middle one is across the road.
      reckoned: ({ stops: [one] }) =>
        Promise.resolve({
          line: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
          facts: {
            hours: one ? 5.05 + (one.placeId === 'c' || /Conero/u.test(one) ? 0.4 : 0) : 5,
            km: 465,
            over: '',
            legs: [1.3, 3.7],
          },
        }),
      areas: () =>
        Promise.resolve([
          { id: 'a', name: '', lat: 43.1, lng: 13, after: 1.2 },
          { id: 'b', name: '', lat: 43.3, lng: 13, after: 1.6 },
          { id: 'c', name: '', lat: 43.2, lng: 13, after: 1.4 },
        ]),
      seenOnly: (url) => url,
    }).stops({ way, seeks: 'lunch', after: 1, most: 1.5, leaves: 12.25, detour: 'none' })
    assert.equal(asked.length, 2)
    assert.match(asked[0], /for each of these 2/u)
    assert.match(asked[1], /for each of these 1/u)
    assert.deepEqual(
      is.options.map(({ name }) => name),
      ['Area Esino Est', 'Area Metauro Est'],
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
    const byClock = await by(Object.keys(all), drive(all), { on }).stops({
      way,
      seeks: 'lunch',
      until: 14.5,
      leaves: 13,
    })
    assert.deepEqual(
      byClock.options.map(({ but }) => but),
      ['', 'At about 14:40, and you wanted 14:30 at the latest'],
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
    const lie = [{ choices: ['options-1/o1', 'options-1/o2'].map((id) => ({ id, says: id })) }]
    assert.deepEqual(takes(thinks({ action: { replan: 0.8, choose: 0.2 }, option: { o2: 0.9, none: 0.1 } }), lie), {
      option: 'options-1/o2',
      isTaken: true,
    })
    assert.deepEqual(takes(thinks({ action: { choose: 0.7 }, option: { none: 0.6, o1: 0.4 } }), lie), {
      option: null,
      isTaken: false,
    })
    assert.deepEqual(takes(thinks({ action: { weather: 0.9 }, option: { o1: 0.95 } }), lie), {
      option: null,
      isTaken: false,
    })
  })
})

describe('where something really is, and what there is to see of it', () => {
  const town = { id: 'town', lat: 43.6, lng: 13.5, url: '', photos: 3 }
  const map =
    (all, asked = []) =>
    (name) => {
      asked.push(name)
      return Promise.resolve(name === 'Ancona, Italy' ? town : (all[name] ?? null))
    }
  const eyes = (shows) => () => Promise.resolve({ shows })
  const get = () => Promise.resolve(page('<meta property="og:image" content="https://example.org/night.jpg"></head>'))
  const night = { name: 'Winter Night', what: 'Three acts.', venue: 'Piazza Roma', town: 'Ancona, Italy' }
  const event = { ...night, source: 'https://example.org/' }
  it('is the square of an event and never its name, with the picture of its own page', async () => {
    const asked = []
    const locates = map({ 'Piazza Roma, Ancona, Italy': { ...town, id: 'square' } }, asked)
    const { looksAt } = looker({ shaped: eyes('it'), model: 'm', travel: { locates }, get })
    const is = await looksAt(event, { isPlace: true, isEvent: true })
    assert.deepEqual([is.place, is.picture], ['square', 'https://example.org/night.jpg'])
    assert.equal(asked.includes('Winter Night, Ancona, Italy'), false)
    // Where no page says where it takes place, no map is shown.
    assert.equal((await looksAt({ ...event, venue: '' }, { isPlace: true, isEvent: true })).place, '')
  })
  it('is nothing where the map means something else, far from that town', async () => {
    const locates = map({ 'Piazza Roma, Ancona, Italy': { ...town, id: 'port', lat: 44.4, lng: 8.9 } })
    const { onMap } = looker({ shaped: eyes('it'), model: 'm', travel: { locates } })
    assert.equal(await onMap(night, true), null)
  })
  it('is seen at Google first, then on its own page, and only if the picture shows it', async () => {
    const da = { name: 'Da Leo', what: '', venue: '', town: 'Ancona, Italy', source: 'https://example.org/' }
    const of = async (photos, shows) => {
      const locates = map({ 'Da Leo, Ancona, Italy': { ...town, id: 'leo', photos } })
      const { looksAt } = looker({ shaped: eyes(shows), model: 'm', travel: { locates }, get })
      const { place, picture } = await looksAt(da, { isPlace: true })
      return [place, picture]
    }
    assert.deepEqual(await of(4, 'it'), ['leo', ''])
    assert.deepEqual(await of(0, 'it'), ['', 'https://example.org/night.jpg'])
    assert.deepEqual(await of(0, 'no'), ['', ''])
  })
})

describe('the service areas on a drive', () => {
  // Due north, one degree in one hour.
  const line = '_ibE_ibE_ibE?'
  const at = (lat, lng, id) => ({ id, location: { latitude: lat, longitude: lng } })
  const answers =
    (google, open = []) =>
    (url) =>
      Promise.resolve(Response.json(url.includes('googleapis') ? { places: google } : { elements: open }))
  it('are those beside its line, each once, with when they are there and what an open map calls them', async () => {
    const google = [at(1.5, 1.001, 'a'), at(1.5, 1.2, 'far'), at(1.05, 1, 'start')]
    const open = [{ lat: 1.501, lon: 1.001, tags: { name: 'Area Esino Est' } }]
    const all = await wayside({ key: 'k', get: answers(google, open) })({ line, hours: 1 })
    assert.deepEqual(
      all.map(({ id, name, after }) => [id, name, Math.round(after * 100) / 100]),
      [['a', 'Area Esino Est', 0.5]],
    )
  })
  it('are none where no map answers, and that is noted', async () => {
    const notes = []
    const get = () => Promise.reject(new Error('no net'))
    assert.deepEqual(await wayside({ key: 'k', get, note: (is) => notes.push(is) })({ line, hours: 1 }), [])
    assert.equal(notes.length, 2)
  })
})
