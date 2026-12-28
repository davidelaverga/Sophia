// A drive with a lunch on the way, put together from what once went wrong in a test: the lunch stood only on the map, she said that she would
// look into something and stayed silent, and said no when she was asked whether she was at it. And some of a kind next to each other, to choose
// from. The models, the pages, the way and its hours are real, Google Calendar is a stand-in; about thirty cents. It needs any GOOGLE_CLIENT_ID:
// node test/talks/stop.live.mjs
import { calendarOf } from './calendar.mjs'
import { talks } from './talk.mjs'

const { calendar, before, names } = calendarOf([])
const all = () => [...calendar.values()].filter(({ start }) => start.dateTime)
const hour = (one, side) => (one ? new Date(one[side].dateTime).toTimeString().slice(0, 5) : null)
/** «19:00» of what stands there under that name. */
const at = (name, side = 'start') =>
  hour(
    all().find(({ summary }) => name.test(summary)),
    side,
  )
const has = (words) => (seen) => words.test(seen.told)
const wrong = await talks(
  [
    {
      says: 'Can you plan our Thursday evening? We have the New Year’s Eve dinner at Ada’s, at seven in the evening, in Ancona. We drive there from Genoa and want to be there half an hour before.',
      waits: 60_000,
      so: {
        'the way home is asked, with its hour': has(/home that night, and when, or stay/u),
      },
    },
    {
      says: 'We drive home that night.',
      waits: 40_000,
      so: {
        'they are there at half past six': has(/are there at 18:30/u),
        'her guess is said to be one': has(/only your guess/u),
      },
    },
    {
      her: 'You’d leave at 12:45 and be there at 18:30. I have you set off for home at ten, which is only my guess. Is that right, or when else?',
      says: 'No, at eleven.',
      waits: 40_000,
      so: { 'the way home begins at eleven': has(/23:00/u) },
    },
    {
      says: 'Can you find a place on the way where we could have lunch? We’d need about 45 minutes.',
      waits: 20_000,
      so: { 'a detour is asked for first': ({ choices }) => choices.includes('A short detour is fine') },
    },
    { says: 'A short detour is fine.', soon: 5000 },
    {
      says: 'Are you doing something?',
      so: {
        'she knows that she is at it': has(/running just now: Looking for a stop on the way/u),
        'some stand next to each other': ({ options }) => options.length >= 2,
        'each says when they would be there': ({ options }) => options.every((one) => /about 1[2-4]:\d\d/u.test(one)),
      },
    },
    {
      says: 'What time would we get to the first one?',
      waits: 20_000,
      so: {
        'what stands there is not looked up once more': ({ told, options }) =>
          !/You looked it up/u.test(told) && options.length >= 2,
      },
    },
    {
      says: 'Is there a playground at the first one?',
      waits: 40_000,
      so: { 'what is not known yet is looked up': has(/You looked it up/u) },
    },
    {
      // What was looked up lies open now, about the same place: it is no other one.
      says: 'Okay, that sounds like a reasonable option. Let’s add this stop along the way.',
      waits: 40_000,
      so: {
        'the lunch is in the drive, and they still get there at half past six': has(
          /On the way there: Lunch at [^.]*from 1[2-4]:\d\d to 1[2-5]:\d\d[^.]*\.[^.]*still[^.]*18:30/u,
        ),
      },
    },
    {
      says: 'Good. Please put all of that in my calendar.',
      waits: 5000,
      so: { 'the lunch is in the week as well': has(/lunch/iu) },
    },
    {
      says: 'And in my Google Calendar too. I press it.',
      presses: ['Connect Google'],
      so: {
        'the lunch is there, for 45 minutes': () => {
          const [from, to] = [at(/lunch/iu), at(/lunch/iu, 'end')].map((one) =>
            one ? Number(one.slice(0, 2)) * 60 + Number(one.slice(3)) : 0,
          )
          return from > 0 && to - from === 45
        },
        'they drive on from there, and arrive at half past six': () =>
          at(/drive on/iu) === at(/lunch/iu, 'end') && at(/drive on/iu, 'end') === '18:30',
        'the dinner is there at seven': () => at(/dinner/iu) === '19:00',
      },
    },
    {
      her: 'I’ll look into where you could park there.',
      waits: 40_000,
      so: { 'what she says she will do is begun, or taken back': has(/You looked it up|Take it back honestly/u) },
    },
    {
      says: 'I still need a gift for Ada. She loves tea. What could I buy for up to forty euros? Show me a few next to each other.',
      waits: 60_000,
      so: { 'some to buy stand next to each other': ({ options }) => options.length >= 2 },
    },
    {
      says: 'I take the second one.',
      so: {
        'it is that one, and nothing was bought': has(
          /They took [^.]*\. That is noted, and nothing was booked or bought/u,
        ),
      },
    },
  ],
  { before, pictures: process.env.PICTURES ?? null },
)
console.log('In the calendar now:', names().join(', '))
console.log(wrong === 0 ? 'All of it is as it has to be.' : `${String(wrong)} of it is not as it has to be.`)
process.exitCode = wrong === 0 ? 0 : 1
