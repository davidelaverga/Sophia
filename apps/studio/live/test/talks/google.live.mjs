// Google Calendar in a whole talk, with a stand-in for its sign-in and its service: read, planned around, listed, put there with a press,
// changed, taken out. The models are real, about five cents. The server needs any GOOGLE_CLIENT_ID: node test/talks/google.live.mjs
import { calendarOf, event, next } from './calendar.mjs'
import { talks } from './talk.mjs'

const [TUESDAY, WEDNESDAY, SATURDAY] = [next(2), next(3), next(6)]
const { before, names } = calendarOf([
  event('dentist', 'Dentist', TUESDAY, '10:00', '10:45'),
  event('call', 'Call with Sam', WEDNESDAY, '15:00', '15:30'),
  event('physio', 'Physio', SATURDAY, '09:00', '09:45'),
  event('party', 'Declined, so it must not show', WEDNESDAY, '20:00', '23:00', {
    attendees: [{ self: true, responseStatus: 'declined' }],
  }),
])

await talks(
  [
    { says: 'Help me with my week. I work out Monday to Wednesday at ten in the morning.' },
    { says: 'Can you look at what I already have in my Google Calendar?', presses: ['Connect Google Calendar'] },
    {
      says: 'On Saturday evening we have dinner at Ada’s in Ancona at seven. We drive from Genoa and want to be there half an hour before, and we stay over. We drive back on Sunday at ten.',
      waits: 40_000,
    },
    { says: 'Good. You can add it to the calendar.', presses: ['Put it in Google Calendar'] },
    { says: 'Can you move the dentist to Thursday?' },
    {
      says: 'Actually the dinner is at eight, so we can get there an hour later.',
      waits: 30_000,
      pause: 9000,
      presses: ['Change it there'],
    },
    { says: 'Put the workouts in my Google Calendar as well.' },
    { says: 'Yes.' },
    {
      says: 'Actually, we don’t go to Ada’s after all. Take it out of my week.',
      pause: 9000,
      presses: ['Change it there'],
      so: {
        'the dinner is out of Google’s as well, with the ways': () =>
          !names().some((one) => /Ada|Drive|Way/u.test(one)),
      },
    },
  ],
  { before },
)
console.log('In the calendar now:', names().join(', '))
