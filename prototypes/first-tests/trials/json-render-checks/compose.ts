import { experimental_composeSpec } from '@json-render/core'
import { catalog } from '../surface/catalog.ts'
import { validateSpec } from '../surface/validate.ts'
import { BLOCKS, ROOT, assemble } from './data.ts'
let seed=7; const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32}
const cands=[{id:'root',description:'The answer view',root:true,element:ROOT},...Object.entries(BLOCKS).map(([id,b])=>({id,description:b.description,element:b.element,root:false}))] as any
const N=1000
async function trial(evaluate:any){ let calls=0,last:any=null,err:any=null,stop:any=null,first:any=null
 try{for await(const e of experimental_composeSpec({catalog:catalog as any,candidates:cands,prompt:'Where is Finch and what changed?',evaluate:async(r:any)=>{calls++;return evaluate(r)}})){ if(e.type==='step'&&!first)first=structuredClone(e.spec); if(e.spec)last=e.spec; if(e.type==='complete')stop=e.stopReason}}catch(x:any){err=String(x.message).slice(0,90)}
 return {calls,last,err,stop,first}}
// look at one request
let shown=false
const random=async(r:any)=>{ if(!shown){shown=true;console.log('FIRST REQUEST questions:',Object.keys(r.questions).length,'chars:',JSON.stringify(r).length);console.log(JSON.stringify(r.questions,null,0).slice(0,900))}
 return {answers:Object.fromEntries(Object.entries(r.questions).map(([k,q]:any)=>{const c=Object.keys(q.criteria);return[k,{choice:c[Math.floor(rnd()*c.length)],confidence:.5}]}))}}
const tally:any={ok:0,threw:0,refused:0,none:0},codes:any={},stops:any={},callsN:any={},errs:any={}
for(let i=0;i<N;i++){const t=await trial(random);callsN[t.calls]=(callsN[t.calls]??0)+1;stops[t.stop]=(stops[t.stop]??0)+1
 if(t.err){tally.threw++;errs[t.err]=(errs[t.err]??0)+1;continue} if(!t.last){tally.none++;continue}
 const v=validateSpec(t.last); if(v.ok)tally.ok++; else{tally.refused++;for(const c of new Set(v.problems.map(p=>p.code)))codes[c]=(codes[c]??0)+1}}
console.log('json-render composer, random answers',{tally,codes,stops,callsN,errs})
// B: decide-port style: yes/no per optional block + order score; code owns scope, limits, assembly
let ok=0;const seen=new Set<string>()
for(let i=0;i<N;i++){const ids=Object.keys(BLOCKS).filter(k=>k!=='scope');const p=Object.fromEntries(ids.map(k=>[k,rnd()]))
 const want=ids.filter(k=>p[k]>=.5).sort((a,b)=>p[b]-p[a]);const lim:any={body:5,evidence:2,actions:2},n:any={body:0,evidence:0,actions:0}
 const pick=want.filter(k=>n[BLOCKS[k].slot]++<lim[BLOCKS[k].slot]);const s=assemble(['scope',...pick]);seen.add(['scope',...pick].join());if(validateSpec(s).ok)ok++}
console.log('code-assembled, random answers: ok',ok,'of',N,'distinct views',seen.size)
