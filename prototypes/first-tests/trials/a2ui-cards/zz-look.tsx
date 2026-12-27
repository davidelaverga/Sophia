import '@fontsource-variable/geist/wght.css'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../src/app/theme.css'
import { bootTheme } from '../src/app/theme.ts'
import { SurfaceHost } from '../src/next/surface/SurfaceHost.tsx'
import { validateSpec } from '../src/next/surface/validate.ts'
import '../src/next/theme/violet.css'
import '../src/next/surface/surface.css'
import { Card } from '../src/next/surface/components/Card.tsx'
import { Sentence } from '../src/next/surface/components/Sentence.tsx'
import { ScopeLine } from '../src/next/surface/components/ScopeLine.tsx'
import { Tile } from '../src/next/surface/components/Tile.tsx'
import { Aside } from '../src/next/surface/components/Aside.tsx'
import { PillButton } from '../src/next/surface/components/PillButton.tsx'
import { RuntimeContext } from '../src/next/surface/runtime-context.ts'
import { MessageProcessor } from '@a2ui/web_core'
import { basicCatalog, injectBasicCatalogStyles, setMarkdownRenderer, Catalog, markChildRef } from '@a2ui/web_core/v1_0'
import { A2uiSurface, createComponentImplementation } from '@a2ui/react'
import { renderMarkdown } from '/tmp/a2r/node_modules/@a2ui/markdown-it/src/markdown.js'
import { z } from '/tmp/a2r/node_modules/zod/v3/index.js'
import { TITLE, SETS } from './zz-specs.ts'
bootTheme('light')
injectBasicCatalogStyles()
;(setMarkdownRenderer as any)(renderMarkdown)
const q = new URLSearchParams(location.search).get('v') ?? 'look'
const any = (x: any) => x
// ---- the same card as A2UI messages over A2UI's own basic catalog
const basic = [
  { id: 'root', component: 'Card', child: 'col' },
  { id: 'col', component: 'Column', children: ['h', 'who', 'state', 'aside', 'tiles', 'act'] },
  { id: 'h', component: 'Text', text: `### ${TITLE.lead}${TITLE.strong}` },
  { id: 'who', component: 'Text', text: 'Finch · 3 people', variant: 'caption' },
  { id: 'state', component: 'Text', text: 'Expires in 20 min', variant: 'caption' },
  { id: 'aside', component: 'Text', text: `*Only you see this:* ${TITLE.aside}` },
  { id: 'tiles', component: 'Row', children: ['t1', 't2'], justify: 'spaceBetween' },
  { id: 't1', component: 'Column', children: ['t1a', 't1b'] }, { id: 't1a', component: 'Text', text: '**20 min**' }, { id: 't1b', component: 'Text', text: 'left to decide', variant: 'caption' },
  { id: 't2', component: 'Column', children: ['t2a', 't2b'] }, { id: 't2a', component: 'Text', text: '**1 h ago**' }, { id: 't2b', component: 'Text', text: 'asked', variant: 'caption' },
  { id: 'act', component: 'Button', child: 'actt', variant: 'primary', action: { event: { name: 'openApproval' } } },
  { id: 'actt', component: 'Text', text: 'Decide' },
]
// ---- Sophia's own components registered as an A2UI catalog
const kidsOf = () => (markChildRef as any)(z.array(z.string()), 'child-list')
const kids = (p: any, b: any) => p?.map((r: any) => (typeof r === 'string' ? b(r) : b(r.id, r.basePath)))
const reg = (name: string, schema: any, draw: any) => any(createComponentImplementation)({ name, schema: z.object(schema) }, draw)
const mine = [
  reg('Card', { weight: z.string(), lead: z.boolean(), body: kidsOf(), evidence: kidsOf(), actions: kidsOf() }, ({ props, buildChild }: any) => (<Card candidateId="decision:d1" weight={props.weight} lead={props.lead} body={kids(props.body, buildChild)} evidence={kids(props.evidence, buildChild)} actions={kids(props.actions, buildChild)} onOpen={() => undefined} />)),
  reg('Sentence', { parts: z.any(), icon: z.string() }, ({ props }: any) => <Sentence {...props} />),
  reg('ScopeLine', { scope: z.any(), state: z.any() }, ({ props }: any) => <ScopeLine {...props} due={null} />),
  reg('Aside', { text: z.string() }, ({ props }: any) => <Aside {...props} />),
  reg('Tile', { label: z.string(), sub: z.string(), kind: z.string(), open: z.any() }, ({ props }: any) => <Tile label={props.label} sub={props.sub} kind={props.kind} onOpen={() => void 0} />),
  reg('PillButton', { label: z.string(), primary: z.boolean(), press: z.any() }, ({ props }: any) => <PillButton label={props.label} primary={props.primary} busy={false} onPress={() => void 0} />),
]
const ID = 'https://example.com/catalogs/view.json'
const own = new (any(Catalog))(ID, '1.0', mine)
function flat(spec: any) {
  return Object.entries(spec.elements).map(([id, e]: any) => {
    const on: any = {}
    for (const [k, v] of Object.entries(e.on ?? {}) as any) if (k !== 'open' || e.type === 'Tile') on[k] = { event: { name: v.action } }
    const { candidateId, source, busy, due, ...props } = e.props
    return { id: id === spec.root ? 'root' : id, component: e.type, ...props, ...(e.slots ?? {}), ...on }
  })
}
function A2({ comps, cat, id }: any) {
  const [s] = useState(() => {
    const p: any = new (any(MessageProcessor))([basicCatalog, own])
    p.processMessages([{ version: '1.0', createSurface: { surfaceId: id, catalogId: cat, components: comps } }])
    const sf = p.model.surfacesMap.get(id); sf.onError?.subscribe?.((e: any) => console.log('A2ERR', JSON.stringify(e).slice(0, 380))); return sf
  })
  return <RuntimeContext value={{ state: { phase: 'idle' }, source: 'live', begin: () => undefined, fail: () => undefined, close: () => undefined, origin: null } as any}><A2uiSurface surface={s} /></RuntimeContext>
}
const noop: any = new Proxy({}, { get: () => () => undefined })
const Mine = ({ spec }: any) => {
  const c = spec.elements[spec.root].props.candidateId
  const v: any = validateSpec(structuredClone(spec))
  console.log('VALID', c, v.ok, JSON.stringify(v.problems ?? []))
  return <SurfaceHost specs={[spec]} candidates={[{ id: c, kind: 'decision', sentence: [{ text: 'x' }], scope: { kind: 'private' }, actions: [], evidence: [], state: null, weight: 'action', source: 'live', ref: {} } as any]} handlers={noop} />
}
const Col = ({ n, t, w, children, cls }: any) => (
  <section className={cls} style={{ width: w }}>
    <header><b>{n}</b><span>{t}</span></header>
    <div className="zz-in">{children}</div>
  </section>
)
const css = `body{margin:0}.zz{padding:44px 48px 52px;display:flex;gap:36px;align-items:flex-start;width:max-content;background:radial-gradient(60% 80% at 50% 20%,#d9d1f7,transparent),#f3f0f9;font-family:'Geist Variable',sans-serif;color:#1d1b22;min-height:0!important}
.zz.vn{min-height:0}.zz header{display:flex;flex-direction:column;gap:4px;margin-bottom:18px;min-height:66px}.zz header b{font-size:19px;font-weight:600}.zz header span{font-size:14.5px;line-height:20px;color:#575168}
.zz .vs-cards{max-width:none}.zz .own-look .vs-card{box-shadow:var(--vn-shadow-card-lead)}
[data-next] .vs-actions > [data-a2ui-id]:only-child > .vs-pill{grid-column:2}
.themed{--a2ui-color-primary:#1d1b22;--a2ui-color-on-primary:#fbf8f3;--a2ui-color-surface:#fffffff5;--a2ui-color-on-surface:#1d1b22;--a2ui-color-on-background:#1d1b22;--a2ui-card-background:#fffffff5;--a2ui-card-border:1px solid #ffffffcc;--a2ui-card-border-radius:24px;--a2ui-card-padding:24px;--a2ui-card-box-shadow:0 28px 64px #3c286e26,0 4px 12px #3c286e12;--a2ui-button-border-radius:999px;--a2ui-button-background:#1d1b22;--a2ui-button-padding:10px 32px;--a2ui-font-family-title:'Geist Variable';}`
const S = SETS as any
function App() {
  if (q === 'look')
    return (
      <div data-next className="zz">
        <Col n="A2UI's own components" t="As they ship" w={400}><div className="plain"><A2 id="a" cat={(basicCatalog as any).id} comps={basic} /></div></Col>
        <Col n="The same, with Sophia's colors" t="Only A2UI's style settings changed" w={400} cls="themed"><A2 id="b" cat={(basicCatalog as any).id} comps={basic} /></Col>
        <Col n="Sophia's components, sent through A2UI" t="Same card, different carrier" w={420} cls="own-look"><div className="vs-cards"><A2 id="c" cat={ID} comps={flat(S.full)} /></div></Col>
        <Col n="Sophia's components today" t="Through json-render, as in the pilot" w={420} cls="own-look"><Mine spec={S.full} /></Col>
      </div>
    )
  return (
    <div data-next className="zz">
      {S.four.map((f: any) => <Col key={f.n} n={f.n} t={f.t} w={f.w} cls="own-look"><Mine spec={f.spec} /></Col>)}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<><style>{css}</style><App /></>)
