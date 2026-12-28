import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { digest, validate, revise } from '../../renderers/web/deck/outline.ts'
import { designer, reviewer, proposal, SlideHost } from '../../renderers/web/deck/host.ts'
import { judged } from '../../renderers/web/deck/continuation.ts'
const facts = {
  source: 'synthetic',
  headers: ['Group', 'Count'],
  rows: [
    { id: 'one', cells: ['A', 1] },
    { id: 'two', cells: ['B', 2] },
  ],
  series: 1,
  maximum: 5,
}
const slides = ['cover', 'figure', 'figure', 'figure', 'data', 'close'].map((kind, i) => ({
  kind,
  id: 'slide-' + i,
  title: 'Sample',
  lead: 'Compare groups',
  notes: 'Check {two:1}',
  ...(kind === 'data' ? {} : { art: [['legend', 'label', 30, 30, 300, 65, 'teal', 'Group', 20]] }),
}))
const snapshot = { slides, facts, offsets: {} }
const grant = () => ({
  scope: 'fixture',
  actor: 'a',
  audience: 'private',
  role: designer,
  attempt: 'unique',
  epoch: 1,
  remaining: 2,
  allowed: true,
})
const job = { operation: 'op', parent: '', input: snapshot }
const dbFile = () => join(mkdtempSync(join(tmpdir(), 'sc1-restart-')), 'trial.sqlite')

test('S05 C05 C10 invalid data, bounds, stale revision, wrong role and partial patch fail closed', () => {
  const before = digest(snapshot)
  const move = { kind: 'move', id: 'slide-1', target: 'legend', dx: 24, dy: 1 }
  const local = revise(snapshot, before, [move])
  const row = { kind: 'row', id: 'two', cells: ['B', 4] }
  const next = revise(local, digest(local), [row])
  assert.equal(next.slides[1].art[0][2], 54)
  assert.throws(() => revise(local, before, [row]))
  assert.throws(() => revise(snapshot, before, [move, { ...row, cells: ['B', 800] }]))
  assert.throws(() => revise(snapshot, before, [{ ...move, dx: 1e6 }]))
  assert.throws(() => validate({ ...snapshot, path: '/tmp' }))
  assert.throws(() => proposal({ ...grant(), role: reviewer }, {}, facts))
  assert.throws(() =>
    proposal(
      grant(),
      {
        attemptId: 'unique',
        nativeSessionId: 'sophia-unique',
        callId: 'x',
        expectedEntries: 0,
        entries: [{ kind: 'contract', body: 'pptx-native-v1\n["bad file"]' }],
      },
      facts,
    ),
  )
  assert.equal(digest(snapshot), before)
})
test('S04 S06 C11 durable saved and dispatched intent, duplicate, scope, hold, uncertain outcome and stop', () => {
  const file = dbFile(),
    g = grant()
  const killAt = (step) => {
    const code = `import {SlideHost} from './renderers/web/deck/host.ts';const host=new SlideHost(${JSON.stringify(file)},()=>${'(' + JSON.stringify(g) + ')'});host.${step}(${JSON.stringify(job)});process.kill(process.pid,'SIGKILL')`
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', code])
    assert.equal(child.signal, 'SIGKILL', String(child.stderr))
  }
  killAt('save')
  let h = new SlideHost(file, () => g)
  assert.deepEqual(JSON.parse(h.status('op').intent), snapshot)
  assert.equal(h.status('op').wake, 'dispatch')
  assert.throws(() => h.save(job))
  h.control('op', 'hold')
  assert.throws(() => h.dispatch(job))
  assert.equal(h.status('op').wake, 'resume')
  h.control('op', 'resume')
  h.close()
  killAt('dispatch')
  h = new SlideHost(file, () => g)
  assert.equal(h.status('op').wake, 'reconcile')
  assert.throws(() => h.dispatch(job))
  assert.throws(() => h.save({ ...job, operation: 'duplicate' }))
  g.scope = 'other'
  assert.throws(() => h.status('op'))
  g.scope = 'fixture'
  h.control('op', 'stop')
  h.close()
  h = new SlideHost(file, () => g)
  assert.throws(() => h.save({ ...job, operation: 'retry' }), /stopped/)
  g.epoch++
  g.remaining = 0
  assert.throws(() => h.save(job), /no grant/)
  g.remaining = 1
  g.allowed = false
  assert.throws(() => h.save(job), /no grant/)
  h.close()
})
test('C18 stale version, withdrawal, unresolved findings, missing readback and praise do not close', () => {
  const candidate = 'f'.repeat(40),
    files = ['a'.repeat(64), 'b'.repeat(64)]
  const panels = files.map((sha) => ({ sha, reviewer: 'separate', checked: true, objections: 0, withdrawn: false }))
  const d = { actor: 'Davide', action: 'accept-design', current: true, packet: digest({ candidate, files, panels }) }
  assert(judged(candidate, files, panels, d))
  assert(!judged(candidate, files, panels, { ...d, action: 'great' }))
  assert(!judged(candidate, files, panels, { ...d, current: false }))
  assert(!judged(candidate, [...files].reverse(), panels, d))
  for (const change of [{ withdrawn: true }, { objections: 1 }, { checked: false }]) {
    const revised = [{ ...panels[0], ...change }, panels[1]]
    assert(!judged(candidate, files, revised, { ...d, packet: digest({ candidate, files, panels: revised }) }))
  }
})
test(
  'C11 C13 late renderer cannot replace a retained file',
  { skip: !process.env.SC1_NATIVE_REQUIRED && 'needs external PptxGenJS 4.0.1' },
  async () => {
    const g = grant(),
      h = new SlideHost(':memory:', () => g)
    h.save(job)
    const receipt = await h.produce(job)
    assert.equal(digest(h.read('op', receipt.sha)), receipt.sha)
    const input = revise(snapshot, receipt.revision, [{ kind: 'text', id: 'slide-2', field: 'lead', value: 'Revised' }])
    const second = { operation: 'two', input, parent: receipt.revision }
    h.save(second)
    const late = h.produce(second)
    h.control('two', 'stop')
    await assert.rejects(late, /stopped/)
    assert.equal(h.status('two').sha, null)
    assert.equal(digest(h.read('op', receipt.sha)), receipt.sha)
    g.role = reviewer
    g.candidate = 'bad'
    assert.throws(() => h.read('op', receipt.sha))
    g.candidate = receipt.sha
    assert.equal(digest(h.read('op', receipt.sha)), receipt.sha)
    assert.throws(() => h.save(second))
    h.close()
  },
)
test('a budget survives restart and repeated no-progress repairs park the scope', () => {
  const g = grant(),
    file = dbFile()
  for (let n = 0; n < 3; n++) {
    const h = new SlideHost(file, () => g)
    const op = 'repair-' + n,
      attempt = { ...job, operation: op }
    if (n < 2) {
      h.save(attempt)
      h.dispatch(attempt)
      assert.equal(h.status(op).wake, 'reconcile')
      h.control(op, 'abandon')
    } else assert.throws(() => h.save(attempt), /attempt limit/)
    h.close()
  }
})

