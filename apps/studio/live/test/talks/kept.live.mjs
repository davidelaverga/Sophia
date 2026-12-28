// One evening away, changed again and again, put together from what once went wrong in a test: they left at another hour than they said, an
// event for after midnight took the place of the dinner, a change was done twice or not at all, and the calendar had something else in it than
// the day. Here only what stands there in the end counts, and that all the rest is as it was. The models, the pages, the way and its hours are
// real, Google Calendar is a stand-in; about forty cents. It needs any GOOGLE_CLIENT_ID:
// node test/talks/kept.live.mjs
import { calendarOf } from './calendar.mjs'
import { talks } from './talk.mjs'

const { calendar, before } = calendarOf([])
const minutes = (clock) => {
  const [h, m] = clock.split(':').map(Number)
  return h * 60 + m
}
/** «12:40 Drive to Ancona (2 h 5)»: what it is and when, in minutes; what is in the night or on the next day is after all the rest. */
const linesOf = ({ day }) =>
  day.map((line) => {
    const [, clock, name, took] = /^(\d{1,2}:\d\d) (.*) \(([^()]*)\)$/u.exec(line)
    return { name, at: minutes(clock) + (/night|next day/u.test(took) ? 1440 : 0) }
  })
const one = (seen, words) => linesOf(seen).find(({ name }) => words.test(name))
const [DRIVE, DINNER, STOP] = [/^(?:drive|on the way)/iu, /dinner/iu, /lunch|stop|break/iu]
const at = (seen, words) => one(seen, words)?.at ?? null
/** How it stood when it was last as it had to be. */
let was = null
const keeps = (seen) => {
  was = seen
  return true
}
const isAsItWas =
  (...words) =>
  (seen) =>
    words.every((is) => at(seen, is) !== null && at(seen, is) === at(was, is))
/** The one thing there that they go to after midnight. */
const night = (seen) =>
  linesOf(seen).find(({ name, at: from }) => from >= 1440 && !DRIVE.test(name) && !DINNER.test(name))
/** Every part of the day stands in the week, at the same hour. */
const isInWeek = (seen) =>
  seen.day.every((line) => {
    const clock = line.split(' ')[0]
    return seen.week.some((of) => of.includes(clock))
  })
/** And in Google Calendar as well, with the very same hours. */
const isInGoogle = (seen) => {
  const there = [...calendar.values()].map(({ start }) => minutes(start.dateTime.slice(11, 16)))
  return there.length === linesOf(seen).length && linesOf(seen).every(({ at: from }) => there.includes(from % 1440))
}

const wrong = await talks(
  [
    {
      says: 'Please, would you help me plan the trip for the New Year’s Eve dinner at Ada’s in Ancona? The dinner starts at seven, and I want to arrive there not earlier than one hour before but not later than half an hour before. We drive by car from Genoa, with a forty-five-minute stop in between, and we stay over.',
      waits: 60_000,
      so: {
        'the dinner is at seven': (seen) => at(seen, DINNER) === 1140,
        'there is time for a stop on the way': (seen) => /45.minute/u.test(seen.told) && at(seen, DRIVE) !== null,
      },
    },
    { says: 'We don’t know yet when we drive home.', waits: 20_000, so: { 'it stands as it did': keeps } },
    {
      says: 'We need a place where we can have lunch, between two and half past two at most, and we keep the stop within the forty-five minutes. On the motorway, please.',
      waits: 90_000,
      so: { 'there is something to choose from': ({ options }) => options.length > 0 },
    },
    {
      says: 'Okay, the first one is good.',
      waits: 60_000,
      so: {
        'the lunch is the stop': (seen) => linesOf(seen).filter(({ name }) => STOP.test(name)).length === 1,
        'the dinner is where it was': isAsItWas(DINNER),
        'and now it is so': keeps,
      },
    },
    {
      says: 'Then let’s do something: we are going to start the trip twenty minutes before, so we have enough time for our lunch.',
      waits: 60_000,
      so: {
        'they leave twenty minutes earlier': (seen) => at(seen, DRIVE) === at(was, DRIVE) - 20,
        'they are at the lunch twenty minutes earlier': (seen) => at(seen, STOP) === at(was, STOP) - 20,
        'the dinner is where it was': isAsItWas(DINNER),
        'and now it is so': keeps,
      },
    },
    {
      says: 'That’s why I counted for a departure twenty minutes earlier, because they only serve lunch until three.',
      waits: 40_000,
      so: { 'it is not done a second time': isAsItWas(DRIVE, STOP, DINNER) },
    },
    {
      says: 'Okay, that works. And would you look for some options for events after midnight?',
      waits: 90_000,
      so: { 'there is something to choose from': ({ options }) => options.length > 0 },
    },
    {
      says: 'Okay, I will go with the first one.',
      waits: 60_000,
      so: {
        'they go there after midnight': (seen) => night(seen) !== undefined,
        'and all the rest is where it was': isAsItWas(DRIVE, STOP, DINNER),
      },
    },
    {
      says: 'We go to that event after midnight, when it’s already going on, right? The dinner is at seven.',
      waits: 40_000,
      so: {
        'it is still after midnight': (seen) => night(seen) !== undefined,
        'and all the rest is where it was': isAsItWas(DRIVE, STOP, DINNER),
      },
    },
    {
      says: 'Okay, thank you. Can you add the trip to the calendar, please?',
      waits: 40_000,
      so: {
        'the week has it all, at the same hours': isInWeek,
        'and nothing was moved': isAsItWas(DRIVE, STOP, DINNER),
      },
    },
    {
      presses: ['Google'],
      so: { 'Google Calendar has it all, at the same hours': isInGoogle, 'and now it is so': keeps },
    },
    {
      says: 'We leave at ten past twelve after all.',
      waits: 40_000,
      pause: 9000,
      so: {
        'they leave at that very hour': (seen) => at(seen, DRIVE) === 730,
        'the dinner is where it was': isAsItWas(DINNER),
        'the event is still after midnight': (seen) => night(seen) !== undefined,
        'the week goes along': isInWeek,
        'Google Calendar waits for their yes': (seen) => seen.choices.some((label) => /Change it there/u.test(label)),
      },
    },
    { says: 'Yes, please.', waits: 40_000, so: { 'Google Calendar goes along': isInGoogle } },
    {
      says: 'And we drive home on Friday at eleven in the morning.',
      waits: 60_000,
      so: {
        'the way home is at eleven on the next day': (seen) =>
          linesOf(seen).some(({ at: from }) => from === 1440 + 660),
        'the week has it as well': isInWeek,
      },
    },
  ],
  { before, pictures: process.env.PICTURES ?? null },
)
console.log(wrong === 0 ? 'All of it is as it has to be.' : `${String(wrong)} of it is not as it has to be.`)
process.exitCode = wrong === 0 ? 0 : 1
