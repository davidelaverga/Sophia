// What is made of the likelihoods for the things on the table, and of what an archive and a map give; no key, no cost.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chosen } from '../ask.mjs'
import { photoOf, seer, wayAsked, reckoner } from '../see.mjs'
import { hereFirst, inWords, questionsOf, tableOf, named, painted, isAsked, pictured } from '../table.mjs'

const share = (name, all) => ({
  name,
  probabilities: Object.entries(all).map(([value, probability]) => ({ value, probability })),
})
const week = { id: 'week-1', kind: 'week', name: 'Your week', says: 'Monday: Work', isOpen: false }
const trip = { id: 'trip-1', kind: 'trip', name: 'A day in the snow', says: 'Sunday', isOpen: true }
const route = { id: 'route-1', kind: 'route', name: 'The way there', says: 'by car', isOpen: false }
const table = [week, trip, route]
const shows = share('action', { show: 0.9, talk: 0.1 })

describe('which thing is meant', () => {
  it('is the one they name, also while another one is open', () => {
    const is = chosen([shows, share('thing', { 'week-1': 0.9, 'trip-1': 0.1 })], [], table)
    assert.deepEqual([is.action, is.thing, is.unsure, is.about], ['show', 'week-1', [], 'plan'])
  })
  it('is asked where two of them are as likely', () => {
    const is = chosen([shows, share('thing', { 'week-1': 0.48, 'route-1': 0.44, none: 0.08 })], [], table)
    assert.deepEqual(is.unsure, ['week-1', 'route-1'])
  })
  it('is another one than the one they see already', () => {
    const is = chosen([shows, share('thing', { 'trip-1': 0.7, 'route-1': 0.25, none: 0.05 })], [], table)
    assert.deepEqual([is.thing, is.unsure], ['route-1', []])
  })
  it('is none where it does not lie there', () => {
    assert.equal(chosen([shows, share('thing', { none: 0.9, 'week-1': 0.1 })], [], table).thing, null)
  })
  it('can be two next to each other', () => {
    const is = chosen(
      [share('action', { beside: 0.9 }), share('pair', { 'week-1 + trip-1': 0.8, none: 0.2 })],
      [],
      table,
    )
    assert.deepEqual([is.action, is.pair], ['beside', ['week-1', 'trip-1']])
  })
})
describe('a real photo or a painting', () => {
  const heard = share('action', { picture: 0.6, photos: 0.3, talk: 0.1 })
  it('is what would serve them, whatever word was heard', () => {
    assert.equal(chosen([heard, share('look', { real: 0.9, painted: 0.1 })], []).action, 'photos')
    const other = share('action', { photos: 0.7, picture: 0.2, talk: 0.1 })
    assert.equal(chosen([other, share('look', { real: 0.1, painted: 0.9 })], []).action, 'picture')
  })
  it('begins with what really is there where both are as likely, and that is known', () => {
    const is = chosen([heard, share('look', { real: 0.45, painted: 0.5 })], [])
    assert.deepEqual([is.action, is.isClose], ['photos', true])
  })
})
describe('one of those that lie next to each other', () => {
  const some = ['a', 'b', 'c'].map((id) => ({ id, says: id }))
  const lying = [{ id: 'options-1', kind: 'options', name: 'Lunch', says: '', isOpen: true, choices: some }]
  const heard = [share('action', { replan: 0.87 }), share('option', { none: 0.6, o2: 0.4 })]
  const is = (latest, table_ = lying) => {
    const { action, option } = chosen(named(heard, latest, table_), [], table_)
    return [action, option]
  }
  it('is taken by its number, whatever it sounded like', () => {
    assert.deepEqual(is('The second one is good, put it in the plan.'), ['choose', 'b'])
    assert.deepEqual(is('Number three, please'), ['choose', 'c'])
  })
  it('is not taken where it is only asked about, not wanted, or not there', () => {
    for (const latest of ['Is the second one open?', 'Not the second one', 'Show me the first one', 'The fourth one'])
      assert.equal(is(latest)[0], 'replan')
    assert.equal(is('The second one is good', [{ ...lying[0], isOpen: false }])[0], 'replan')
  })
  it('is one of those that are open, also where others were found later', () => {
    const later = { ...lying[0], id: 'options-2', isOpen: false, choices: [{ id: 'x', says: 'x' }] }
    assert.deepEqual(is('The first one, please', [lying[0], later]), ['choose', 'a'])
  })
  it('is not taken again once it is in: then it is whatever else it sounded like', () => {
    const taken = [{ ...lying[0], choices: [{ id: 'a', says: 'a', isTaken: true }, some[1]] }]
    const said = [share('action', { choose: 0.7, talk: 0.25 }), share('option', { o1: 0.9, none: 0.1 })]
    const { action, option } = chosen(said, [], taken)
    assert.deepEqual([action, option], ['talk', null])
  })
})
describe('what is heard as either of two', () => {
  const is = (action) => chosen([share('action', action)], [], table).action
  it('is looked for all the same: several where it is close, one answer where that is clearer', () => {
    assert.equal(is({ look_up: 0.45, compare: 0.44, talk: 0.05 }), 'compare')
    assert.equal(is({ look_up: 0.8, compare: 0.15 }), 'look_up')
  })
  it('goes into the calendar where it is close to a change', () => {
    assert.equal(is({ replan: 0.54, enter: 0.42 }), 'enter')
    assert.equal(is({ replan: 0.75, enter: 0.25 }), 'replan')
  })
})
describe('a question', () => {
  it('that the table answers is not looked up, and changes nothing', () => {
    const yes = share('known', { yes: 0.9, no: 0.1 })
    assert.equal(chosen([share('action', { look_up: 1 }), yes], [], table).action, 'talk')
    assert.equal(chosen([share('action', { replan: 0.8, talk: 0.2 }), yes], [], table).action, 'talk')
    // «On Friday, around ten», as an answer to when they drive home: that changes the plan, whatever stands there.
    assert.equal(chosen([share('action', { replan: 0.96 }), yes], [], table).action, 'replan')
    assert.equal(chosen([share('action', { look_up: 1 }), yes], [], table).known, true)
  })
  it('that it does not answer is', () => {
    assert.equal(
      chosen([share('action', { look_up: 1 }), share('known', { yes: 0.1, no: 0.9 })], [], table).action,
      'look_up',
    )
  })
})
it('to look at something it is enough that this is the likeliest', () => {
  const some = share('action', { route: 0.35, show: 0.3, photos: 0.1, talk: 0.15, replan: 0.1 })
  assert.equal(chosen([some], [], table).action, 'route')
  assert.equal(chosen([share('action', { replan: 0.4, talk: 0.3, mail: 0.3 })], [], table).action, 'talk')
})
it('the table is told in words, with what is open', () => {
  assert.match(inWords(table), /“A day in the snow” \(open before them now\): Sunday/u)
  assert.deepEqual(
    tableOf({ letter: [{ id: 'p1' }], plan: { title: 'My week', isWeek: true }, open: 'plan' }).map(
      ({ kind, isOpen }) => [kind, isOpen],
    ),
    [
      ['text', false],
      ['week', true],
    ],
  )
  assert.deepEqual(
    questionsOf([]).map(({ name }) => name),
    ['look'],
  )
})

