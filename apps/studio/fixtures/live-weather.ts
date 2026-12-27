// What the weather will be like, by day or by night, wherever they ask for it: it comes from a service that has the forecast, Google's
// first (live/weather.mjs), and she says whose it is. Only where none of them has those hours is it looked up on the web, and that is said.
import { hers, note, rest } from '../src/next/self/acts.ts'
import { ask } from './live-ask.ts'
import { hasGoogle } from './live-connected.ts'
import { orSays, saysIt, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
import { showsWeather, weatherOf } from './live-weather-card.ts'

const byWhom = (name: string): string => (name === 'Google Maps' ? 'Google' : name)

/** `onWeb` looks it up on the web. */
export function wantsWeather(latest: string, memory: () => string, onWeb: () => void): void {
  orSays(
    'look at the forecast',
    () => wantsWeather(latest, memory, onWeb),
    async (a) => {
      hers('check', 'is looking at the forecast')
      const is = await waits(a, (signal) => ask('weather', { lines: lines(), latest, memory: memory() }, signal))
      rest()
      if (is.day === '')
        return saysIt(
          'They want to know what the weather will be like, and it is not clear where. Ask for the town in one short question.',
          'Where shall I look?',
        )
      const where = `${is.place}, ${is.day}, ${is.when}`
      if (!is.source) {
        note(`No forecast yet for ${where}: looks on the web`, 'no')
        saysIt(
          `Neither Google nor the other weather service has a forecast for ${where} yet. You are looking on the web now. Say so in one short sentence.`,
          `There’s no forecast yet for ${where}. I’m looking on the web.`,
        )
        return onWeb()
      }
      const by = byWhom(is.source.name)
      const notGoogle = hasGoogle() ? '' : ' Say too that it isn’t Google’s, because Google isn’t connected.'
      // Asked in two breaths, or for more hours of the same day: it is not told all over again.
      const told = weatherOf(is)
      const isAgain = told !== null && Date.now() - told.at < 60_000
      const before = isAgain
        ? ` You told them a moment ago of ${told.when}: ${told.says}. Say only what is new to them, in one short sentence.`
        : ''
      showsWeather(is)
      note(`${by}’s forecast for ${where}: ${is.says}`)
      const each = is.hours.map(
        ({ hour, sky, temp, wet }) =>
          `${String(hour % 24)}:00 ${sky}${temp === null ? '' : ` ${String(Math.round(temp))}°`}${wet === null ? '' : ` ${String(wet)}%`}`,
      )
      saysIt(
        `The forecast by ${by} for ${where} is open in front of them, hour by hour: ${is.says}. Say in one or two short sentences what they wanted to know of it, with these numbers only, and that it is ${by}’s forecast.${before}${notGoogle} Hour by hour, with the chance of rain or snow, in case they ask more: ${each.join(', ')}.`,
        `${is.place}, ${is.day}, ${is.when}: ${is.says}. That’s ${by}’s forecast.`,
      )
    },
  )
}
