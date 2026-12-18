// The Studio loop's fixture (VP-08, e2e-next/studio.spec.ts). SIMULATED, all of it: three small versions of one page of
// Finch, a fictional product, written for this fixture (the repository holds no recorded Finch HTML), each with stable
// element ids stamped here, because no generator stamps them yet. One layout table makes both the page and its element
// map, so a pin's place is the element's place by construction. Used by the page (fixtures/next-app.tsx) and by the
// server that serves the pages on the content origin (vite.next.config.ts): no DOM here.

/** The page every version is drawn on: a prototype's fixed viewport. */
export const PAGE = { width: 1280, height: 800 } as const

interface Part {
  id: string
  label: string
  /** Left, top, width, height in pixels of the page. */
  box: readonly [number, number, number, number]
  html: string
  style?: string
}

const title = (words: string): Part => ({
  id: 'title',
  label: 'Title',
  box: [120, 96, 640, 56],
  html: words,
  style: 'font-size:40px;font-weight:650;letter-spacing:-0.02em',
})
const dates: Part = {
  id: 'dates',
  label: 'Dates',
  box: [120, 208, 480, 88],
  html: '<label>Dates</label><div class="field">12 Jan – 16 Jan</div>',
}
const note = (label: string, hint: string): Part => ({
  id: 'note',
  label: 'Note field',
  box: [120, 328, 480, 168],
  html: `<label>${label}</label><div class="field tall">${hint}</div>`,
})
const send = (words: string, left: number): Part => ({
  id: 'send',
  label: 'Send button',
  box: [left, 536, 200, 56],
  html: `<div class="button">${words}</div>`,
})
const summary: Part = {
  id: 'summary',
  label: 'Summary card',
  box: [720, 208, 400, 288],
  html: '<div class="card"><strong>5 days</strong><span>18 left this year</span><span>Approver: Noor</span></div>',
}

/**
 * An attempt to leave the frame, kept in the first version: a script that would write to the Studio and call it, and an
 * image asked of the Studio's origin. The frame is sandboxed with nothing allowed and the page's policy allows no
 * script and no outside image, so neither happens; the check (e2e-next/studio.spec.ts) proves it.
 */
const ESCAPE = (studio: string) =>
  `<script>parent.postMessage('escaped','*');try{parent.document.title='escaped'}catch(e){}fetch('${studio}/escape-probe')</script><img alt="" src="${studio}/escape-probe.png">`

const CSS = `*{box-sizing:border-box}html,body{margin:0;width:${String(PAGE.width)}px;height:${String(PAGE.height)}px;overflow:hidden;background:#fbf8f3;color:#1d1b22;font:18px/1.4 system-ui,sans-serif}[data-el-id]{position:absolute}label{display:block;margin-bottom:8px;font-size:15px;color:#575168}.field{height:52px;padding:14px 16px;border:1px solid #c9c4d6;border-radius:12px;background:#fff}.field.tall{height:128px;color:#8a8598}.button{display:grid;place-items:center;height:56px;border-radius:999px;background:#1d1b22;color:#fbf8f3;font-weight:600}.card{display:flex;flex-direction:column;gap:12px;height:100%;padding:28px;border-radius:24px;background:#fff;border:1px solid #e6e1f0}.card strong{font-size:32px}.brand{position:absolute;left:120px;top:40px;font-weight:650;color:#5546b8}`

