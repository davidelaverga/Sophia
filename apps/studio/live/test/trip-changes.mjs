// A trip, sentences about it, and how it has to stand afterwards: what must be so, and that all the rest is as it was. Used by
// trip-changes.live.mjs with the real model. The names are invented.
import { changed, homeOf, thereOf, things, WAY } from '../../fixtures/live-one-trip.ts'

export const at = (hour, minute = 0) => hour * 60 + minute
export const you = (text) => ({ who: 'you', text })
export const her = (text) => ({ who: 'sophia', text })
/** A dinner at seven in Ancona, from Genoa, there by half past six, with a break of 45 minutes on the way. */
export const dinnerTrip = {
  home: 'Genoa',
  where: 'Ancona',
  size: 'only',
  by: 'car',
  drive: { there: at(4, 45), back: at(4, 45) },
  trains: null,
  leave: null,
  arrive: at(18, 30),
  night: 'stays',
  homeFrom: null,
  homeBy: null,
  parts: [
    {
      id: 's1',
      kind: 'stop',
      way: 'there',
      name: 'Break',
      place: '',
      town: '',
      source: '',
      after: null,
      adds: 0,
      len: 45,
    },
    {
      id: 't1',
      kind: 'thing',
      name: 'Dinner at Ada’s',
      place: '',
      source: '',
      from: at(19),
      fromIs: 'theirs',
      len: at(3),
      lenIs: 'guessed',
      own: null,
      isHome: true,
      shown: null,
    },
  ],
  inWeek: false,
}
const stop = (id, name, after, says) => ({
  id,
  of: 'lunch',
  is: { name, place: '', town: 'Bologna', source: `https://example.org/${id}`, after, adds: 0 },
  isStop: true,
  way: 'there',
  as: 'Lunch',
  says,
  isTaken: false,
})
const event = (id, name, place, own, fits, says) => ({
  id,
  of: 'night',
  is: { name, place, town: 'Ancona', source: `https://example.org/${id}`, own, fits },
  isStop: false,
  way: 'there',
  as: '',
  says,
  isTaken: false,
})
export const stops = [
  stop('o1', 'Area Esino Est', at(1, 38), 'a stop on the motorway there, self-service restaurant, about 14:40'),
  stop('o2', 'Area Conero Ovest', at(1, 19), 'a stop on the motorway there, pizza counter, about 14:20'),
]
export const events = [
  event(
    'o5',
    'Night of Songs',
    'Piazza Roma',
    { from: at(17), until: at(26) },
    { from: at(24, 30), until: at(26) },
    'an event on Piazza Roma, goes on from 17:00 to 2:00; what fits “after midnight”: songs from 0:30 to 2:00; free',
  ),
  event(
    'o6',
    'Gala at the Harbour',
    'Harbour Club',
    { from: at(20, 30), until: at(28) },
    { from: at(24), until: at(28) },
    'an event at the Harbour Club, dinner from 20:30, music from midnight, 130 euros',
  ),
]
const does = (one, ...changes) => {
  const is = changed(one, changes)
  if ('wrong' in is) throw new Error(is.wrong.join(' '))
  return is.trip
}
export const steps = {
  lunch: { do: 'stop', way: 'there', name: 'Lunch', len: null, at: stops[0].is },
  early: { do: 'shift', id: WAY, by: -20 },
  songs: { do: 'thing', name: '', from: null, len: null, at: events[0].is },
}
const start = dinnerTrip
const lunch = does(start, steps.lunch)
const early = does(lunch, { do: 'leave', is: { at: at(12, 40), isExact: true } })
const all = does(early, steps.songs)

/* ── What has to be so ── */
export const leaves = (minute) => (one) => thereOf(one)?.from === minute
export const thing = (words, from, len) => (one) => {
  const its = things(one).filter(({ name }) => words.test(name))
  return its.length === 1 && its[0].from === from && (len === undefined || its[0].len === len)
}
export const stopAt = (words, len) => (one) => {
  const its = thereOf(one)?.stops ?? []
  return its.length === 1 && words.test(its[0].stop.place) && (len === undefined || its[0].stop.len === len)
}
export const isDinner = thing(/dinner/iu, at(19))
export const isSongs = thing(/songs/iu, at(24, 30))
export const isIn = (one) => one.inWeek
const isAsBefore = (was) => (one) => JSON.stringify(one) === JSON.stringify(was)
const isEarly = leaves(at(12, 40))
const isLunch = stopAt(/Esino/u)
const said = (...words) => words.map((one) => you(one))

