// A stand-in for Google Calendar in a whole talk: its sign-in, whose window opens only on a press, and its service, with appointments in it.
/** Google's window opens only on a press, here as there. */
const SIGN_IN = `window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => {
  if (!navigator.userActivation.isActive) return o.error_callback({ type: 'popup_failed_to_open' })
  setTimeout(() => o.callback({ access_token: 'stand-in', expires_in: 3600, scope: o.scope }), 600)
} }) } } }`

/** What the test itself does in the page would count as a press there: only a real one does here. */
const PRESSED = `{
  let last = -1e9
  addEventListener('pointerdown', () => { last = performance.now() }, true)
  Object.defineProperty(navigator, 'userActivation', { value: { get isActive() { return performance.now() - last < 4000 } } })
}`

/** The next such day, 0 for Sunday, as Google writes it. */
export const next = (weekday) => {
  const day = new Date()
  day.setDate(day.getDate() + ((weekday - day.getDay() + 7) % 7 || 7))
  return `${String(day.getFullYear())}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}
export const event = (id, summary, day, from, to, more = {}) => ({
  id,
  summary,
  status: 'confirmed',
  start: { dateTime: new Date(`${day}T${from}`).toISOString() },
  end: { dateTime: new Date(`${day}T${to}`).toISOString() },
  htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
  ...more,
})
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}
/** Its calendar with these in it, and what a page needs to find it instead of Google’s. */
export function calendarOf(events) {
  const calendar = new Map(events.map((one) => [one.id, one]))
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
  const before = async (page) => {
    await page.addInitScript(PRESSED)
    await page.route('https://accounts.google.com/gsi/client', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: SIGN_IN }),
    )
    await page.route('https://www.googleapis.com/calendar/**', service)
  }
  const names = () => [...calendar.values()].map(({ summary }) => summary)
  return { calendar, before, names }
}
