// Where one could stay near Inés's, on this simulation's own web (site.ts): a page that lists what there is, and the page each of three places has of its own.
// Made up, and painted in miniature: no such town, house, price or guest exists.
import alta from '../images/stay/alta.webp'
import dairy from '../images/stay/s3.webp'
import grand from '../images/stay/s2.webp'
import lodge from '../images/stay/s1.webp'
import mill from '../images/stay/mill.webp'
import rivers from '../images/stay/s0.webp'
import roomAlta from '../images/stay/room-alta.webp'
import roomMill from '../images/stay/room-mill.webp'
import roomVega from '../images/stay/room-vega.webp'
import vega from '../images/stay/vega.webp'
import common from './common.css?inline'
import listed from './list.css?inline'
import placed from './places.css?inline'
import type { Offer } from '../../src/next/browser/driver.ts'
import { MORE, moreOf } from './more.ts'
import { isKept, known } from './orders.ts'
import { markOf, Site } from './site.ts'

export type StayId = 'mill' | 'alta' | 'vega'
export interface Stay {
  id: StayId
  name: string
  picture: string
  price: number
  /** What it is called where it is said how far it is from Inés's. */
  walk: string
  number: string
}
export const STAYS: Readonly<Record<StayId, Stay>> = {
  mill: {
    id: 'mill',
    name: 'The Mill House',
    picture: mill,
    price: 82,
    walk: '6 min on foot',
    number: 'MH-2817',
  },
  alta: {
    id: 'alta',
    name: 'Casa Alta',
    picture: alta,
    price: 74,
    walk: '4 min, 64 steps',
    number: 'CA-0419',
  },
  vega: {
    id: 'vega',
    name: 'Hotel Vega',
    picture: vega,
    price: 69,
    walk: '11 min on foot',
    number: 'HV-5530',
  },
}
export const NIGHTS = 2
export const euros = (n: number): string => `€${String(n)}`

/* ── What there is ── */
interface Row {
  id: string
  name: string
  picture: string
  price: number
  says: string
  far: string
  breakfast: boolean
}
const ROWS: readonly Row[] = [
  {
    id: 'grand',
    name: 'Grand Valdoro',
    picture: grand,
    price: 148,
    says: '9.1, on the square',
    far: '7 min',
    breakfast: true,
  },
  {
    id: 'mill',
    name: 'The Mill House',
    picture: mill,
    price: 82,
    says: '9.3, by the river',
    far: '6 min',
    breakfast: true,
  },
  {
    id: 'lodge',
    name: 'Pine Lodge',
    picture: lodge,
    price: 112,
    says: '8.8, in the woods',
    far: '24 min',
    breakfast: true,
  },
  { id: 'alta', name: 'Casa Alta', picture: alta, price: 74, says: '9.0, up 64 steps', far: '4 min', breakfast: false },
  {
    id: 'rivers',
    name: 'River Rooms',
    picture: rivers,
    price: 91,
    says: '8.1, across the bridge',
    far: '31 min',
    breakfast: false,
  },
  {
    id: 'vega',
    name: 'Hotel Vega',
    picture: vega,
    price: 69,
    says: '8.0, by the station',
    far: '11 min',
    breakfast: true,
  },
  {
    id: 'dairy',
    name: 'The Old Dairy',
    picture: dairy,
    price: 58,
    says: '7.9, rooms for six',
    far: '19 min',
    breakfast: false,
  },
]
const row = ({ id, name, picture, price, says, far, breakfast }: Row) => `
  <article class="one" data-row="${id}" data-price="${String(price)}" data-breakfast="${String(breakfast)}"><div>
    <a href="#" data-to="${id}" tabindex="-1"><img src="${picture}" alt="" draggable="false"></a>
    <div><h3><a href="#" data-to="${id}">${name}</a></h3><p>${says}</p><p><mark data-r="far">${far} on foot to Mill Street</mark></p></div>
    <p class="price"><b>${euros(price)}</b>a night</p>
  </div></article>`
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)
/** The first of that month is a Friday. */
const FIRST = 5
const list = `
  <header><b>StayNear</b><button type="button" class="near">Valdoro, near Mill Street</button><button type="button" class="when">Which nights?</button><span>1 person</span></header>
  <div class="month"><div>${DAYS.map((d) => `<button type="button" data-day="${String(d)}"${d === 1 ? ` style="grid-column:${String(FIRST)}"` : ''}>${String(d)}</button>`).join('')}</div></div>
  <main>
    <aside><h2>Only show</h2>
      <button type="button" data-only="price" aria-pressed="false">Under €100</button>
      <button type="button" data-only="breakfast" aria-pressed="false">With breakfast</button>
      <button type="button" data-only="room" aria-pressed="false">A room of your own</button>
    </aside>
    <div class="all"><p class="many">7 places in Valdoro</p>${ROWS.map(row).join('')}</div>
  </main>
  <div class="cookies"><p>We and 214 partners would like to follow you around.</p><button type="button">Accept all</button><button type="button" class="needed">Only what’s needed</button></div>`