const page = (more = {}, meta = {}) => ({
  pageid: 7,
  title: 'File:Harbour of Camogli.jpg',
  imageinfo: [
    {
      url: 'https://upload.wikimedia.org/a.jpg',
      thumburl: 'https://upload.wikimedia.org/thumb/a.jpg',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Harbour_of_Camogli.jpg',
      mime: 'image/jpeg',
      width: 3000,
      height: 2000,
      extmetadata: {
        LicenseShortName: { value: 'CC BY-SA 4.0' },
        LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
        Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Ann">Ann &amp; Bo</a>' },
        ImageDescription: { value: '<p>The harbour</p>' },
        ...meta,
      },
      ...more,
    },
  ],
})
describe('a photo from the archive', () => {
  it('has who took it and how it may be shown', () => {
    const is = photoOf(page())
    assert.deepEqual(
      [is.by, is.licence, is.title, is.about],
      ['Ann & Bo', 'CC BY-SA 4.0', 'Harbour of Camogli', 'The harbour'],
    )
  })
  it('is not shown without a licence, too small, or where it is no photo', () => {
    assert.equal(photoOf(page({}, { LicenseShortName: undefined })), null)
    assert.equal(photoOf(page({ width: 300 })), null)
    assert.equal(photoOf(page({ mime: 'image/svg+xml' })), null)
    assert.equal(photoOf(page({ thumburl: 'javascript:alert(1)' })), null)
  })
})

