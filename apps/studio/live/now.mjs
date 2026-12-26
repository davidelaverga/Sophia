// What day it is where they are, in words: nobody who plans with somebody may have to guess it, and no model knows it by itself.
const DAY = 86_400_000
const said = (day, more = {}) =>
  day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...more }).replace(',', '')
/** «Saturday 26 December 2026, 22:12». */
export const clockOf = (now) =>
  `${said(now, { year: 'numeric' })}, ${String(now.getHours())}:${String(now.getMinutes()).padStart(2, '0')}`
/** Today, tomorrow and the days after, each with its date, for whoever talks with them. */
export function datesOf(now, many = 16) {
  const at = (i) => {
    const day = new Date(now.getTime() + i * DAY)
    day.setHours(12)
    return said(day)
  }
  const after = Array.from({ length: many - 2 }, (_, i) => at(i + 2)).join(', ')
  return `It is ${clockOf(now)}, where they are. Tomorrow is ${at(1)}. Then come: ${after}.`
}