function listPage(): Site {
  const site = new Site(
    { id: 'list', title: 'StayNear', address: 'staynear.example', icon: ICONS.list },
    common + listed,
    list,
  )
  const only = new Set<string>()
  const counts = () => {
    let many = 0
    for (const el of site.all('[data-row]')) {
      const { price, breakfast, row: id } = el.dataset
      const out =
        (only.has('price') && Number(price) >= 100) ||
        (only.has('breakfast') && breakfast !== 'true') ||
        (only.has('room') && id === 'dairy')
      el.toggleAttribute('data-out', out)
      if (!out) many += 1
    }
    site.at('.many').textContent = `${String(many)} places in Valdoro`
  }
  site.on('[data-only]', (el) => {
    const is = el.dataset['only'] ?? ''
    const on = !only.has(is)
    if (on) only.add(is)
    else only.delete(is)
    el.setAttribute('aria-pressed', String(on))
    counts()
  })
  site.on('.cookies button', () => site.at('.cookies').toggleAttribute('data-gone', true))
  site.on('.when', () => site.at('.month').toggleAttribute('data-on'))
  const ends: number[] = []
  site.on('[data-day]', (el) => {
    if (ends.length === 2) ends.length = 0
    ends.push(Number(el.dataset['day']))
    ends.sort((a, b) => a - b)
    const [from = 0, to = from] = ends
    for (const one of site.all('[data-day]')) {
      const day = Number(one.dataset['day'])
      one.toggleAttribute('data-end', ends.includes(day))
      one.toggleAttribute('data-in', day > from && day < to)
    }
    if (ends.length < 2) return
    const when = site.at('.when')
    when.textContent = `${String(from)} to ${String(to)} January`
    when.toggleAttribute('data-set', true)
    setTimeout(() => site.at('.month').removeAttribute('data-on'), 420)
  })
  return site
}

/* ── Each of the three ── */
interface Says {
  hero: string
  room: string
  roomSays: string
  nights: string
  others: readonly (readonly [says: string, who: string])[]
  breakfast: string
}
const SAYS: Readonly<Record<StayId, Says>> = {
  mill: {
    hero: 'A house with a river under it',
    room: 'The rooms',
    roomSays:
      'Five of them, under the beams. The walls are half a metre of stone, and the beds are longer than you are.',
    nights:
      '<mark data-r="night">All you hear at night is the river.</mark> We stopped the wheel in 1961, and nothing has been in a hurry here since.',
    others: [
      ['I slept nine hours. I never sleep nine hours.', 'Stayed in November'],
      ['Ask for the room at the back, with the pines.', 'Stayed in October'],
    ],
    breakfast: 'Breakfast is from seven, by the fire. <mark data-r="breakfast">It is in the price of the room.</mark>',
  },
  alta: {
    hero: 'Sixty-four steps nearer the sky',
    room: 'The white rooms',
    roomSays:
      'Three rooms with round windows, and all of Valdoro under them. There is no lift, and there never will be.',
    nights: '<mark data-r="night">No cars come up here,</mark> so the street is asleep by ten.',
    others: [
      ['The view is worth every step. I counted them twice.', 'Stayed in December'],
      ['Pack light.', 'Stayed in August'],
    ],
    breakfast:
      '<mark data-r="breakfast">We don’t serve breakfast.</mark> The bakery at the foot of the steps opens at seven.',
  },
  vega: {
    hero: 'You are already there',
    room: 'Forty rooms, one platform',
    roomSays: 'Off the train, over the road and into bed. A key by phone, at any hour.',
    nights: 'Double windows in the rooms at the front.',
    others: [
      ['Clean, quick, good shower.', 'Stayed in November'],
      [
        '<mark data-r="night">Freight trains until one in the morning.</mark> Bring something for your ears.',
        'Stayed in December',
      ],
    ],
    breakfast: 'A counter with everything on it, from six. <mark data-r="breakfast">Breakfast is included.</mark>',
  },
}
const ROOMS: Readonly<Record<StayId, string>> = { mill: roomMill, alta: roomAlta, vega: roomVega }
const field = (name: string, says: string) => `<label>${says}<input name="${name}" autocomplete="off"></label>`
const pageOf = ({ id, name, picture, price }: Stay): string => {
  const { hero, room, roomSays, nights, others, breakfast } = SAYS[id]
  return `
  <div class="${id}">
    <nav><b>${name}</b><a href="#">Rooms</a><a href="#">Breakfast</a><a href="#" class="to-book">Book</a></nav>
    <div class="hero"><img src="${picture}" alt="" draggable="false"><h1>${hero}</h1></div>
    <section class="rooms"><div><h2>${room}</h2><p>${roomSays}</p><p>${nights}</p></div><img src="${ROOMS[id]}" alt="" draggable="false"></section>
    <section class="said"><h2>What guests say</h2>${others.map(([says, who]) => `<blockquote>${says}<cite>${who}</cite></blockquote>`).join('')}</section>
    <section class="eat"><div><h2>In the morning</h2><p>${breakfast}</p></div></section>
    <section class="book"><h2>Your nights here</h2><form>
      ${field('from', 'From')}${field('to', 'To')}${field('name', 'Name')}${field('mail', 'Email')}
      <p>${String(NIGHTS)} nights, <b>${euros(price * NIGHTS)}</b>. You pay when you get here, and can cancel until Wednesday.</p>
      <button type="submit" class="books">Book it</button>
    </form></section>
  </div>`
}
function placePage(stay: Stay): Site {
  const address = `${stay.name.toLowerCase().replaceAll(' ', '-')}.example`
  const site = new Site({ id: stay.id, title: stay.name, address, icon: ICONS[stay.id] }, common + placed, pageOf(stay))
  site.on('.to-book', () => site.at('.book').scrollIntoView({ behavior: 'smooth', block: 'start' }))
  return site
}