test(
  'C07 the writer declares only masters present in its archive',
  { skip: !process.env.SC1_NATIVE_REQUIRED && 'requires pinned operator renderer' },
  async () => {
    const h = new SlideHost(':memory:', grant)
    h.save(job)
    const { sha } = await h.produce(job)
    const { createRequire } = await import('node:module')
    const zip = await createRequire(import.meta.url)('jszip').loadAsync(h.read(job.operation, sha))
    const xml = await zip.file('[Content_Types].xml').async('string')
    const masters = [...xml.matchAll(/PartName="\/(ppt\/slideMasters\/[^"]+)"/g)].map((m) => m[1])
    assert.deepEqual(masters, ['ppt/slideMasters/slideMaster1.xml'])
    for (const part of masters) assert(zip.file(part))
    h.close()
  },
)

test(
  'full canvas retains native objects and requires separate proof of repaired pixels',
  { skip: process.env.SC1_NATIVE_REQUIRED !== '1' },
  async () => {
    const { inspected, reviewedRevision } = await import('../../renderers/web/deck/inspection.ts')
    const { inspect } = await import('../support/slide-observer.mjs')
    const next = structuredClone(snapshot)
    for (const p of next.slides) {
      p.layout = {
        background: 'white',
        font: 'Georgia',
        title: [450, 20, 800, 80, 40, 'navy', 'right'],
        lead: [60, 640, 1100, 60, 18, 'teal', 'center'],
      }
      if (p.kind === 'data')
        Object.assign(p.layout, { table: [650, 180, 560, 300], chart: [30, 120, 560, 400], accent: 'cobalt' })
      else p.art[0][3] = 490
    }
    next.slides[0].title = 'First\nSecond'
    next.slides[0].art[0][7] = 'Group\nA'
    validate(next)
    for (const change of [
      (p) => (p[0].title = 'A\rB'),
      (p) => (p[0].lead = 'A\n\nB'),
      (p) => (p[0].notes = 'A\nB'),
      (p) => (p[0].art[0][7] = 'A\nB\nC\nD\nE'),
      (p) => (p[0].layout.title[0] = 1100),
      (p) => (p[0].layout.title[5] = 'invalid'),
      (p) => (p[0].layout.font = 'remote'),
      (p) => (p[4].layout.table[0] = 400),
      (p) => (p[0].art[0][3] = 710),
    ]) {
      const invalid = structuredClone(next)
      change(invalid.slides)
      assert.throws(() => validate(invalid))
    }
    const h = new SlideHost(':memory:', grant)
    const refs = ['a', 'b', 'c'].map(digest)
    async function version(op, parent, input) {
      const j = { operation: op, parent, input }
      h.save(j)
      const receipt = await h.produce(j)
      const file = h.read(op, receipt.sha)
      const observed = inspect(file)
      assert.equal(observed.workbook[2][1], 2)
      assert.equal(observed.pages[0].title, input.slides[0].title)
      const panels = [1, 2, 3].map((n) => digest([op, n]))
      const capture = { ...receipt, pages: input.slides.map(digest), panels }
      const exposure = {
        latest: receipt.sha,
        inputImages: [...panels, ...refs],
        request: digest([op, 'in']),
        response: digest([op, 'out']),
      }
      assert.throws(() => inspected(h, capture, { ...exposure, inputImages: panels }, refs))
      assert.throws(() => inspected(h, { ...capture, revision: 'old' }, exposure, refs))
      assert.throws(() => inspected(h, capture, { ...exposure, latest: digest('stale') }, refs))
      return inspected(h, capture, exposure, refs)
    }
    const a = await version('first', '', next)
    const fix = revise(next, a.revision, [{ kind: 'move', id: 'slide-0', target: 'legend', dx: 20, dy: 5 }])
    const b = await version('second', a.revision, fix)
    assert.throws(() => reviewedRevision(h, 'second', a, a, []))
    assert.throws(() => reviewedRevision(h, 'second', a, b, ['overlap']))
    assert.equal(reviewedRevision(h, 'second', a, b, []).accepted, false)
    h.close()
  },
)

