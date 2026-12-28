// What somebody's words change in a trip that stands there: a few small changes, each to one part of it, and nothing else. A program does
// them and reckons every hour that follows (fixtures/live-one-trip.ts), so what they don't name can't be touched; where what they want can't
// be, it is asked once more, with why.
import { clockOf } from './now.mjs'

const text = { type: 'string' }
const flag = { type: 'boolean' }
const maybe = (is) => ({ anyOf: [is, { type: 'null' }] })
const list = (items) => ({ type: 'array', items })
const one = (...values) => ({ type: 'string', enum: values })
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

const RULES = `Somebody has a trip before them, and talks. You turn their latest words into the few changes to that trip which they ask for, and nothing else. A program does them, reckons every hour that follows, and leaves everything you don't name exactly as it is.
"asked": first, each thing that their latest words ask for, in a few words, as many as there are; none if they only ask or talk. A yes, or "correct", to what she said of the trip or offered to do asks for just that: hold it against the trip as well, for it may not stand there like that yet. What they tell of it as a fact asks for it as well, such as "Dinner is only at half past eight, Leo says", and so does what they only want confirmed, such as "we get there after nine, right?": hold each of their hours against the trip as it stands, and where it stands there at another one, it is set to theirs.
"changes": what has to be done so that each of these is so afterwards. If the trip is like that already, there is nothing to do for it. Look at the trip as it stands now, not at what was said about it: if they say that something was not done, and it does not stand there, do it now.
"do":
"set": something is at another hour, of another length or at another place, or at none any more ("what" is "place" with an empty "text": when they give up the place or the lunch there and still want the break, for then the time for it stays and the place goes). "id" is the part ("way", "s1", "t1", "home"), "what" is "start" (for "way" and "home": when they set off), "end", "length", "arrive" (for "way": when they want to be there; for "home": when they want to be home), "place", "name" or "night" (only for "home", "text" is "one" if they stay, "none" if they go home that night).
"shift": it is so many minutes earlier (negative "minutes") or later than it stands there, with "what" as "arrive" for when they get there or home, or with "what" as "length" so many minutes shorter (negative) or longer. The program reckons it. If "What was changed until now" shows that this very wish is done already, it is not done twice. For setting off earlier it is "way" and "start"; stops and arrival go along by themselves.
"add": something new, or something they say is part of that day and that is not in the trip. An option they speak of as theirs ("this one", "so that we are there in time") is chosen by that, also beside another wish. "id" is "stop" for something on the way there, "stop home" for something on the way home, "thing" for something there. "text" is its name. If it is one of the options before them, "option" is its id, also when it was chosen a while ago and is not in the trip yet.
"remove": a part goes out. For a stop on the way only if they want no stop there at all, such as "without stopping"; "forget about the lunch" gives up the place, and the time to stop stays. "calendar": the trip goes into their calendar as it is, all of it. "undo": back to how it was before the last change.
Hours: "hour" and "minute" as on a clock, and "day": "that day", "night after" for anything after midnight in that same night, "next day" from the next morning on. "how": "exactly" where they named the hour, "earliest" or "latest" where they said so.
Something that begins by itself at another hour than they come: the start of a part is when THEY are there. If they said "after midnight", they are there in the night after, at the hour that is known to them for it, or at midnight.
"minutes" is a length for "add" and for "length". "because": their words that ask for it. Leave empty or null what doesn't apply, "none" where that is offered.
Not yours, for somebody else does it: which town they go to, whether by car or by train, and how long the way may take. Leave these out of "changes", and do only the rest.
"seeks": only if they want something in the trip that has to be found first and is none of the options, such as "somewhere nice for lunch there" or "a stop for coffee on the way" without a place: what to look for, in their words. A break or a meal for which they want only the time is an "add" and nothing to look for.
"anew": true only if they want the day there thought over as a whole, such as "make it calmer" or "something completely different", which no single changes can say.
"question": only if a change can't be made without knowing more, one short question. Never ask for what they have said already, and never whether something they asked for should be done.`

const SCHEMA = obj({
  asked: list(text),
  changes: list(
    obj({
      do: one('set', 'shift', 'add', 'remove', 'calendar', 'undo'),
      id: text,
      what: one('start', 'end', 'length', 'arrive', 'name', 'place', 'night', 'none'),
      hour: maybe({ type: 'number' }),
      minute: maybe({ type: 'number' }),
      day: one('that day', 'night after', 'next day', 'none'),
      how: one('exactly', 'earliest', 'latest', 'none'),
      minutes: maybe({ type: 'number' }),
      text,
      option: text,
      because: text,
    }),
  ),
  seeks: text,
  anew: flag,
  question: text,
})

/** What they have said since she spoke last belongs together. */
export function latestOf(lines, latest) {
  const from = lines.findLastIndex(({ who }) => who !== 'you') + 1
  const said = lines
    .slice(from)
    .map(({ text: words }) => words)
    .join(' ')
  return said.includes(latest) ? said : [said, latest].filter(Boolean).join(' ')
}
const optionLine = ({ id, name, says, isTaken }) =>
  `${id}: ${name}, ${says}${isTaken ? ' (they have taken this one)' : ''}`

const inShort = (changes) => JSON.stringify(changes.map(({ because: _, ...c }) => c))

export const changer =
  ({ shaped, talk, model, now = () => new Date() }) =>
  ({ trip, day, log = '', options = [], lines, latest, pressed = '', wrong = null, missed = null }, signal) =>
    shaped('changes', {
      model,
      rules: RULES,
      content: [
        `It is ${clockOf(now())}. The trip is on ${day}.`,
        `The trip as it stands now:\n${trip}`,
        `What was changed until now, newest last:\n${log || 'nothing'}`,
        `The options before them:\n${options.map(optionLine).join('\n') || 'none'}`,
        `The conversation:\n${talk(lines, 14)}`,
        pressed && `They have pressed ${pressed}, so "this" is that one.`,
        `Their latest words: "${latestOf(lines, latest)}"`,
        missed &&
          `You had read out of these words that they ask for this: ${missed.asked.join('; ')}. And you had answered with ${missed.changes.length === 0 ? 'no change at all' : `only these changes, and none of them is done yet: ${inShort(missed.changes)}`}. Hold each thing they ask for against the trip as it stands, hour by hour: what is not so there yet is changed now, and what is so already needs nothing. Give all the changes.`,
        wrong &&
          `You had answered with these changes: ${inShort(wrong.changes)}\nWith them this would be wrong, so none of them was done:\n${wrong.why.join('\n')}\nGive all the changes anew, so that it is right by what they have said; if their own words don’t settle it, change nothing and ask.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: SCHEMA,
      most: 2500,
      keep: 0.004,
      signal,
    })
