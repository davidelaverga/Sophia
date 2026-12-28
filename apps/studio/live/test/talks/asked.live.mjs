// Three places for lunch lie next to each other, one of them is asked about, and then it is taken while the answer lies open. The answer is
// about the same place and is no other one: the stop has to be in the day, in the week and in what she says, the first time it is asked for.
// What is found on the web is given here, so that it is the same each time; all the rest is real, and costs about two cents:
// node test/talks/asked.live.mjs
import { talks } from './talk.mjs'

const place = { town: 'Italy', venue: '', but: '', place: '', url: '', picture: '', begins: null, ends: null }
const source = 'https://example.com/service-areas'
const stop = (id, name, what, best, after, facts) => ({
  ...place,
  id,
  name,
  what,
  best,
  after,
  adds: 0.05,
  source,
  facts,
})
const stops = {
  title: 'Lunch between Genoa and Ancona',
  seeks: 'lunch',
  kind: 'place',
  for: 'stop',
  way: 'there',
  further: 0,
  rows: ['There at', 'Detour', 'What there is', 'Price', 'Open that day'],
  options: [
    stop('o1', 'Stradella Sud', 'A restaurant and snack bar on the motorway.', 'The only one with a restaurant', 0.8, [
      'about 13:15',
      'none, on the motorway',
      'Restaurant meals and bar snacks',
      '',
      'Restaurant 11:00 to 15:00',
    ]),
    stop('o2', 'Trebbia Sud', 'A snack bar and market on the motorway.', '', 1.1, [
      'about 13:35',
      'none, on the motorway',
      'Snack bar and market',
      '',
      'Open 24 hours',
    ]),
    stop('o3', 'Arda Ovest', 'Pizza by the slice on the motorway.', '', 1.4, [
      'about 13:50',
      'none, on the motorway',
      'Pizza slices and salads',
      '',
      'Open 24 hours',
    ]),
  ],
}
const says = 'Stradella Sud has a playground next to the restaurant.'
const look = {
  says,
  found: true,
  source,
  card: {
    title: 'Stradella Sud',
    seeks: 'Stradella Sud',
    kind: 'place',
    for: 'none',
    isAnswer: true,
    rows: ['Playground'],
    options: [stop('o1', 'Stradella Sud', says, '', null, ['Next to the restaurant'])],
  },
}
const isStop = (one) => /Stradella Sud/u.test(one)
const wrong = await talks(
  [
    {
      says: 'Please plan our Thursday. The New Year’s Eve dinner at Ada’s in Ancona starts at seven in the evening. We drive there from Genoa, want to be there half an hour before, and stay the night. When we drive home is still open.',
      waits: 40_000,
      so: { 'the dinner is in the day': ({ day }) => day.some((one) => one.startsWith('19:00')) },
    },
    {
      says: 'We’d like a place for lunch on the way, about 45 minutes, only on the motorway.',
      waits: 20_000,
      so: {
        'three stand next to each other': ({ options }) => options.length === 3,
        'they were looked for once': ({ told }) => told.split('You found these 3').length === 2,
      },
    },
    {
      says: 'What time would we get to the first one?',
      waits: 10_000,
      so: {
        'what stands there is not looked up once more': ({ told, options }) =>
          !told.includes('You looked it up') && options.length === 3,
      },
    },
    {
      says: 'Is there a playground at the first one?',
      waits: 10_000,
      so: { 'the answer lies open': ({ told, options }) => told.includes('You looked it up') && options.length === 1 },
    },
    {
      says: 'Okay, that sounds like a reasonable option. Let’s add this stop along the way.',
      waits: 20_000,
      so: {
        'it is in the day': ({ day }) => day.some(isStop),
        'it is in the week, if that lies there': ({ week }) => week.length === 0 || week.some(isStop),
        'she says so, and they still get there in time': ({ told }) => /Stradella Sud.*18:30/su.test(told),
        'the dinner is where it was': ({ day }) => day.some((one) => one.startsWith('19:00')),
      },
    },
    {
      says: 'Okay, perfect. So our day is pretty much planned.',
      waits: 10_000,
      so: { 'the stop is there once': ({ day }) => day.filter((one) => /at Stradella Sud/u.test(one)).length === 1 },
    },
  ],
  { given: { stops, look }, pictures: process.env.PICTURES ?? null },
)
console.log(wrong === 0 ? 'All of it is as it has to be.' : `${String(wrong)} of it is not as it has to be.`)
process.exitCode = wrong === 0 ? 0 : 1
