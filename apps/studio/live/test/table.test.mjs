// What is made of the likelihoods for the things on the table, and of what an archive and a map give; no key, no cost.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chosen } from '../ask.mjs'
import { photoOf, seer, wayAsked } from '../see.mjs'
import { inWords, questionsOf, tableOf } from '../table.mjs'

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
describe('a question', () => {
  it('that the table answers is not looked up, and changes nothing', () => {
    const yes = share('known', { yes: 0.9, no: 0.1 })
    assert.equal(chosen([share('action', { look_up: 1 }), yes], [], table).action, 'talk')
    assert.equal(chosen([share('action', { replan: 1 }), yes], [], table).action, 'talk')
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