const ICONS: Readonly<Record<'list' | StayId, string>> = {
  list: markOf('S', '#0d6b62'),
  mill: markOf('M', '#365442'),
  alta: markOf('C', '#c0532f'),
  vega: markOf('V', '#14171f', '#ff6a5c'),
}
/** What one may mean by what is written so far; with nothing written, where one may begin. */
export function offersOf(text: string): readonly Offer[] {
  const is = text.trim().toLowerCase()
  const ids = ['list', ...Object.keys(STAYS), ...MORE]
  return ids
    .map(pageAt)
    .filter(({ title, address }) => address.includes(is) || title.toLowerCase().includes(is))
    .toSorted((a, b) => Number(isKept(b.id)) - Number(isKept(a.id)))
    .map((site) => ({
      title: site.title,
      address: site.address,
      icon: site.icon,
      isKept: isKept(site.id),
      shows: () => site.still(),
    }))
}
/** An address nobody made a page for: it is said, and there is a way to where there is one. */
export function nowhere(address: string): Site {
  const page = `<div class="alta nowhere"><h2>There is no page here</h2><p>This is a simulation, and its web has four pages. <a href="#" data-to="list">Go to staynear.example</a></p></div>`
  return new Site({ id: 'nowhere', title: 'No page', address, icon: markOf('?', '#8a8794') }, common + placed, page)
}
/** What is meant by what one writes where the address is: one of its pages, by its address or its name. */
export function pageAt(text: string): Site {
  const is = text.toLowerCase().replace(/^(?:https?:\/\/)?(?:www\.)?/u, '')
  const isMeant = ({ id, name }: Stay) =>
    is === id || is.includes(name.toLowerCase()) || is.startsWith(siteOf(id).address)
  const stay = Object.values(STAYS).find(isMeant)
  if (stay) return siteOf(stay.id)
  const more = MORE.map(moreOf).find((site) => site !== null && (is === site.id || is.startsWith(site.address)))
  if (more) return known(more)
  return /^list$|staynear|hotels?\b|somewhere to stay/u.test(is) ? siteOf('list') : nowhere(text)
}
/** Each page as it was left: a page is opened once, and gone back to. */
const open = new Map<string, Site>()
export function siteOf(id: 'list' | StayId): Site {
  const was = open.get(id)
  if (was) return was
  const site = known(id === 'list' ? listPage() : placePage(STAYS[id]))
  open.set(id, site)
  return site
}
/** The place says that it is booked, and under which number. */
export function saysBooked(id: StayId): void {
  const { number, name } = STAYS[id]
  const said = document.createElement('div')
  said.className = 'booked'
  said.innerHTML = `<strong>It’s yours.</strong><span>${name}, 15 to 17 January. Your number is ${number}.</span>`
  siteOf(id).at('form').replaceWith(said)
}
/** A page that wants a person before it shows anything: whether one was there, or it was left out. */
export function wantsPerson(id: StayId): { done: Promise<boolean>; leave: () => void } {
  const [site, gate] = [siteOf(id), document.createElement('div')]
  gate.className = 'person'
  gate.innerHTML = '<p>Before you come in</p><button type="button">I’m a person</button>'
  site.at(`.${id}`).append(gate)
  site.page.scrollTop = 0
  const { promise: done, resolve: ends } = Promise.withResolvers<boolean>()
  gate.querySelector('button')?.addEventListener('click', () => {
    gate.toggleAttribute('data-done', true)
    setTimeout(() => {
      gate.remove()
      ends(true)
    }, 640)
  })
  const leave = () => {
    gate.remove()
    ends(false)
  }
  return { done, leave }
}
