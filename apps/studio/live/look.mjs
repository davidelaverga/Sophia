// Where something really is, and what there is to see of it: a place by its own name and in the right town, its photos on Google's own card,
// and where there are none the picture its own page gives of itself, once it was looked at. What isn't certain is not shown.
import { apart } from './travel.mjs'

const SHOWS = {
  type: 'object',
  properties: { shows: { type: 'string', enum: ['it', 'no'] } },
  required: ['shows'],
  additionalProperties: false,
}
const LOOKS = `You are shown the picture a web page gives of itself, and say whether it is a real picture of what somebody wants to choose. "shows": "it" if one can see that place, that event or something of it, such as its room, its food, its stage or its poster; "no" for a logo, a map, an empty or generic picture, a portrait that has nothing to do with it, another place, or where one can't tell.`

/** A map that answers with something this far from the town, in kilometres, means something else. */
const NEAR = 30

/* ── The picture a page gives for a link to it ── */
const MOST = 400_000
/** Only a page out on the web: nothing on this computer or in this house is ever asked. */
export function isOut(url) {
  if (!URL.canParse(url)) return false
  const { protocol, hostname, port, username } = new URL(url)
  const isName = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/iu.test(hostname)
  return (
    /^https?:$/u.test(protocol) &&
    isName &&
    port === '' &&
    username === '' &&
    !/\.(?:local|localhost|internal|home|lan|arpa|test)$/iu.test(hostname)
  )
}
const unescaped = (is) => is.replaceAll('&amp;', '&').replaceAll('&#38;', '&').trim()
/** «og:image», which a page has so that others can show it beside a link. */
export function pictureIn(html, url) {
  const tags = html.match(/<meta\b[^>]*>/giu) ?? []
  const of = (name) =>
    tags.flatMap((tag) => {
      const is = new RegExp(`\\b(?:property|name)\\s*=\\s*["']${name}["']`, 'iu').test(tag)
      const [, , src] = /\bcontent\s*=\s*(["'])(.*?)\1/iu.exec(tag) ?? []
      return is && src ? [unescaped(src)] : []
    })[0]
  const src = of('og:image:secure_url') ?? of('og:image') ?? of('twitter:image')
  if (!src || !URL.canParse(src, url)) return ''
  const is = new URL(src, url).href
  return isOut(is) && is.startsWith('https:') && !/logo|icon|placeholder/iu.test(new URL(is).pathname) ? is : ''
}
async function headOf(r) {
  let html = ''
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    html += part
    if (html.length > MOST || html.includes('</head>')) break
  }
  return html
}
/** As the page has it; empty where it has none, or doesn't answer. */
export async function pictureOf(url, get = globalThis.fetch, signal = undefined) {
  const stop = AbortSignal.timeout(6000)
  try {
    let at = url
    for (let hop = 0; hop < 4; hop += 1) {
      if (!isOut(at)) return ''
      const r = await get(at, {
        redirect: 'manual',
        headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; SophiaLiveTest/1.0; link preview)' },
        signal: signal ? AbortSignal.any([signal, stop]) : stop,
      })
      const next = r.headers.get('location')
      if (r.status >= 300 && r.status < 400 && next) at = new URL(next, at).href
      else return r.ok && /html/u.test(r.headers.get('content-type') ?? '') ? pictureIn(await headOf(r), at) : ''
    }
  } catch (error) {
    if (signal?.aborted) throw error
  }
  return ''
}

/** Where something really is and what there is to see of it, and nothing where that isn't certain. */
export function looker({ shaped, model, travel, get = globalThis.fetch, note = () => {} }) {
  /** Where a map has it, by the name of the place and never of what goes on there; nothing where it answers with something else, far from that town. */
  async function onMap({ name, venue, town }, isEvent, signal) {
    if (isEvent && !venue) return null
    const [at, around] = await Promise.all([
      travel.locates([venue || name, town].filter(Boolean).join(', '), signal),
      town === '' ? null : travel.locates(town, signal),
    ])
    if (!at || !around || !Number.isFinite(at.lat) || !Number.isFinite(around.lat)) return at
    if (apart(at, around) <= NEAR) return at
    note(`Not shown on a map, too far from ${town}: ${venue || name}`)
    return null
  }
  /** The picture of its own page, once it was looked at: one that shows something else is worse than none. */
  async function pageShows({ name, what, source }, signal) {
    const src = source === '' ? '' : await pictureOf(source, get, signal)
    if (src === '') return ''
    try {
      const { shows } = await shaped('picture looked at', {
        model,
        rules: LOOKS,
        content: [
          { type: 'input_text', text: `What they want to choose: ${name}. ${what}` },
          { type: 'input_image', image_url: src, detail: 'low' },
        ],
        schema: SHOWS,
        most: 400,
        keep: 0.004,
        signal,
      })
      return shows === 'it' ? src : ''
    } catch (error) {
      if (signal?.aborted) throw error
      note(`A picture could not be looked at: ${error.message}`)
      return ''
    }
  }
  /** Where it is, and what there is to see of it: a place on Google's own card, and if that has no photo, or it is an event, the picture of its page. */
  async function looksAt(o, { isPlace, isEvent = false }, signal) {
    const at = isPlace ? await onMap(o, isEvent, signal) : null
    const hasPhotos = isPlace && !isEvent && at?.id && at.photos !== 0
    const picture = !isPlace
      ? o.source === ''
        ? ''
        : await pictureOf(o.source, get, signal)
      : hasPhotos
        ? ''
        : await pageShows(o, signal)
    return { ...o, at, place: at?.id && at.photos !== 0 ? at.id : '', url: at?.url ?? '', picture }
  }
  return { onMap, looksAt }
}