test('independent typography, custom inks and split native exhibits survive readback',
 {skip: process.env.SC1_NATIVE_REQUIRED !== '1'},async()=>{
 const {render}=await import('../../renderers/web/deck/native.ts')
 const {checkFile}=await import('../../renderers/web/deck/research.ts')
 const {inspect}=await import('../support/slide-observer.mjs')
 const next=structuredClone(snapshot)
 const page=next.slides
 for (const p of page) {
   p.lead=''
   p.layout={font:'Didot',titleStyle:'italic',bodyFont:'Gill Sans',background:'#130c2D',title:[50,36,1180,200,101,'#FAF4EB','center']}
 }
 page[0].art=[]
 page[1].art=[['caption','label',70,380,940,120,'#BcDAff','Note',40,['Menlo','regular','right']],['block','roundRect',70,510,200,56,'#F45863']]
 page[2].kind='data'
 Object.assign(page[2].layout,{chart:[100,240,980,410],accent:'#ab1234',chartType:'bar',surface:'#FFFFEE',foreground:'#191915'})
 Object.assign(page[4].layout,{table:[120,260,910,352],header:'#BDEE20',headerText:'#150040',surface:'#FFFFFF',foreground:'#191915'})
 for (const change of [
  p=>p[0].layout.background='#123',
  p=>p[1].art[0][9][0]='../font.ttf',
  p=>p[1].art[0][9][1]='ultra',
  p=>p[1].art[0][9][2]='bottom',
  p=>p[1].layout.bodyFont='file://invalid',
  p=>p[2].layout.chartType='pie',
  p=>p[2].layout.foreground='#1234567',
  p=>p[3].layout.table=[10,20,500,310],
  p=>p[3].kind='data',
  p=>p[3].lead='missing rectangle',
  p=>delete p[4].layout.table,
  p=>{p[3].kind='data';p[3].layout.table=[10,20,500,310]}
 ]){
   const bad=structuredClone(next)
   change(bad.slides)
   assert.throws(()=>validate(bad))
 }
 for(const type of ['bar','column','line']){
   page[2].layout.chartType=type
   const bytes=await render(next)
   const seen=inspect(bytes)
   assert.equal(seen.chartPage,3)
   assert.equal(seen.dataPage,5)
   checkFile(next,digest(bytes),seen)
   assert.throws(()=>checkFile(next,digest(bytes),{...seen,chartPage:4}))
   const xml=spawnSync(process.env.SC1_PYTHON||'python3',['-I','-c',`import io, sys, zipfile
z = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))
for k in ('ppt/slides/slide2.xml','ppt/slides/slide5.xml',next(k for k in z.namelist() if k.startswith('ppt/charts/chart') and k.endswith('.xml'))):
    print(z.read(k).decode())`],{input:bytes,encoding:'utf8'})
   assert.equal(xml.status,0,xml.stderr)
   for(const attr of ['Didot','Menlo','Gill Sans','130C2D','BCDAFF','AB1234','BDEE20','i="1"','algn="ctr"','algn="r"','roundRect'])assert(xml.stdout.includes(attr),attr)
   assert(xml.stdout.includes(type==='line'?'<c:lineChart>':'<c:barDir val="'+(type==='bar'?'bar':'col')+'"'))
 }
})

