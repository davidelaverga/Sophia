// What the weather will be like somewhere, at the hours they mean, by day and by night. A model only writes down where and when; the forecast
// comes from a service that has one (live/travel.mjs), Google's first, and is put into words here, without a model. Whose it is stays with it.
import { datesOf } from './now.mjs'

const text = { type: 'string' }
const number = { type: 'number' }

const WHERE = `Somebody asks what the weather will be like, and you write down where and when they mean, so that a weather service can be asked. The latest words count; the conversation and what lies beside them explain “there”, “that night” or “at that time”.
"place": the town by its English name, whatever language they speak: "Genoa" for "Génova". For a place within a town, the town. If they name none, it is where the outing they are speaking of goes, or else the last town they spoke of for that. Empty only if no town can be told from all of this.
"near": the one name that tells which town of that name it is: its country, such as "Italy"; in the United States its state, such as "Illinois". Where they do not say, it is the one the conversation is about, or else the largest of them.
"date": the day on which those hours begin, as YYYY-MM-DD. What is after midnight belongs to the next date: one in the night after New Year’s Eve is January 1. Without a word about the day, it is the day of the outing they are speaking of, or else today.
"from" and "until": the hours they mean, 0 to 23 for "from"; "until" goes on counting past midnight, so that ten in the evening until two is 22 and 26. An hour by itself is that hour and the next two. "In the morning" is 7 to 12, "in the afternoon" 12 to 18, "in the evening" 18 to 23, "at night" 22 to 30. A whole day, or no word about the hour, is 8 to 22.`

const SCHEMA = {
  type: 'object',
  properties: { place: text, near: text, date: text, from: number, until: number },
  required: ['place', 'near', 'date', 'from', 'until'],
  additionalProperties: false,
}
const said = (hour) => `${String(Math.floor(hour) % 24)}:00`
/** «Friday 1 January». */
const dayOf = (date) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
    .replace(',', '')
}
const isDate = (date) => /^\d{4}-\d\d-\d\d$/u.test(date) && !Number.isNaN(new Date(date).getTime())
/** Only hours there can be, and never more than a day of them. */
export function hoursMeant({ from, until }) {
  const first = Number.isFinite(from) ? Math.max(0, Math.min(23, Math.floor(from))) : 8
  const last = Number.isFinite(until) ? Math.ceil(until) : 22
  return { from: first, until: Math.min(first + 24, last > first ? last : last + 24) }
}
const WET = new Set(['rain', 'snow', 'thunder'])
/** Below this it most likely stays dry, whatever the service draws for that hour: «then rain» would say more than it knows. */
const LIKELY = 35
const looksLike = ({ sky, wet }) => (WET.has(sky) && wet !== null && wet < LIKELY ? 'mostly dry clouds' : sky)
/** «clear until 3:00, then cloudy». */
function skies(all) {
  const hours = all.map((one) => ({ ...one, sky: looksLike(one) }))
  const runs = hours.filter(({ sky }, i) => sky !== hours[i - 1]?.sky)
  if (runs.length > 3) return [...new Set(runs.map(({ sky }) => sky))].join(', ')
  return runs.map(({ sky }, i) => `${sky}${runs[i + 1] ? ` until ${said(runs[i + 1].hour)}` : ''}`).join(', then ')
}
/** Whether it gets wet is what most want to know: how likely, and when it is likeliest. */
function wetSaid(hours) {
  const its = hours.filter(({ wet }) => wet !== null)
  if (its.length === 0) return ''
  const most = its.reduce((a, b) => (b.wet > a.wet ? b : a))
  const falls = hours.find(({ sky }) => WET.has(sky))?.sky
  const what = falls === 'snow' ? 'snow' : 'rain'
  if (most.wet < 15) return `no ${what} expected, the chance is ${String(most.wet)}% at most`
  if (most.wet < LIKELY) return `a small chance of ${what}, ${String(most.wet)}% at most, at ${said(most.hour)}`
  return `the chance of ${what} is highest at ${said(most.hour)}, with ${String(most.wet)}%`
}
/** All of it in a few words, exactly as it was forecast. */
export function skyInWords(hours) {
  const temps = hours.flatMap(({ temp }) => (temp === null ? [] : [Math.round(temp)]))
  const [low, high] = [Math.min(...temps), Math.max(...temps)]
  const wind = Math.round(Math.max(0, ...hours.map((h) => h.wind ?? 0)))
  return [
    wetSaid(hours),
    skies(hours),
    temps.length > 0 && (low === high ? `${String(low)}°` : `${String(low)}° to ${String(high)}°`),
    wind >= 30 && `wind up to ${String(wind)} km/h`,
  ]
    .filter(Boolean)
    .join('; ')
}

export const weatherer = ({ shaped, talk, travel, model, now = () => new Date() }) => ({
  async weather({ lines, latest, memory = '' }, signal) {
    const is = await shaped('weather', {
      model,
      rules: WHERE,
      content: `${datesOf(now(), 9)}\n${memory ? `What is beside them:\n${memory}\n\n` : ''}The conversation:\n${talk(lines)}\n\nWhat they ask: "${latest}"`,
      schema: SCHEMA,
      most: 800,
      keep: 0.001,
      signal,
    })
    // Which of that name it is stands with it: whoever meant another one sees it.
    const place = [is.place.split(',')[0], is.near]
      .map((one) => one.trim())
      .filter(Boolean)
      .join(', ')
    const date = isDate(is.date) ? is.date : ''
    if (is.place.trim() === '' || date === '')
      return { place, day: '', when: '', says: '', short: '', source: null, hours: [] }
    const { from, until } = hoursMeant(is)
    const at = await travel.locates(place, signal)
    const sky = at && (await travel.sky(at, date, signal, { from, to: until - 1 }))
    const hours = sky?.hours ?? []
    return {
      place,
      day: dayOf(date),
      when: `${said(from)} to ${said(until)}`,
      says: hours.length > 0 ? skyInWords(hours) : '',
      // What most want to know first, by itself.
      short: hours.length > 0 ? wetSaid(hours) || skies(hours) : '',
      source: hours.length > 0 ? sky.source : null,
      hours,
    }
  },
})