const way = {
  from: 'Genoa, Italy',
  to: 'Prato Nevoso, Italy',
  stops: ['Ceva, Italy'],
  by: 'car',
  without: ['motorway'],
}
describe('the way', () => {
  it('is reckoned as it stands on the map', () => {
    const is = wayAsked(way, new Date('2027-01-03T08:00:00Z'))
    assert.deepEqual(is.routeModifiers, { avoidHighways: true })
    assert.deepEqual(is.intermediates, [{ address: 'Ceva, Italy' }])
    assert.equal(is.departureTime, '2027-01-03T08:00:00.000Z')
    assert.equal(wayAsked({ ...way, by: 'train' }, null).intermediates, undefined)
  })
  const seen = (answers, get) =>
    seer({
      shaped: async () => answers,
      searched: async () => ({ is: { url: 'https://made.up/', name: 'X', isOfficial: 'yes' }, seen: new Set() }),
      talk: () => '',
      model: 'm',
      travel: { locates: async () => null },
      seenOnly: (url, all) => (all.has(url) ? url : ''),
      key: 'k',
      get,
    })
  it('is asked for where it isn’t known from where or to where', async () => {
    const is = await seen({ ...way, from: '', does: 'way' }).route({ lines: [], latest: '' })
    assert.deepEqual([is.does, is.facts], ['unclear', null])
  })
  it('has no time where nobody could reckon it', async () => {
    const is = await seen({ ...way, does: 'way' }, async () => new Response('{}', { status: 400 })).route({
      lines: [],
      latest: '',
    })
    assert.deepEqual([is.does, is.facts], ['way', null])
  })
  it('stands in the page only where Google takes the key for that, and the key is never told', async () => {
    const no = await seen({}, async () => new Response('Key k is not allowed', { status: 403 })).embeds()
    assert.equal(no.ok, false)
    assert.equal((await seen({}, async () => new Response('', { status: 200 })).embeds()).ok, true)
  })
  it('an address that nobody saw is none', async () => {
    const is = await seen({ url: 'https://not.known/', what: 'X' }).site({ lines: [], latest: '', pages: [] })
    assert.deepEqual([is.url, is.found], ['', false])
  })
})

describe('a way without Google', () => {
  // Three points a map's own handbook has for this way of writing: 38.5 -120.2, 40.7 -120.95, 43.252 -126.453.
  const line = '_p~iF~ps|U_ulLnnqC_mqNvxq`@'
  const at = {
    Start: { lat: 38.5, lng: -120.2 },
    End: { lat: 43.252, lng: -126.453 },
    'Services, Middle': { lat: 40.72, lng: -120.9 },
    'Inn, Elsewhere': { lat: 40.7, lng: -118 },
  }
  const travel = {
    locates: (name) => Promise.resolve(at[name] ?? null),
    drives: () => Promise.resolve({ hours: 8, km: 780, line, traffic: false }),
  }
  const way = { from: 'Start', to: 'End', stops: [], by: 'car', without: [] }
  it('has about the hour of a stop, and doesn’t claim to know the detour', async () => {
    const { facts } = await reckoner({ travel })({ ...way, stops: ['Services, Middle'] }, null)
    assert.equal(facts.legs.length, 2)
    assert.ok(facts.legs[0] > 2 && facts.legs[0] < 3.5, String(facts.legs[0]))
    assert.ok(Math.abs(facts.legs[0] + facts.legs[1] - 8) < 1e-9)
    assert.equal(facts.isRough, true)
  })
  it('has none for what lies away from it, isn’t found, or goes another way', async () => {
    const asked = [{ stops: ['Inn, Elsewhere'] }, { stops: ['Nowhere'] }, { by: 'train' }, { without: ['motorway'] }]
    for (const other of asked) {
      const { facts } = await reckoner({ travel })({ ...way, ...other }, null)
      assert.equal(facts, null)
    }
  })
  it('is reckoned so too where Google refuses', async () => {
    const get = () => Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({}) })
    const { facts } = await reckoner({ key: 'k', get, travel })(way, null)
    assert.equal(facts.hours, 8)
  })
})

