// A night with one thing to go to, put together from what once went wrong in a test: an answer and a wish came in one sentence and the wish was lost,
// “confirm it and put it on the calendar” left the event out, “the calendar” was taken for Google’s, the weather was told and never shown, and an answer from the web was only heard. The
// models, the pages, the way and its hours are real, Google Calendar is a stand-in; about thirty cents. It needs any GOOGLE_CLIENT_ID:
// node test/talks/night.live.mjs
import { calendarOf } from './calendar.mjs'
import { talks } from './talk.mjs'

const { before } = calendarOf([])
const has = (words) => (seen) => words.test(seen.told)
const isOpen = (kind) => (seen) => seen.open === kind
const wrong = await talks(
  [
    {
      says: 'Please help me plan New Year’s Eve. We have the party at Ada’s on Thursday, in Ancona, from seven in the evening, we drive there from Genoa and want to be there at half past six. We stay over.',
      waits: 60_000,
      so: { 'the way home is asked': has(/when they drive home/iu) },
    },
    {
      says: 'Um, we don’t know yet, that stays open, but before we close the day I’d like you to look for something we could go to in Ancona after midnight.',
      waits: 90_000,
      so: {
        'the wish is not lost with the answer': has(/Which one do you like|found nothing for that/u),
        'what was found lies there': ({ options }) => options.length > 0,
      },
    },
    {
      says: 'What’s the weather from midnight to three? Will it rain?',
      waits: 40_000,
      so: { 'the forecast is told': has(/forecast by/u), 'and it is what is open now': isOpen('live-weather') },
    },
    {
      says: 'Okay, back to the event.',
      waits: 20_000,
      so: { 'what was found is open again': isOpen('self-options-made') },
    },
    {
      says: 'Okay, we go to the first one. We can confirm and we can put it on the calendar.',
      waits: 60_000,
      so: {
        'the event is in the plan': has(/New is /u),
        'and in the week here': has(/stands in it now|stands in their week now/u),
      },
    },
    {
      says: 'Very good. Can you put it on the calendar now?',
      waits: 20_000,
      so: { 'the calendar is the one here': (seen) => !/opens? a window only|Google’s window/iu.test(seen.told) },
    },
    {
      says: 'And when is the archaeological museum in Ancona open on Saturday the second?',
      waits: 60_000,
      so: { 'what was looked up is seen': isOpen('self-options-made'), 'and told': has(/You looked it up/u) },
    },
  ],
  { before, pictures: process.env.PICTURES ?? null },
)
console.log(wrong === 0 ? 'All of it is as it has to be.' : `${String(wrong)} of it is not as it has to be.`)
process.exitCode = wrong === 0 ? 0 : 1
