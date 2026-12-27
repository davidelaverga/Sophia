// Google Calendar in a whole talk, with a stand-in for its sign-in and its service: read, planned around, listed, put there with a press,
// changed, taken out. The models are real, about five cents. The server needs any GOOGLE_CLIENT_ID: node test/talks/google.live.mjs
import { talks } from './talk.mjs'

/** The next such day, 0 for Sunday, as Google writes it. */
const next = (weekday) => {
  const day = new Date()
  day.setDate(day.getDate() + ((weekday - day.getDay() + 7) % 7 || 7))
  return `${String(day.getFullYear())}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}
const [TUESDAY, WEDNESDAY, SATURDAY] = [next(2), next(3), next(6)]
const event = (id, summary, day, from, to, more = {}) => ({
  id,
  summary,
  status: 'confirmed',
  start: { dateTime: new Date(`${day}T${from}`).toISOString() },
  end: { dateTime: new Date(`${day}T${to}`).toISOString() },
  htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
  ...more,
})
const calendar = new Map(
  [
    event('dentist', 'Dentist', TUESDAY, '10:00', '10:45'),
    event('call', 'Call with Sam', WEDNESDAY, '15:00', '15:30'),
    event('physio', 'Physio', SATURDAY, '09:00', '09:45'),
    event('party', 'Declined, so it must not show', WEDNESDAY, '20:00', '23:00', {
      attendees: [{ self: true, responseStatus: 'declined' }],
    }),
  ].map((one) => [one.id, one]),
)
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}
async function service(route) {
  const request = route.request()
  const method = request.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
  const id = new URL(request.url()).pathname.split('/events/')[1]
  const body = request.postDataJSON()
  console.log(
    `       {Google} ${method} ${body ? `${body.summary} ${body.start.dateTime ?? body.start.date}` : (id ?? '')}`,
  )
  if (method === 'GET') return route.fulfill({ headers, json: { items: [...calendar.values()] } })
  if (method === 'DELETE') {
    calendar.delete(id)
    return route.fulfill({ status: 204, headers })
  }
  if (method === 'POST' && calendar.has(body.id)) return route.fulfill({ status: 409, headers, json: {} })
  calendar.set(body.id, { status: 'confirmed', ...body })
  return route.fulfill({ headers, json: calendar.get(body.id) })
}
/** Google's window opens only on a press, here as there. */
const SIGN_IN = `window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => {
  if (!navigator.userActivation.isActive) return o.error_callback({ type: 'popup_failed_to_open' })
  setTimeout(() => o.callback({ access_token: 'stand-in', expires_in: 3600, scope: o.scope }), 600)
} }) } } }`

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
      presses: ['Update Google Calendar', 'Change it there'],
    },
    { says: 'Put the workouts in my Google Calendar as well.' },
    { says: 'Yes.' },
    {
      says: 'Actually, we don’t go to Ada’s after all. Take it out of my week.',
      presses: ['Update Google Calendar', 'Change it there'],
    },
  ],
  {
    before: async (page) => {
      await page.route('https://accounts.google.com/gsi/client', (route) =>
        route.fulfill({ contentType: 'text/javascript', body: SIGN_IN }),
      )
      await page.route('https://www.googleapis.com/calendar/**', service)
    },
  },
)
console.log('In the calendar now:', [...calendar.values()].map(({ summary }) => summary).join(', '))
