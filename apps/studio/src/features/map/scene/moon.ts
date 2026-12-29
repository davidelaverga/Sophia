// The moon outside the room's windows is the one there is that night. Pure.
/** From one new moon to the next, in days; and one of them (6 January 2000, 18:14). */
const MONTH = 29.530588853
const NEW = Date.UTC(2000, 0, 6, 18, 14)
const DAY = 86_400_000

/** How far it is from one new moon to the next: 0 none of it, ¼ its right half, ½ all of it, ¾ its left half. */
export function moonAt(now: Date): number {
  const days = (now.getTime() - NEW) / DAY / MONTH
  return days - Math.floor(days)
}

/** For the first of the year, and the last minute before it, there are fireworks over the town. */
export function isNewYear(now: Date): boolean {
  const [month, day, hour, minute] = [now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()]
  return (
    (month === 11 && day === 31 && hour === 23 && minute === 59) ||
    (month === 0 && day === 1 && hour === 0 && minute < 20)
  )
}
