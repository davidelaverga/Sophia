// A drive to a party with a stop for lunch, put together from what once went wrong in a test: the places for lunch lay off the motorway, one was
// later than it was wanted and nobody said so, only one event was found, the way home was never asked for, and Google Calendar was offered at
// the very end. The models, the pages, the way and its hours are real, Google Calendar is a stand-in; about thirty cents. It has to hold without
// a key for Google Maps as well (WITHOUT_GOOGLE=1 for a server that has none). It needs any GOOGLE_CLIENT_ID:
// node test/talks/motorway.live.mjs
import { calendarOf } from './calendar.mjs'
import { talks } from './talk.mjs'

const isWithout = Boolean(process.env.WITHOUT_GOOGLE)
const { calendar, before, names } = calendarOf([])
const all = () => [...calendar.values()].filter(({ start }) => start.dateTime)
const has = (words) => (seen) => words.test(seen.told)
const offers = (words) => (seen) => seen.choices.some((one) => words.test(one))
const oneByOne = ({ options }) => options.map((one) => one.replaceAll(/\s+/gu, ' '))
const wrong = await talks(
  [
    {
      says: 'Can you show me my calendar for this week?',
      waits: 20_000,
      so: { 'Google Calendar is offered while the week is empty': offers(/Google Calendar/u) },
    },
    {
      says: 'We have the New Year’s Eve party at Ada’s on Thursday, in Ancona, from seven in the evening. We drive there from Genoa, want to be there between six and half past six, and need a stop of 45 minutes on the way for lunch.',
      waits: 60_000,
      so: {
        'the way home is asked': has(/home that night, and when, or stay/u),
        'an end nobody spoke of is not told': (seen) => !/19:00 to 20:00/u.test(seen.told),
      },
    },
    {
      says: 'We stay over.',
      waits: 40_000,
      so: {
        'they are there by half past six': has(/are there at 18:(?:00|15|30)/u),
        'the drive home is told to be open': has(/When you go home isn.t planned yet|when they drive home/iu),
      },
    },
    {
      says: 'Can you find a place where we could stop for lunch? An hour after we leave, an hour and a half at most.',
      waits: 40_000,
      so: {
        'a detour is asked for before anything is looked for': (seen) =>
          offers(/Only on the motorway/u)(seen) && offers(/short detour/iu)(seen) && seen.options.length === 0,
      },
    },
    {
      says: 'Only on the motorway, please.',
      waits: 90_000,
      so: {
        'there is at least one': ({ options }) => options.length > 0,
        'each lies right on the motorway': (seen) => oneByOne(seen).every((one) => /none, on the motorway/iu.test(one)),
        'each says when they would be there': (seen) => oneByOne(seen).every((one) => /about \d{1,2}:\d\d/u.test(one)),
      },
    },
    {
      says: 'The first one is fine. Put it in the plan.',
      waits: 40_000,
      so: {
        'the lunch is in the drive, and they still get there when they want to': has(
          /On the way there: [^.]*from 1[0-5]:\d\d to 1[0-5]:\d\d[^.]*\.[^.]*still[^.]*18:/u,
        ),
        'when they drive home is asked, once': has(/only this one thing: when they drive home/iu),
      },
    },
    { says: 'We don’t know yet.', waits: 20_000 },
    {
      says: 'Would you help me to find one event there that we could go to after midnight?',
      waits: 90_000,
      so: { 'some stand next to each other': ({ options }) => options.length >= 2 },
    },
    {
      says: 'The second one is good, put it in the plan.',
      waits: 40_000,
      so: { 'it comes in by its own name': (seen) => !/New is Event/iu.test(seen.told) && /New is /u.test(seen.told) },
    },
    {
      says: 'Will it rain in Ancona that night, after midnight?',
      waits: 40_000,
      so: {
        [isWithout ? 'the rain is told, and from whom' : 'the rain is Google’s']: has(
          isWithout ? /Open-Meteo/u : /Google/u,
        ),
      },
    },
    {
      says: 'Forget about the lunch for now.',
      waits: 40_000,
      so: { 'the 45 minutes stay as a break': has(/45 minutes for a stop/iu) },
    },
    {
      says: 'Please put all of it in my calendar.',
      waits: 5000,
      so: { 'Google Calendar is offered with it': offers(/Google/u) },
    },
    {
      presses: ['Google'],
      so: { 'the way there and the party are in it': () => /party/iu.test(names().join()) && all().length >= 3 },
    },
  ],
  { before, pictures: process.env.PICTURES ?? null },
)
console.log('In the calendar now:', names().join(', '))
console.log(wrong === 0 ? 'All of it is as it has to be.' : `${String(wrong)} of it is not as it has to be.`)
process.exitCode = wrong === 0 ? 0 : 1
