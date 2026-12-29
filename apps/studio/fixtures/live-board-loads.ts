// The board's own program (prototypes/board), as it runs on this computer: its page's parts are taken from there as they are, so that whatever it can
// do is done by it, and is as new as it is. They ask for one another and for its server by addresses of their own; those lead to it from here
// (live/board.mjs). The voice they speak with is the one of this space.
import { Drawing, type Drawn } from './live-drawing.ts'
import type { Board, Kit, Mind, Papers, Pieces, Tells, Ui } from './live-board-types.ts'

const PARTS = ['ui.js', 'pieces.js', 'mind.js', 'tell.js', 'brought.js', 'house.js', 'parts.js', 'paper.js', 'join.js']
const KITS = ['kit.mjs', 'look.mjs']
/** Where its own page has the talk, here the talk of this space is. */
export interface Voice {
  talking: () => boolean
  tell: (content: string, id: string | null, aloud: boolean) => void
  steer: (content: string) => void
}
declare global {
  interface Window {
    sophiaBoardVoice?: Voice
  }
}
const CALL = `const v=()=>window.sophiaBoardVoice
export const talking=()=>v().talking()
export const calling=talking
export const start=async()=>{}
export const end=()=>{}
export const tell=(content,id=null,aloud=false)=>v().tell(content,id,aloud)
export const steer=(content)=>v().steer(content)`

/** What its parts look for on their page, unseen here: what is brought, and the sound of a talk that is not theirs. */
function house(): void {
  const el = document.createElement('div')
  el.hidden = true
  el.innerHTML = '<div id="tray"></div><button id="bring" type="button"></button><input type="file" id="files" />'
  document.body.append(el)
}
function names(): void {
  const all = [...PARTS, ...KITS].map((name) => [`/${name}`, `/board/${name}`] as const)
  const map = document.createElement('script')
  map.type = 'importmap'
  map.textContent = JSON.stringify({
    imports: { ...Object.fromEntries(all), '/call.js': `data:text/javascript,${encodeURIComponent(CALL)}` },
  })
  document.head.append(map)
}
const own = (): typeof fetch => window.sophiaLiveFetch ?? window.fetch
/** What is drawn on the page that is being written; null while none is, or while only something of it is changed. */
let drawing: Drawing | null = null
export const drawnNow = (): Drawn | null => drawing?.drawn ?? null
const isPage = (init: RequestInit | undefined): boolean =>
  typeof init?.body === 'string' && !/"page":"/u.test(init.body)
/** A page comes word by word, a line of its answer for some of them: each goes by the drawing, and what that has the page read goes on. */
function drawsAlong(answer: Response): Response {
  if (!answer.ok || !answer.body) return answer
  const [is, encoder] = [new Drawing(), new TextEncoder()]
  drawing = is
  const line = (says: object) => encoder.encode(`${JSON.stringify(says)}\n`)
  const passes = (one: string): Uint8Array | null => {
    const said: unknown = one === '' ? null : JSON.parse(one)
    if (typeof said !== 'object' || said === null) return null
    if (!('word' in said) || typeof said.word !== 'string') return line(said)
    const word = is.takes(said.word)
    return word === '' ? null : line({ word })
  }
  let left = ''
  const goesBy = new TransformStream<string, Uint8Array>({
    transform(some, on) {
      const lines = `${left}${some}`.split('\n')
      left = lines.pop() ?? ''
      for (const one of lines.map(passes)) if (one) on.enqueue(one)
    },
    flush(on) {
      const last = passes(left)
      if (last) on.enqueue(last)
      const word = is.ends()
      if (word !== '') on.enqueue(line({ word }))
    },
  })
  const { status, headers } = answer
  return new Response(answer.body.pipeThrough(new TextDecoderStream()).pipeThrough(goesBy), { status, headers })
}
/** What they ask for goes to the board; whatever else this page asks for goes on as it did. */
function asks(on: (what: string, run: Promise<Response>) => void): void {
  const [theirs, mine] = [window.fetch.bind(window), own()]
  window.fetch = (what, init) => {
    const path = typeof what === 'string' ? what : ''
    // The photos of an explanation have an address of their own there.
    if (path.startsWith('/board/') || path.startsWith('/pictures/')) return mine(path, init)
    const [, asked] = /^\/api\/([a-z]+)$/u.exec(path) ?? []
    if (asked === undefined && !/^\/(?:icons\.json|kit3d\.js|fonts\/list\.json)$/u.test(path)) return theirs(what, init)
    const came = mine(`/board${path}`, init)
    const run = asked === 'tell' && isPage(init) ? came.then(drawsAlong) : came
    if (asked !== undefined) on(asked, run)
    return run
  }
}
/** Its explanations bring their own look: nothing of it is for this page. */
async function looks(): Promise<void> {
  const css = await own()('/board/tell.css').then((r) => r.text())
  const style = document.createElement('style')
  style.textContent = css.replace(/^:root,/u, '.deep,').replace(/(?<=\})body\{[^}]*\}/u, '')
  document.head.append(style)
}
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a program of its own, that says nowhere what it hands over (live-board-types.ts)
const part = async <Is>(name: string): Promise<Is> => (await import(/* @vite-ignore */ name)) as Is

/** Whether it runs on this computer. */
export const isThere = (): Promise<boolean> =>
  own()('/board/icons.json').then(
    (r) => r.ok,
    () => false,
  )
export async function loads(voice: Voice, on: (what: string, run: Promise<Response>) => void): Promise<Board> {
  window.sophiaBoardVoice = voice
  house()
  names()
  asks(on)
  await looks()
  const [pieces, mind, tells, ui, kit, papers, { LOOK: look }] = await Promise.all([
    part<Pieces>('/pieces.js'),
    part<Mind>('/mind.js'),
    part<Tells>('/tell.js'),
    part<Ui>('/ui.js'),
    part<Kit>('/kit.mjs'),
    part<Papers>('/paper.js'),
    part<{ LOOK: object }>('/house.js'),
  ])
  return { pieces, mind, tells, ui, kit, papers, look }
}
