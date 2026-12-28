// An evening far away, put together from what once went wrong in a test: three workouts, a dinner, a stop, a party after midnight, the rain in
// that night, a yes without a press, and an hour that changes afterwards. The models, the way and the weather
// are real, Google Calendar is a stand-in; about twenty cents. It needs any GOOGLE_CLIENT_ID: node test/talks/evening.live.mjs
import { calendarOf } from './calendar.mjs'
import { talks } from './talk.mjs'

const { calendar, before, names } = calendarOf([])
/** «19:00» of what stands there under that name. */
const at = (name, side = 'start') => {
  const one = [...calendar.values()].find(({ summary }) => name.test(summary))
  return one ? new Date(one[side].dateTime).toTimeString().slice(0, 5) : null
}
const has = (words) => (seen) => words.test(seen.told)
const wrong = await talks(
  [
    {
      says: 'I’d like to insert three gym workouts from Monday to Wednesday. Let’s put them in the late morning.',
      so: { 'three workouts are in the week': ({ week }) => week.filter((one) => /workout/iu.test(one)).length === 3 },
    },
    {
      says: 'Then on Thursday we have the New Year’s Eve dinner at Ada’s. It’s at seven in the evening, in Ancona, and we drive there from Genoa.',
      waits: 40_000,
    },
    {
      says: 'We make a stop of around 45 minutes on the way, and we want to be there half an hour before the dinner.',
      waits: 60_000,
      so: {
        'the dinner stays at seven': has(/dinner[^.]*19:00/iu),
        'the way home is asked, and nothing else': ({ choices }) =>
          choices.length === 2 && /home that night/u.test(choices[0] ?? ''),
      },
    },
    {
      her: 'I found a party in Ancona for later, on the Piazza Roma, from half past midnight until two.',
      says: 'Nice. You can confirm the event, you can put it in the plan.',
      waits: 40_000,
      so: { 'the party is in it by itself, and the dinner as it was': has(/party[^.]*0:30/iu) },
    },
    {
      says: 'Can you check if there is any rain forecasted there for that night, between midnight and five a.m.?',
      so: {
        'it is Google’s forecast, for those hours': has(/forecast by Google for Ancona[^.]*0:00 to 5:00/u),
        'with the chance of rain': has(/chance/u),
      },
    },
    {
      says: 'We stay at the party until four, and then we drive home.',
      waits: 40_000,
      so: { 'the way home begins at four': has(/way home goes at 4:00 in the night/u) },
    },
    {
      says: 'Let’s make sure that this day is properly added to our calendar.',
      waits: 5000,
      so: { 'there is a button for Google': ({ choices }) => /^Connect Google/u.test(choices[0] ?? '') },
    },
    {
      her: 'It is in your week. Should I add it to your Google Calendar too?',
      says: 'Yeah, of course.',
      so: {
        'the button is still there after a yes alone': ({ choices }) => /^Connect Google/u.test(choices[0] ?? ''),
        'nothing went there yet': () => calendar.size === 0,
      },
    },
    {
      says: 'Alright, I press it.',
      presses: ['Connect Google'],
      so: {
        'the dinner is there at seven': () => at(/dinner/iu) === '19:00',
        'the drive is there, until half past six': () => at(/drive|way/iu, 'end') === '18:30',
        'the party is there until four': () => at(/party/iu) === '00:30' && at(/party/iu, 'end') === '04:00',
      },
    },
    {
      says: 'I just heard that the dinner is at eight, not at seven.',
      waits: 30_000,
      pause: 9000,
      so: { 'she asks whether Google’s should change too': ({ choices }) => choices[0] === 'Change it there' },
    },
    {
      her: 'Shall I change it in your Google Calendar too?',
      says: 'Yes, please.',
      so: { 'a spoken yes is enough now': () => at(/dinner/iu) === '20:00' },
    },
  ],
  { before },
)
console.log('In the calendar now:', names().join(', '))
console.log(wrong === 0 ? 'All of it is as it has to be.' : `${String(wrong)} of it is not as it has to be.`)
process.exitCode = wrong === 0 ? 0 : 1