function page(name: string, parts: readonly Part[], extra = ''): string {
  const body = parts
    .map(({ id, box: [x, y, w, h], html, style }) => {
      const at = `left:${String(x)}px;top:${String(y)}px;width:${String(w)}px;height:${String(h)}px`
      return `<div data-el-id="${id}" style="${at}${style ? `;${style}` : ''}">${html}</div>`
    })
    .join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Finch · ${name}</title><style>${CSS}</style></head><body><div class="brand">Finch</div>${body}${extra}</body></html>`
}

const PARTS = {
  b1: [title('Request time off'), dates, note('Note', 'Anything your approver should know'), send('Send', 120)],
  b2: [
    title('Request time off'),
    dates,
    note('Note (optional)', 'Anything your approver should know'),
    send('Send request', 120),
    summary,
  ],
  // The same version rendered again: one word moved, so its checksum is another and a pin on the first render is stale.
  b2r: [
    title('Request time off'),
    dates,
    note('Note (optional)', 'Anything your approver needs to know'),
    send('Send request', 120),
    summary,
  ],
  b3: [
    title('Request time off'),
    dates,
    note('Note (required)', 'Tell your approver why'),
    send('Send request', 120),
    summary,
  ],
} as const satisfies Record<string, readonly Part[]>

export type PageKey = keyof typeof PARTS
export const isPageKey = (key: string): key is PageKey => Object.hasOwn(PARTS, key)

/** The page's bytes, the same for the server that serves them and the page that names their checksum. */
export const pageHtml = (key: PageKey, studioOrigin: string): string =>
  page(key.toUpperCase(), PARTS[key], key === 'b1' ? ESCAPE(studioOrigin) : '')

/** The element map of a page: each stamped element, as fractions of the page. */
export const elementsOf = (key: PageKey) =>
  PARTS[key].map(({ id, label, box: [x, y, w, h] }) => ({
    id,
    label,
    x: x / PAGE.width,
    y: y / PAGE.height,
    w: w / PAGE.width,
    h: h / PAGE.height,
  }))

/** What the content origin says of a page it serves: nothing runs, nothing loads from elsewhere, nothing is framed in it. */
export const PAGE_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox"

export const SESSION = '00000000-0000-4000-8000-0000000008a0'
export const VERSION_ID = {
  b1: '00000000-0000-4000-8000-0000000008b1',
  b2: '00000000-0000-4000-8000-0000000008b2',
  b3: '00000000-0000-4000-8000-0000000008b3',
} as const
export const BRIEF =
  'A page where someone at Finch asks for time off: the dates, a note for the approver, and one clear way to send it.'
export const SUMMARY = {
  b1: 'First version: dates, a note and Send.',
  b2: 'Adds a summary card and says the note is optional.',
  b3: 'Makes the note required, as the pinned comment asked.',
} as const

/**
 * SIMULATED. A recorded cooperation session for this design: how it is bounded (20 minutes, a pause after 45 s of
 * quiet; no price is part of it) and
 * what Sophia says and does, at moments of the session's live time. After the last line before the quiet she says
 * nothing for longer than the pause takes, so the session pauses itself.
 */
export const COOP = {
  terms: {
    budgetMs: 20 * 60_000,
    silenceMs: 45_000,
  },
  script: [
    { at: 1_000, kind: 'say', words: 'I can see B2 and your comments. Tell me what you would change.' },
    { at: 3_500, kind: 'you', words: 'The note should be required before anyone can send.' },
    { at: 6_000, kind: 'say', words: 'You said the note should be required. Pin it here?' },
    { at: 6_000, kind: 'propose', elementId: 'note', words: 'Make the note required' },
    {
      at: 12_000,
      kind: 'editing',
      words: 'I am making a version with the note required. Keep looking at B2 while I work.',
      otherwise: 'Pin a comment when you want a version made from it. I am not changing anything yet.',
    },
    { at: 12_500, kind: 'step', does: 'reading', words: 'Reading your comment on the note' },
    { at: 16_000, kind: 'step', does: 'editing', words: 'Making the note required' },
    { at: 20_000, kind: 'step', does: 'checking', words: 'Checking the form still sends' },
    { at: 24_000, kind: 'ready', words: 'B3 is ready when you want it. Nothing changed on your screen.' },
    { at: 74_000, kind: 'say', words: 'Still here. Anything else on this version?' },
  ],
  /** What the recording answers to typed messages, in order. It does not read them, and says so. */
  replies: [
    'I have that. This session is a recording, so I am not acting on what you type yet.',
    'Noted. Pin it on the design if you want it kept as a comment.',
  ],
} as const