test('private directions require varied studies and an inspected choice before comparison',
 {skip:process.env.SC1_NATIVE_REQUIRED!=='1'},async()=>{
 const {studyProposal}=await import('../../renderers/web/deck/host.ts')
 const {render,renderStudies}=await import('../../renderers/web/deck/native.ts')
 const {directions,selectDirection,continuity}=await import('../../renderers/web/deck/directions.ts')
 const pages=Array.from({length:6},(_,i)=>{
 const j=Math.floor(i/2)
 return {...structuredClone(slides[0]),id:'study-'+i,kind:i%2?'figure':'cover',layout:{background:'white',font:['Arial','Georgia','Menlo'][j],title:[60,140,1100,110,40,'navy',['left','center','right'][j]],lead:[60,350,930,100,20,'teal','center']}}
 })
 const record={attemptId:'unique',nativeSessionId:'sophia-unique',callId:'study',expectedEntries:0,entries:[{kind:'contract',body:'pptx-native-v1\n'+JSON.stringify(pages)}]}
 const input=studyProposal(grant(),record,facts)
 assert.throws(()=>studyProposal({...grant(),role:reviewer},record,facts))
 assert.throws(()=>studyProposal({...grant(),allowed:false},record,facts))
 assert.throws(()=>proposal(grant(),record,facts))
 await assert.rejects(render(input))
 await assert.rejects(renderStudies(snapshot))
 assert((await renderStudies(input)).length>1000)
 const same=structuredClone(input)
 same.slides[2].layout.title=same.slides[0].layout.title
 same.slides[2].layout.background='coral'
 assert.throws(()=>directions(same),/arrangements/)
 const panels=['a','b','c'].map(digest)
 const proof={study:digest(input),panels,inputImages:panels,request:digest('q'),response:digest('r')}
 const report='CHOOSE C\n'+ 'Offline selection check only. '.repeat(5)
 for(const change of [{study:digest('stale')},{inputImages:panels.slice(1)},{panels:[...panels.slice(1),panels[2]]},{inputImages:[...panels,digest('extra')]}])assert.throws(()=>selectDirection(input,report,{...proof,...change}))
 assert.throws(()=>selectDirection(input,'No choice',proof))
 const choice=selectDirection(input,report,proof)
 assert.equal(choice.chosen.id,'C')
 assert.equal(choice.accepted,false)
 const deck=structuredClone(snapshot)
 deck.slides[0]=pages[4]
 assert.equal(continuity(input,choice,deck).layout,true)
 deck.slides[0]=pages[0]
 assert.equal(continuity(input,choice,deck).typography,false)
 assert.throws(()=>continuity(input,{...choice,chosen:{...choice.chosen,id:'B'}},deck))
})