describe('two things in one breath', () => {
  const open = ['We don’t know yet']
  const heard = share('action', { compare: 0.86, look_up: 0.12, talk: 0.02 })
  it('are an answer and a wish, also where the answer sounds weaker beside it', () => {
    const wants = share('also', { none: 0.45, compare: 0.27, look_up: 0.14, replan: 0.14 })
    const is = chosen([heard, share('answer', { 'answer 1': 0.3, none: 0.7 }), wants], open, table)
    assert.deepEqual([is.answer, is.also], [0, 'compare'])
  })
  it('are none where only the answer is meant', () => {
    const only = share('also', { none: 0.65, route: 0.23, compare: 0.12 })
    const is = chosen([heard, share('answer', { 'answer 1': 0.95, none: 0.05 }), only], open, table)
    assert.deepEqual([is.answer, is.also], [0, null])
  })
  it('are two wishes, and never the same one twice', () => {
    const rain = share('also', { weather: 0.89, none: 0.11 })
    assert.equal(chosen([share('action', { replan: 0.95, talk: 0.05 }), rain], [], table).also, 'weather')
    assert.equal(chosen([share('action', { weather: 0.98, talk: 0.02 }), rain], [], table).also, null)
    assert.equal(chosen([share('action', { talk: 0.98, weather: 0.02 }), rain], [], table).also, null)
  })
})

it('the calendar is the one that lies here, until they name Google or say a plain yes to it', () => {
  const [choices, is] = [['Connect Google and put it there'], { action: 'talk', answer: 0 }]
  const after = (latest) => hereFirst(is, latest, choices)
  assert.deepEqual(after('Can you put it on the calendar now?'), { action: 'enter', answer: null })
  for (const latest of ['Yes, please.', 'Put it in my Google Calendar', 'Yes, put it on the calendar'])
    assert.equal(after(latest).answer, 0, latest)
})

it('a card with a picture is two things, and the picture isn’t lost', () => {
  const is = (yes) => ({ pictured: { probabilities: [{ value: 'yes', probability: yes }] } })
  assert.equal(pictured(is(0.9), 'write'), 'picture')
  assert.equal(pictured(is(0.3), 'write'), null)
  // Said of the picture itself it is one wish.
  assert.equal(pictured(is(0.9), 'picture'), null)
})
it('a design that is to be painted is a page, and what is clearly asked for is done', () => {
  const heard = share('action', { talk: 0.07, board: 0.4, picture: 0.47 })
  const [page] = painted([heard], 'Paint me one design for a small page')
  assert.deepEqual([page.value, page.probabilities[0].value], ['board', 'board'])
  assert.equal(painted([heard], 'Paint me my garden')[0].value, 'picture')
  // One of them is enough by itself: nothing is made of the other.
  assert.equal(painted([share('action', { board: 0.95, picture: 0.02 })], 'x')[0].value, undefined)
  assert.equal(isAsked({ value: 'board', probability: 0.4 }, share('action', { talk: 0.07, board: 0.4 })), true)
  assert.equal(isAsked({ value: 'board', probability: 0.4 }, share('action', { talk: 0.35, board: 0.4 })), false)
  // What changes something that is there has to be clear.
  assert.equal(
    isAsked({ value: 'take_out', probability: 0.45 }, share('action', { talk: 0.05, take_out: 0.45 })),
    false,
  )
})
