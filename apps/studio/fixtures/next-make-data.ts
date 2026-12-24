// The page the pilot's room makes with `fx=make` (docs/plans/made-on-the-board.md). SIMULATED, all of it: one layout table makes the page that is
// served on the content origin (vite.next.config.ts), its picture and its parts, so each is where the others say. Every part has a
// second way of being, which is what the fixture answers when a change is asked of it; it doesn't read what was asked. No DOM here.

export const PAGE = { width: 1280, height: 800 } as const

export interface Part {
  id: string
  label: string
  /** Left, top, width, height in pixels of the page. */
  box: readonly [number, number, number, number]
  /** Which line of the brief it answers. */
  line: string | null
}
export const PARTS: readonly Part[] = [
  { id: 'title', label: 'Title', box: [88, 64, 620, 104], line: null },
  { id: 'dates', label: 'Dates', box: [88, 208, 560, 480], line: 'dates' },
  { id: 'note', label: 'Note', box: [704, 208, 488, 236], line: 'note' },
  { id: 'days', label: 'Days left', box: [704, 480, 488, 88], line: null },
  { id: 'send', label: 'Send', box: [704, 604, 488, 84], line: 'send' },
]
export const LINES = [
  { id: 'dates', text: 'Pick the dates' },
  { id: 'note', text: 'A note for whoever approves it' },
  { id: 'send', text: 'One clear way to send it' },
] as const

/** Which of its parts were changed, one digit each, in the order above. */
export type Mask = string
export const NONE: Mask = '00000'
export const isMask = (mask: string): boolean => /^[01]{5}$/u.test(mask)
export const changed = (mask: Mask, id: string): Mask => {
  const at = PARTS.findIndex((p) => p.id === id)
  return `${mask.slice(0, at)}1${mask.slice(at + 1)}`
}
const isOther = (mask: Mask, id: string) => mask[PARTS.findIndex((p) => p.id === id)] === '1'

export const wordsOf = (mask: Mask) => ({
  title: isOther(mask, 'title') ? 'Time off, in one minute' : 'Request time off',
  under: 'Ana answers within a day',
  dates: isOther(mask, 'dates') ? 'January, mornings only' : 'January',
  note: isOther(mask, 'note') ? 'Tell Ana why' : 'Note, if you want',
  hint: isOther(mask, 'note') ? 'She needs this to say yes' : 'Anything Ana should know',
  days: '5 days',
  left: isOther(mask, 'days') ? '18 left, back on Monday 19' : '18 left this year',
  send: isOther(mask, 'send') ? 'Send it to Ana' : 'Send',
})
/** The days of the month, by week, and which of them are picked. */
export const WEEKS = [0, 1, 2, 3, 4].map((w) => [0, 1, 2, 3, 4, 5, 6].map((d) => w * 7 + d - 2))
export const inMonth = (day: number) => day >= 1 && day <= 31
export const isPicked = (day: number) => day >= 12 && day <= 16
export const NAMES = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
export const DAY = { left: 28, top: 118, w: 72, h: 68 }

const COLOURS = {
  ground: '#fbfaf8',
  ink: '#1d1b22',
  soft: '#5f5a69',
  line: '#e4e0ea',
  accent: '#5b46c8',
  pale: '#ebe7fb',
}
export { COLOURS }

const CSS = `*{box-sizing:border-box}html,body{margin:0;width:1280px;height:800px;overflow:hidden;background:${COLOURS.ground};color:${COLOURS.ink};font:20px/1.4 system-ui,sans-serif}.p{position:absolute}h1{margin:0;font-size:46px;line-height:56px;font-weight:650;letter-spacing:-.02em}.under{color:${COLOURS.soft};margin-top:8px}.card{border:1.5px solid ${COLOURS.line};border-radius:22px;background:#fff;padding:24px 28px}.h{font-weight:600}.d{position:absolute;display:grid;place-items:center;width:64px;height:56px;border-radius:16px;font-size:19px;cursor:pointer}.d:hover{background:#f3f0fb}input{position:absolute;opacity:0}input:checked+.d{background:${COLOURS.accent};color:#fff;font-weight:600}.n{position:absolute;width:64px;text-align:center;color:${COLOURS.soft};font-size:15px}textarea{width:100%;height:132px;margin-top:12px;padding:14px 16px;border:1.5px solid ${COLOURS.line};border-radius:14px;resize:none;font:19px/1.4 system-ui,sans-serif;color:inherit;background:${COLOURS.ground}}textarea:focus{outline:2.5px solid ${COLOURS.accent};outline-offset:1px}.row{display:flex;align-items:center;gap:20px;height:88px;padding:0 28px}.big{font-size:27px;font-weight:650}button{width:100%;height:84px;border:0;border-radius:42px;background:${COLOURS.ink};color:#fff;font:600 24px system-ui,sans-serif;cursor:pointer}button:hover{background:${COLOURS.accent}}`

/** The same for a phone: one part after another. */
const NARROW = `@media (max-width:600px){html,body{width:auto;height:auto;overflow:auto;font-size:17px}body{display:grid;gap:14px;padding:24px 16px}.p{position:relative;inset:auto!important;width:auto!important;height:auto!important}.p[data-el-id=dates]{width:560px!important;height:480px!important;zoom:.61}h1{font-size:30px;line-height:36px}textarea{height:92px;font-size:17px}button{height:58px;font-size:18px}.row{height:64px}.big{font-size:21px}}@media (max-width:350px){.p[data-el-id=dates]{zoom:.55}}`

/** The page itself: nothing in it runs, and it is used by what a page does without that. */
export function pageHtml(mask: Mask): string {
  const says = wordsOf(mask)
  const days = WEEKS.flatMap((week, w) =>
    week.flatMap((day, d) => {
      if (!inMonth(day)) return []
      const at = `left:${String(DAY.left + d * DAY.w)}px;top:${String(DAY.top + w * DAY.h)}px`
      return `<input type="checkbox" id="d${String(day)}"${isPicked(day) ? ' checked' : ''}><label class="d" for="d${String(day)}" style="${at}">${String(day)}</label>`
    }),
  ).join('')
  const names = NAMES.map(
    (n, d) => `<span class="n" style="left:${String(DAY.left + d * DAY.w)}px;top:80px">${n}</span>`,
  ).join('')
  const inside: Record<string, string> = {
    title: `<h1>${says.title}</h1><div class="under">${says.under}</div>`,
    dates: `<div class="card" style="height:100%"><div class="h">${says.dates}</div>${names}${days}</div>`,
    note: `<div class="card" style="height:100%"><label class="h" for="n">${says.note}</label><textarea id="n" placeholder="${says.hint}"></textarea></div>`,
    days: `<div class="card row"><span class="big">${says.days}</span><span class="under" style="margin:0">${says.left}</span></div>`,
    send: `<button type="button">${says.send}</button>`,
  }
  const body = PARTS.map(({ id, box: [x, y, w, h] }) => {
    const at = `left:${String(x)}px;top:${String(y)}px;width:${String(w)}px;height:${String(h)}px`
    return `<div class="p" data-el-id="${id}" style="${at}">${inside[id] ?? ''}</div>`
  }).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${says.title}</title><meta name="viewport" content="width=device-width"><style>${CSS}${NARROW}</style></head><body>${body}</body></html>`
}
