// Where the toy goes, and how one gets there (table-away.ts): three ways beside each other, the one that is taken by the hour, all of the week as a calendar
// has it, and the card. SIMULATED: no train, no road, no forecast and no calendar was looked at, and it is said where it is seen.
import type { WeekendContent } from '../src/next/self/things/weekend.ts'
import type { Mail, PostIs } from '../src/next/self/things/post.ts'
import type { SkyHour } from '../src/next/self/things/sky.ts'
import type { TripIs } from '../src/next/self/things/trip.ts'
import type { WayId } from './land/ground.ts'

export const ASKS = ['Door to door', 'You’re there', 'On the way'] as const
export const WAYS_THERE: readonly { id: WayId; name: string; says: readonly string[] }[] = [
  { id: 'train', name: 'Train', says: ['2 h 55', '20:10', 'By the river'] },
  { id: 'car', name: 'Car', says: ['3 h 20', '20:35', 'Snow on the pass'] },
  { id: 'bus', name: 'Bus', says: ['4 h 25', '23:50', 'Dark all the way'] },
]
/** Nothing more is known of any of them, for they are made up. */
export const UNSAID = { best: null, but: null, picture: null, source: null }
export const SIMULATED = 'Simulated: no timetable, road or forecast was looked up.'
/** The train one takes, by when it leaves; the next one goes an hour later. */
export const trainAt = (leaves: number): TripIs => ({
  title: 'To Inés, Friday the 15th',
  stops: [
    { at: leaves - 0.45, name: 'Home', does: 'Off to the station' },
    { at: leaves, name: 'The station', does: 'On the train' },
    { at: leaves + 2.3, name: 'Vega', does: 'Walking, ten minutes' },
    { at: leaves + 2.4667, name: 'Inés', does: 'You’re there' },
  ],
})
export const FIRST_TRAIN = 17.7
export const NEXT_TRAIN = 18.7
export const roadBy = (way: 'car' | 'bus'): TripIs => {
  const [from, takes] = way === 'car' ? [17.25, 3.34] : [19.42, 4.42]
  return {
    title: 'To Inés, Friday the 15th',
    stops: [
      { at: from, name: 'Home', does: 'On the way' },
      {
        at: from + takes * 0.5,
        name: way === 'car' ? 'The pass' : 'The valley',
        does: way === 'car' ? 'Snow, slowly' : 'Half of it',
      },
      { at: from + takes, name: 'Inés', does: 'You’re there' },
    ],
  }
}
export const SKY: { says: string; hours: readonly SkyHour[] } = {
  says: 'At Inés’s, that evening',
  hours: [
    { at: '18', sky: 'snow', warm: 0, isDark: true },
    { at: '19', sky: 'snow', warm: -1, isDark: true },
    { at: '20', sky: 'clouds', warm: -2, isDark: true },
    { at: '21', sky: 'clear', warm: -2, isDark: true },
    { at: '22', sky: 'clear', warm: -4, isDark: true },
  ],
}

/** All of it, once her calendar can be read: what was there already keeps its place in it. */
const DAYS = ['Sat 9', 'Sun 10', 'Mon 11', 'Tue 12', 'Wed 13', 'Thu 14', 'Fri 15', 'Sat 16', 'Sun 17'] as const
export const DAY_OF = [0, 6, 7] as const
const theirs = (id: string, day: number, from: number, len: number, name: string) =>
  ({ id, day, from, len, name, tint: 'theirs', sure: true }) as const
export const CALENDAR = {
  days: DAYS,
  hours: { from: 9, to: 22 },
  blocks: [
    theirs('lunch', 1, 13, 2, 'Lunch'),
    theirs('review', 2, 10, 1.5, 'Demo'),
    theirs('swim', 3, 19, 1, 'Swim'),
    theirs('keys', 4, 17, 1, 'Keys'),
    theirs('call', 5, 11, 1, 'Call'),
    theirs('dentist', 6, 16.5, 1, 'Dentist'),
  ],
} satisfies Pick<WeekendContent, 'days' | 'hours' | 'blocks'>

export const CARD: Omit<PostIs, 'words'> = {
  at: { x: 0.5, y: 0.16 },
  back: [
    'Inés,',
    'I’m making Leo something that turns, and I’d like to bring it myself.',
    'My train gets in on Friday the 15th. Can I stay the weekend? And can I still have the blue table?',
    'Mara',
  ],
}
export const HIS_NAME = 'For Leo'
export const MAIL: Mail = { to: 'ines@sophia.test', name: 'Inés', subject: 'For Leo’s birthday' }
