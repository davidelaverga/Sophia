import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { traveller } from '../travel.mjs'
import { hoursMeant, skyInWords, weatherer } from '../weather.mjs'

const now = () => new Date(2026, 11, 27, 14)
const hour = (h, is = {}) => ({ hour: h, temp: 4, sky: 'clear', wet: 5, wind: 8, ...is })
/** Google’s hours, one after another from now on, with rain at that hour of that night. */
function service({ refuses = [] } = {}) {
  const asked = []
  const json = (is, status = 200) => ({ ok: status === 200, status, json: async () => is })
  const get = async (url) => {
    asked.push(new URL(url).host)
    if (refuses.some((one) => url.includes(one))) return json({ error: { status: 'NOPE' } }, 500)
    if (url.includes('places.googleapis')) return json({ places: [{ location: { latitude: 43.6, longitude: 13.5 } }] })
    if (url.includes('geocoding')) return json({ results: [{ latitude: 43.6, longitude: 13.5, name: 'Ancona' }] })
    if (url.includes('weather.googleapis')) {
      const [many, page] = ['hours', 'pageToken'].map((name) => Number(new URL(url).searchParams.get(name) ?? 0))
      const forecastHours = Array.from({ length: Math.min(24, many - page) }, (_, i) => {
        const at = new Date(2026, 11, 27, 14 + page + i)
        const isRain = at.getDate() === 1 && at.getHours() === 3
        return {
          displayDateTime: {
            ...{ year: at.getFullYear(), month: at.getMonth() + 1, day: at.getDate() },
            // As Google does it, nought is left out.
            ...(at.getHours() > 0 && { hours: at.getHours() }),
          },
          temperature: { degrees: 6 - at.getHours() / 5 },
          weatherCondition: { type: isRain ? 'LIGHT_RAIN' : 'CLOUDY' },
          precipitation: { probability: { percent: isRain ? 45 : 10 } },
          wind: { speed: { value: 9 } },
        }
      })
      return json({ forecastHours, ...(page + 24 < many && { nextPageToken: String(page + 24) }) })
    }
    const days = ['start_date', 'end_date'].map((name) => new URL(url).searchParams.get(name))
    const time = [...new Set(days)].flatMap((day) =>
      Array.from({ length: 24 }, (_, i) => `${day}T${String(i).padStart(2, '0')}:00`),
    )
    const all = (value) => time.map(() => value)
    return json({
      elevation: 10,
      hourly: { time, temperature_2m: all(5), precipitation_probability: all(20), weather_code: all(3) },
    })
  }
  return { asked, travel: traveller({ key: 'test', get, now }) }
}
const asks = (travel, is) =>
  weatherer({ shaped: async () => ({ near: '', ...is }), talk: () => '', travel, model: 'test', now }).weather({
    lines: [],
    latest: '',
  })

describe('the weather, wherever they ask for it', () => {
  it('has the hours after midnight, from Google, with the chance of rain', async () => {
    const { asked, travel } = service()
    const is = await asks(travel, { place: 'Ancona', near: 'Italy', date: '2027-01-01', from: 0, until: 5 })
    assert.deepEqual([is.place, is.day, is.when], ['Ancona, Italy', 'Friday 1 January', '0:00 to 5:00'])
    assert.deepEqual(
      is.hours.map((one) => one.hour),
      [0, 1, 2, 3, 4],
    )
    assert.equal(is.source.name, 'Google Maps')
    assert.match(is.says, /^the chance of rain is highest at 3:00, with 45%; cloudy until 3:00, then rain until 4:00/u)
    assert.ok(asked.includes('weather.googleapis.com'))
  })
  it('doesn’t say that it rains where it most likely stays dry', () => {
    const night = [hour(24), hour(25), hour(26, { sky: 'rain', wet: 20 })]
    assert.match(
      skyInWords(night),
      /^a small chance of rain, 20% at most, at 2:00; clear until 2:00, then mostly dry clouds/u,
    )
  })
  it('goes on past midnight, where the evening does', async () => {
    const { travel } = service()
    const is = await asks(travel, { place: 'Ancona', date: '2026-12-31', from: 22, until: 28 })
    assert.deepEqual([is.when, is.hours.map((one) => one.hour)], ['22:00 to 4:00', [22, 23, 24, 25, 26, 27]])
  })
  it('takes the other service where Google has nothing, and says whose it is', async () => {
    const { travel } = service({ refuses: ['weather.googleapis'] })
    const is = await asks(travel, { place: 'Ancona', date: '2026-12-31', from: 22, until: 28 })
    assert.deepEqual([is.source.name, is.hours.length], ['Open-Meteo', 6])
  })
  it('makes nothing up where nobody knows it, nor where it isn’t clear what they mean', async () => {
    const { travel } = service()
    const far = await asks(travel, { place: 'Ancona', date: '2027-03-01', from: 8, until: 22 })
    assert.deepEqual([far.source, far.says, far.hours], [null, '', []])
    assert.equal((await asks(travel, { place: '', date: '2027-01-01', from: 0, until: 5 })).day, '')
  })
  it('leaves the day of a trip as it was: from the morning to the evening', async () => {
    const { travel } = service()
    const { hours } = await travel.sky({ lat: 43.6, lng: 13.5 }, '2026-12-31')
    assert.deepEqual([hours[0].hour, hours.at(-1).hour], [7, 21])
  })
  it('takes hours as they are meant', () => {
    assert.deepEqual(hoursMeant({ from: 22, until: 2 }), { from: 22, until: 26 })
    assert.deepEqual(hoursMeant({ from: 8, until: 99 }), { from: 8, until: 32 })
    assert.deepEqual(hoursMeant({ from: Number.NaN, until: Number.NaN }), { from: 8, until: 22 })
  })
  it('says first whether it gets wet', () => {
    assert.equal(skyInWords([hour(0), hour(1)]), 'no rain expected, the chance is 5% at most; clear; 4°')
    assert.match(skyInWords([hour(0), hour(1, { sky: 'snow', wet: 70, temp: -1 })]), /^the chance of snow is highest/u)
  })
})