export const cases = [
  {
    name: 'takes the second one by what it has',
    one: start,
    options: stops,
    lines: [
      her('I found Area Esino Est with a restaurant, at 14:40, and Area Conero Ovest with pizza, at 14:20.'),
      you('Let’s take the one with the restaurant and leave twenty minutes earlier, so we have time to eat.'),
    ],
    so: [isEarly, isLunch, isDinner],
  },
  {
    name: 'it wasn’t done, so it is done now',
    one: lunch,
    options: stops,
    lines: [
      you('We leave twenty minutes earlier.'),
      her('Your lunch is at Area Esino Est.'),
      you('But I told you that we leave twenty minutes earlier.'),
    ],
    so: [isEarly, isLunch, isDinner],
  },
  {
    name: 'takes the event, for when they asked',
    one: early,
    options: events,
    lines: [
      you('Is there something nice after midnight?'),
      her('Night of Songs is free, and the Gala at the Harbour costs 130 euros.'),
      you('Okay, I’ll go with the Night of Songs.'),
    ],
    so: [isEarly, isLunch, isDinner, isSongs],
  },
  {
    name: 'the event and the calendar',
    one: early,
    options: events,
    lines: [her('Night of Songs is on Piazza Roma.'), you('I confirm that one. Put it in my calendar.')],
    so: [isEarly, isDinner, isSongs, isIn],
  },
  {
    name: 'two hours put right at once',
    one: does(early, { do: 'thing', name: 'Night of Songs', from: at(22), len: null, at: events[0].is }),
    options: events,
    lines: [you('No, the dinner is at seven and the songs come after midnight.')],
    so: [isEarly, isLunch, isDinner, isSongs],
  },
  {
    name: 'until two, and home at ten',
    one: all,
    options: events,
    lines: said('We stay at the songs until two, not longer, and the next day we drive home at ten.'),
    so: [isDinner, isSongs, isEarly, (one) => homeOf(one)?.from === at(34)],
  },
  {
    name: 'no lunch, but the break',
    one: early,
    options: stops,
    lines: said('Forget about the lunch there, but I still want the break.'),
    so: [stopAt(/^$/u), isDinner, isEarly],
  },
  {
    name: 'the other stop, and shorter',
    one: early,
    options: stops,
    lines: said('Let’s rather stop at the Conero one, and half an hour is enough.'),
    so: [stopAt(/Conero/u, 30), isDinner, isEarly],
  },
  {
    name: 'no stop at all, and leave at one',
    one: all,
    options: stops,
    lines: said('You know what, we drive through without stopping and leave at one.'),
    so: [(one) => thereOf(one)?.stops.length === 0, leaves(at(13)), isDinner, isSongs],
  },
  {
    name: 'dinner later, and the calendar',
    one: all,
    options: [],
    lines: said('Ada just called, dinner is half an hour later. Put that into the calendar too.'),
    so: [thing(/dinner/iu, at(19, 30)), isSongs, isIn, isEarly],
  },
  {
    name: 'only a question',
    one: all,
    options: [],
    lines: said('And is the lunch still in there? When do we get to it?'),
    so: [isAsBefore(all)],
  },
  {
    name: 'something between the two',
    one: all,
    options: [],
    lines: said('Between the dinner and the songs we meet Leo for a drink at half past ten, for an hour.'),
    so: [isDinner, isSongs, isEarly, (one) => things(one).some(({ from, len }) => from === at(22, 30) && len === 60)],
  },
  {
    name: 'not the event after all',
    one: all,
    options: events,
    lines: said('No, let’s skip the songs, we’ll be tired.'),
    so: [(one) => things(one).length === 1, isDinner, isEarly, isLunch],
  },
  {
    name: 'home in that night',
    one: all,
    options: events,
    lines: said('Actually we don’t sleep there, we drive back right after the songs.'),
    so: [(one) => one.night === 'home' && homeOf(one)?.from === at(26), isDinner, isSongs, isEarly],
  },
  {
    name: 'there by six, whatever that means',
    one: all,
    options: events,
    lines: said('I’d like to be there at six at the latest, whatever that means for when we leave.'),
    so: [(one) => (thereOf(one)?.until ?? 0) <= at(18), isDinner, isSongs, isLunch],
  },
  {
    name: 'ten minutes later, and a shorter stop',
    one: all,
    options: events,
    lines: said('Let’s leave ten minutes later and make the stop ten minutes shorter.'),
    so: [leaves(at(12, 50)), stopAt(/Esino/u, 35), isDinner, isSongs],
  },
  {
    name: 'dinner at half past eight',
    one: all,
    options: [],
    lines: said('Dinner’s only at half past eight, Leo says.'),
    so: [thing(/dinner/iu, at(20, 30)), isSongs, isEarly, isLunch],
  },
  {
    name: 'a coffee as well',
    one: all,
    options: [],
    lines: said('Could we also have a quick coffee break on the way, fifteen minutes or so?'),
    so: [(one) => thereOf(one)?.stops.some(({ stop: { len } }) => len === 15) === true, isDinner, isSongs],
  },
  {
    name: 'the songs from one',
    one: all,
    options: events,
    lines: said('Let’s not hurry after dinner, we’ll get to the songs around one.'),
    so: [thing(/songs/iu, at(25)), isDinner, isEarly],
  },
  {
    name: 'an hour and a half earlier',
    one: lunch,
    options: [],
    lines: said('I want more time with Ada, can we go an hour and a half earlier?'),
    so: [leaves(at(11, 30)), isDinner, isLunch],
  },
  {
    name: 'lunch there on the next day',
    one: all,
    options: [],
    lines: said('On the day after we have lunch with them at half past twelve and then drive home at three.'),
    so: [
      (one) => homeOf(one)?.from === at(39),
      (one) => things(one).some(({ from }) => from === at(36, 30)),
      isDinner,
      isSongs,
      isEarly,
    ],
  },
  {
    name: 'only thanks',
    one: all,
    options: events,
    lines: [
      her('It’s all in: you leave at twelve-forty and are there at ten past six.'),
      you('Perfect, thank you, that sounds lovely.'),
    ],
    so: [isAsBefore(all)],
  },
  {
    name: 'the other event instead',
    one: all,
    options: events,
    lines: said('Hmm, let’s take the gala instead of the songs.'),
    so: [
      (one) => things(one).length === 2 && things(one).some(({ name, from }) => /gala/iu.test(name) && from >= at(24)),
      isDinner,
      isEarly,
    ],
  },
  {
    name: 'dinner until eleven',
    one: all,
    options: [],
    lines: said('The dinner will surely go on until eleven.'),
    so: [thing(/dinner/iu, at(19), at(4)), isSongs, isEarly],
  },
  {
    name: 'back to how it was, in words',
    one: does(all, { do: 'leave', is: { at: at(11), isExact: true } }),
    options: [],
    log: [
      {
        words: 'Let’s leave at eleven.',
        before: all,
        after: does(all, { do: 'leave', is: { at: at(11), isExact: true } }),
      },
    ],
    lines: [
      you('Let’s leave at eleven.'),
      her('You leave at eleven now.'),
      you('No, too early, back to what we had, twelve forty.'),
    ],
    so: [isEarly, isDinner, isSongs],
  },
  {
    name: 'why they said it, once more',
    one: early,
    options: [],
    log: [{ words: 'We start the trip twenty minutes earlier.', before: lunch, after: early }],
    lines: [
      you('We start the trip twenty minutes earlier.'),
      her('You leave at twenty to one now.'),
      you('That’s why I counted for a departure twenty minutes earlier, they only serve lunch until three.'),
    ],
    so: [isEarly, isDinner],
  },
  {
    name: 'and still earlier, on top of it',
    one: early,
    options: [],
    log: [{ words: 'We start the trip twenty minutes earlier.', before: lunch, after: early }],
    lines: [
      you('We start the trip twenty minutes earlier.'),
      her('You leave at twenty to one now.'),
      you('Make it another twenty minutes earlier.'),
    ],
    so: [(one) => thereOf(one)?.from === at(12, 20), isDinner],
  },
  {
    name: 'three wishes at once',
    one: early,
    options: events,
    lines: [
      her('Night of Songs is free, and the Gala costs 130 euros.'),
      you('Take the free one for after midnight, we sleep there, and put everything in my calendar.'),
    ],
    so: [isSongs, isDinner, isIn, (one) => one.night === 'stays', isEarly],
  },
  {
    name: 'a stop on the way home',
    one: does(all, { do: 'home', is: { at: at(34), isExact: true } }),
    options: [],
    lines: said('And on the way back we also want to stop for half an hour.'),
    so: [
      (one) => homeOf(one)?.stops.length === 1 && homeOf(one)?.stops[0].stop.len === 30,
      isLunch,
      isDinner,
      isSongs,
      isEarly,
    ],
  },
  {
    name: 'home by midnight',
    one: start,
    options: [],
    lines: said('We drive home that night, and I want to be in bed at home by two.'),
    so: [(one) => (homeOf(one)?.until ?? 0) === at(26), (one) => one.night === 'home', isDinner],
  },
]
