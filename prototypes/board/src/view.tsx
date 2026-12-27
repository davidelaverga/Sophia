// How a page is drawn: the repo's own building blocks, with a photo slot that asks for a checked photo or a drawn scene.
import { ThemeProvider, library as blocks } from '@openuidev/intelligent-ui-library'
import { Renderer, defineComponent } from '@openuidev/react-lang'
import { domToCanvas } from 'modern-screenshot'
import { createContext, useContext, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { z } from 'zod/v4'
import { actions, runLibraryAction } from '@/lib/actions'
import { radius, radiusSchema } from '@/lib/components/style'
// @ts-expect-error served beside the page
import { ask } from '/ui.js'
import { closure, lineWith } from './tale'

export const post = <T = any,>(what: string, body: unknown): Promise<T> => ask(what, body)
type Picture = { src?: string; made?: boolean; credit?: string; page?: string; none?: boolean; busy?: boolean; ms: number; kept?: boolean; notes?: { what: string; ms?: number }[] }
type Slot = { asked: Promise<Picture>; got?: Picture }
export const slots = new Map<string, Slot>()
/** Which explanation a slot belongs to: several stay on screen. */
export type Place = { question: string; code: string; writing?: boolean }
const Where = createContext<Place>({ question: '', code: '' })
export const about = { note: (_: string) => {} }

/** Asks once for each slot, as soon as its line of the page is complete. */
function slotFor(query: string, at: Place): Slot | null {
  const key = `${at.question}\n${query}`
  const line = lineWith(at.code, query)
  if (!slots.has(key)) {
    // In a list the words come from its data, so no line has them. Once the page is written it is certain that none will come.
    if (!line && at.writing) return null
    const slot: Slot = {
      asked: post<Picture>('photo', { query, line: line || `A list with a picture of “${query}”`, question: at.question }).catch((e) => ({ none: true, ms: 0, notes: [{ what: `${query}: ${e.message}` }] })).then((p) => {
        slot.got = p
        for (const n of p.notes ?? []) about.note(n.what)
        about.note(p.none ? `No fitting picture for “${query}”, its place is left out` : `Picture for “${query}” is ${p.made ? 'drawn' : 'found'}`)
        return p
      }),
    }
    slots.set(key, slot)
  }
  return slots.get(key)!
}

function Photo(props: { query: string; aspectRatio?: number; radius?: unknown; fit?: string }) {
  const [, again] = useState(0)
  const slot = slotFor(props.query, useContext(Where))
  const got = slot?.got
  useEffect(() => {
    if (got) return
    let on = true
    const more = () => on && again((n) => n + 1)
    if (slot) slot.asked.then(more)
    else { const t = setTimeout(more, 300); return () => { on = false; clearTimeout(t) } }
    return () => { on = false }
  })
  if (got?.none) return null
  const ratio = props.aspectRatio && props.aspectRatio > 0.2 && props.aspectRatio < 5 ? props.aspectRatio : 1.5
  return (
    <figure className="slot openui-intelligent-photo" data-looking={got ? undefined : ''}>
      <div className={`iui-image${got ? ' is-loaded' : ''}${props.fit === 'contain' ? ' is-contain' : ''}`} style={{ aspectRatio: ratio, borderRadius: radius(props.radius ?? 'lg') }}>
        {got?.src ? <img src={got.src} alt={props.query} /> : <span className="soon">Looking for a picture</span>}
      </div>
      {got?.src && <figcaption>{got.made ? 'Drawn by Sophia' : <a href={got.page} target="_blank" rel="noopener noreferrer">{got.credit || 'Wikimedia Commons'}</a>}</figcaption>}
    </figure>
  )
}
const SearchImage = defineComponent({
  name: 'SearchImage',
  props: z.object({ query: z.string(), aspectRatio: z.number().optional(), radius: radiusSchema.optional(), fit: z.enum(['cover', 'contain']).optional() }),
  description: 'A picture the app finds for query.',
  component: ({ props }) => <Photo {...props} />,
})
export const library = blocks.extend({ components: { add: [SearchImage] }, actions: { add: actions } })

export type State = Record<string, unknown>
export function Page(p: { question: string; code: string; writing: boolean; start?: State; onState?: (s: State) => void; ask?: (text: string) => void }) {
  return (
    <Where.Provider value={{ question: p.question, code: p.code, writing: p.writing }}><ThemeProvider mode="light">
      <Renderer response={p.code} library={library} isStreaming={p.writing} initialState={p.start as Record<string, any>} onStateUpdate={p.onState}
        onAction={(e) => { if (!runLibraryAction(e) && e.humanFriendlyMessage) p.ask?.(e.humanFriendlyMessage) }} />
    </ThemeProvider></Where.Provider>
  )
}

const soon = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const shot = (el: HTMLElement, scale = 1) => domToCanvas(el, { scale, backgroundColor: '#ffffff' })

/** Draws one part on its own, out of sight, once for every step it goes through, and returns the pictures under each other. */
export async function portrait({ code, question }: Place, part: string, states: State[], width: number): Promise<{ url: string; left: string[] }> {
  const box = document.createElement('div')
  box.className = 'deep aside'
  box.style.width = `${width}px`
  document.body.append(box)
  const roots = states.map((s, i) => {
    const one = document.createElement('div')
    one.className = 'pose'
    box.append(one)
    const root = createRoot(one)
    flushSync(() => root.render(<>{states.length > 1 && <p className="which">Step {i + 1}: {JSON.stringify(s)}</p>}<Page question={question} code={`root = Col([${part}])\n${closure(code, part)}`} writing={false} start={s} /></>))
    return root
  })
  try {
    for (let i = 0; i < 125 && box.querySelector('[data-looking]'); i++) await soon(200)
    await Promise.all([...box.querySelectorAll('img')].map((i) => i.decode().catch(() => {})))
    await soon(450) // charts and transitions come to rest
    const left = [...closure(code, part).matchAll(/SearchImage\("((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string).filter((q) => slots.get(`${question}\n${q}`)?.got?.none)
    return { url: (await shot(box)).toDataURL('image/jpeg', 0.88), left }
  } finally {
    roots.forEach((r) => r.unmount())
    box.remove()
  }
}
