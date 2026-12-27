// How long ago something was, as one says it: in minutes for a while, by its hour later that day, and then by its day. Pure.
const HOUR = 60
export function ago(when: Date, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - when.getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < HOUR) return minutes === 1 ? 'a minute ago' : `${String(minutes)} minutes ago`
  if (when.toDateString() === now.toDateString())
    return `at ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  return `on ${when.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`
}
