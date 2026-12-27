// Three short talks about a trip, decided and looked up for real, up to thirty cents each: node test/talks/trips.live.mjs [visit|snow|train]
import { talks } from './talk.mjs'

const TALKS = {
  // One thing far away: only that is planned, and it goes into the calendar though nobody asked for a plan before.
  visit: [
    { says: 'I’d like to drive to Turin on Saturday to see Sam.' },
    { says: 'We meet at noon, and I’m home in the evening. I start from Genoa, by car.' },
    {
      says: 'Perfect, put it in the calendar.',
      waits: 40_000,
      pause: 4000,
      so: {
        'it stands in the week, and nobody is asked again': ({ told, choices }) =>
          /this stands in it now/u.test(told) && !choices.includes('Put it in my calendar'),
      },
    },
  ],
  // A day out: she asks for their hours first, and an hour later is an hour later.
  snow: [
    { says: 'I’d like to go somewhere in the snow on Sunday, by car from Genoa.' },
    {
      says: 'We just want to walk a bit and have a nice lunch. Not more than two hours by car, and I don’t want to leave before nine.',
      waits: 70_000,
    },
    { says: 'Can we start an hour later?', waits: 60_000 },
  ],
  // An evening by train, with no train home that night.
  train: [
    {
      says: 'Can you plan our Saturday evening? We have dinner with friends in Milan at eight, and go by train from Genoa.',
    },
    { says: 'Yes, we go home that night.', waits: 40_000 },
    { says: 'Then we rather stay over and take a train on Sunday around eleven.', waits: 40_000 },
  ],
}
const which = process.argv[2] ?? 'visit'
if (!(which in TALKS)) throw new Error(`Which talk? ${Object.keys(TALKS).join(', ')}`)
process.exitCode = (await talks(TALKS[which])) === 0 ? 0 : 1
