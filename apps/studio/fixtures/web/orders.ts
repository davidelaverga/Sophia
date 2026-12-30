// What is asked of a page of this simulation's web, done as whoever drives a real browser would do it (docs/plans/she-goes-out.md): each is told back by what the page is
// then. Nothing comes down and nothing goes out.
import { browserNow } from '../../src/next/browser/browser.ts'
import type { FileOut, Known, Order } from '../../src/next/browser/driver.ts'
import { knownOf, paperOf } from './more.ts'
import type { Site } from './site.ts'

const pages = new Map<string, Site>()
const kept = new Set<string>()
export const isKept = (id: string): boolean => kept.has(id)
const tells = (id: string, some: Partial<Known>): void => browserNow()?.tells(id, some)

/* ── To load it ── */
const LOADS = 520
const OFFLINE = 'You’re offline. It opens by itself when you’re back.'
const loading = new Map<string, ReturnType<typeof setTimeout>>()
function loads(id: string): void {
  clearTimeout(loading.get(id))
  tells(id, { loads: true })
  loading.set(
    id,
    setTimeout(() => {
      loading.delete(id)
      if (navigator.onLine) return tells(id, { loads: false, fails: '', asleep: false, uses: knownOf(id).uses ?? 0 })
      tells(id, { loads: false, fails: OFFLINE })
      addEventListener('online', () => browserNow()?.isOf(id).fails && loads(id), { once: true })
    }, LOADS),
  )
}

/* ── To look for something on it ── */
const lit = { all: new Highlight(), here: new Highlight() }
CSS.highlights.set('found', lit.all)
CSS.highlights.set('found-here', lit.here)
let nth = 0
function rangesOf(page: Node, text: string): readonly Range[] {
  const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
  const all: Range[] = []
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const says = (node.textContent ?? '').toLowerCase()
    for (let at = says.indexOf(text); at >= 0; at = says.indexOf(text, at + text.length)) {
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + text.length)
      if (range.getClientRects().length > 0) all.push(range)
    }
  }
  return all
}
function finds(id: string, text: string, by: -1 | 0 | 1): void {
  lit.all.clear()
  lit.here.clear()
  const site = pages.get(id)
  if (!site || text === '') return tells(id, { found: null })
  const all = rangesOf(site.page, text.toLowerCase())
  nth = by === 0 ? 0 : (nth + by + all.length) % Math.max(1, all.length)
  for (const range of all) lit.all.add(range)
  const here = all[nth]
  if (here) {
    lit.here.add(here)
    const [at, view] = [here.getBoundingClientRect(), site.page.getBoundingClientRect()]
    site.page.scrollBy({ top: at.top - view.top - view.height * 0.4, behavior: 'smooth' })
  }
  tells(id, { found: { nth: all.length === 0 ? 0 : nth + 1, of: all.length } })
}

/* ── What comes down ── */
let files: readonly FileOut[] = []
const papers = new Map<string, Site>()
const COMES = 90
function saves(id: string): void {
  const site = pages.get(id)
  if (!site) return
  const file = { id: `file-${String(files.length + 1)}`, name: `${site.title}.pdf`, size: '0.4 MB', here: 0 }
  files = [...files, file]
  papers.set(file.id, paperOf(file.id, file.name, site.still()))
  const comes = setInterval(() => {
    files = files.map((one) => (one.id === file.id ? { ...one, here: Math.min(1, one.here + 0.07) } : one))
    if (files.find((one) => one.id === file.id)?.here === 1) clearInterval(comes)
    browserNow()?.files(files)
  }, COMES)
}
export function reads(file: string): void {
  const paper = papers.get(file)
  if (paper) browserNow()?.opens(paper)
}

/* ── What it asks ── */
function answers(id: string, yes: boolean): void {
  tells(id, { asks: '' })
  if (yes) pages.get(id)?.at('.near').replaceChildren('Near you: Mill Street')
}

function zooms(id: string, to: number): void {
  const page = pages.get(id)?.page
  if (page) page.style.zoom = String(to)
  tells(id, { zoom: to })
}
function keeps(id: string, on: boolean): void {
  if (on) kept.add(id)
  else kept.delete(id)
  tells(id, { isKept: on })
}
function stops(id: string): void {
  clearTimeout(loading.get(id))
  tells(id, { loads: false })
}
/** It does nothing while it sleeps, and uses nothing; and wakes as it was. */
const sleeps = (id: string, on: boolean) => tells(id, { asleep: on, uses: on ? 0 : (knownOf(id).uses ?? 0) })
export function orders(id: string, order: Order): void {
  switch (order.is) {
    case 'again':
      return loads(id)
    case 'stop':
      return stops(id)
    case 'save':
      return saves(id)
    case 'find':
      return finds(id, order.text, order.by)
    case 'zoom':
      return zooms(id, order.to)
    case 'keep':
      return keeps(id, order.on)
    case 'hush':
      return tells(id, { sound: order.on ? 'hushed' : 'on' })
    case 'answer':
      return answers(id, order.yes)
    case 'sleep':
      return sleeps(id, order.on)
  }
}
/** A page is there: what happens on it is told from then on. */
export function known(site: Site): Site {
  if (pages.has(site.id)) return site
  const { id } = site
  pages.set(id, site)
  site.page.addEventListener('input', () => tells(id, { isWritten: true }))
  site.page.addEventListener('pointerup', () => tells(id, { marked: site.marked() }))
  site.on('.near', () => tells(id, { asks: 'know where you are' }))
  site.on('.radio button', (el) => {
    const isOn = browserNow()?.isOf(id).sound === 'on'
    tells(id, { sound: isOn ? 'none' : 'on' })
    el.textContent = isOn ? 'Listen' : 'Stop'
  })
  return site
}
/** What is known of it as it is opened: it is on its way for a moment. */
export function knows(id: string): Partial<Known> {
  setTimeout(() => loads(id))
  return { ...knownOf(id), isKept: kept.has(id) }
}
