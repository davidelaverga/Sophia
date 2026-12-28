import * as O from '/tmp/fmt/node_modules/@openuidev/lang-core/dist/index.mjs'
import { z } from '/tmp/fmt/node_modules/zod/index.js'
import * as A from '/tmp/fmt/node_modules/@a2ui/agent/src/index.js'
import { writeFileSync } from 'node:fs'
import { encode } from 'gpt-tokenizer/encoding/o200k_base'
import { validateSpec } from '../surface/validate.ts'
const n=(s:string)=>encode(s).length
// ---------- OpenUI Lang: Sophia's components as a library
const act=O.action
const openRecord=O.defineAction({name:'OpenRecord',description:'Open the record',params:z.object({})})
const joinRoom=O.defineAction({name:'JoinRoom',description:'Enter the room',params:z.object({})})
const C=(name:string,props:any,description=name)=>O.defineComponent({name,description,props:z.object(props),component:null as any})
const Sentence=C('Sentence',{parts:z.array(z.object({text:z.string(),strong:z.boolean().optional()})),icon:z.string().optional()})
const ScopeLine=C('ScopeLine',{kind:z.string(),title:z.string(),sharedWith:z.number(),tone:z.string(),words:z.string()})
const StageList=C('StageList',{stages:z.array(z.object({name:z.string(),state:z.string(),at:z.string().optional()}))})
const ChangeList=C('ChangeList',{groups:z.array(z.object({level:z.string(),name:z.string(),changes:z.array(z.string())}))})
const PinNote=C('PinNote',{index:z.number(),text:z.string(),author:z.string(),versionLabel:z.string(),resolved:z.boolean()})
const Tile=C('Tile',{label:z.string(),sub:z.string(),kind:z.string(),open:act()})
const PillButton=C('PillButton',{label:z.string(),primary:z.boolean(),press:act()})
const FocusView=C('FocusView',{candidateId:z.string(),title:z.string(),body:z.array(z.union([Sentence.ref,ScopeLine.ref,StageList.ref,ChangeList.ref,PinNote.ref])),evidence:z.array(Tile.ref),actions:z.array(PillButton.ref)})
const lib=O.createLibrary({root:'FocusView',components:[FocusView,Sentence,ScopeLine,StageList,ChangeList,PinNote,Tile,PillButton],actions:[openRecord,joinRoom]})
const lines=(o:boolean)=>{const a=(x:string)=>o?`@${x}()`:`Event("${x[0].toLowerCase()+x.slice(1)}")`
return {root:'root = FocusView("build-stage:finch-b2", "Where Finch stands", [now, scope, stages, changes, pin], [b2, report], [open, join])',
scope:'scope = ScopeLine("project", "Finch", 3, "wait", "Building")',
now:'now = Sentence([{text: "Finch B2", strong: true}, {text: " is with Build. Two checks remain before it is ready."}], "build")',
stages:'stages = StageList([{name: "Handed over", state: "done", at: "14:02"}, {name: "Building", state: "now"}, {name: "Returned", state: "next"}, {name: "Checked", state: "next"}])',
changes:'changes = ChangeList([{level: "component", name: "Date picker", changes: ["Shows the days already booked", "Half days can be chosen"]}, {level: "section", name: "Summary", changes: ["Remaining days are shown before sending"]}])',
pin:'pin = PinNote(1, "Can the manager see who else is away?", "Marta", "B2", false)',
b2:`b2 = Tile("Finch B2", "Approved version", "version", ${a('OpenRecord')})`,
report:`report = Tile("Build report", "Started 14:02", "report", ${a('OpenRecord')})`,
open:`open = PillButton("Open the report", true, ${a('OpenRecord')})`,
join:`join = PillButton("Enter the room", false, ${a('JoinRoom')})`} as Record<string,string>}
const order=['root','scope','now','stages','changes','pin','b2','report','open','join']
const oui=order.map(k=>lines(true)[k]).join('\n')+'\n'
const NAME:any={OpenRecord:'openRecord',JoinRoom:'joinRoom'}
// turn a parsed tree into Sophia's spec, so the pilot's own validator judges it
const acts=(v:any)=>{const m=JSON.stringify(v??null).match(/OpenRecord|JoinRoom/);return m?{action:NAME[m[0]]}:null}
function toSpec(root:any){if(!root)return null;const el:any={};const slots:any={body:[],evidence:[],actions:[]};let k=0
 for(const s of Object.keys(slots))for(const c of root.props[s]??[]){if(!c?.typeName)continue;const id='e'+k++;const p:any=structuredClone(c.props);const e:any={type:c.typeName,props:p,children:[]}
  if(c.typeName==='ScopeLine')e.props={scope:{kind:p.kind,title:p.title,sharedWith:p.sharedWith},state:{tone:p.tone,words:p.words},due:null}
  if(c.typeName==='StageList')p.stages=(p.stages??[]).map((x:any)=>({name:x.name,state:x.state,at:x.at??null}))
  if(c.typeName==='Tile'){const a=acts(p.open);delete p.open;if(a)e.on={open:a}}
  if(c.typeName==='PillButton'){const a=acts(p.press);delete p.press;p.busy=false;if(a)e.on={press:a}}
  el[id]=e;slots[s].push(id)}
 return {root:'root',elements:{root:{type:'FocusView',props:{candidateId:root.props.candidateId,title:root.props.title},on:{close:{action:'closeFocus'}},children:[],slots},...el}}}
const schema=lib.toJSONSchema()
const whole=O.createParser(schema,'FocusView').parse(oui)
console.log('OpenUI tokens',n(oui),'parser errors',whole.meta?.errors,'pilot validator',JSON.stringify(validateSpec(toSpec(whole.root) as any)).slice(0,300))
{const ids=encode(oui);const p=O.createStreamingParser(schema,'FocusView');const {decode}=await import('gpt-tokenizer/encoding/o200k_base') as any
 let shown=-1,firstValid=-1,valid=0,steps=0;const codes:any={};let hist=''
 for(let i=0;i<ids.length;i++){const r=p.push(decode([ids[i]]),i===ids.length-1);const s=toSpec(r.root);steps++;if(s&&shown<0&&Object.keys(s.elements).length>1)shown=i+1
  let v:any;try{v=s?validateSpec(structuredClone(s) as any):null}catch(e:any){v={ok:false,problems:[{code:'threw'}]}}
  if(v?.ok){valid++;if(firstValid<0)firstValid=i+1}else if(v)for(const c of new Set(v.problems.map((q:any)=>q.code)))codes[c as string]=(codes[c as string]??0)+1
  hist+=v?.ok?'#':s?'-':'.'}
 console.log('OpenUI stream, one token at a time',{steps,firstComponentAt:shown,firstValidAt:firstValid,validSteps:valid,codes});console.log(hist)}
{const p=O.createStreamingParser(schema,'FocusView');const res:any=[];order.forEach((k)=>{const r=p.push(lines(true)[k]+'\n');const v=validateSpec(toSpec(r.root) as any);res.push(k+':'+(v.ok?'valid':v.problems.map((q:any)=>q.code).join(',')))});console.log('OpenUI per finished line',res)}
// guard checks
for(const[l,t]of[['unknown component','root = FocusView("c","t",[x],[],[])\nx = Script("alert(1)")\n'],['unknown action','root = FocusView("c","t",[],[],[x])\nx = PillButton("Delete", true, @DeleteAll())\n']]){const r=O.createParser(schema,'FocusView').parse(t);console.log('OpenUI',l,JSON.stringify(r.meta?.errors??[]).slice(0,260),'| tree',JSON.stringify(r.root?.props).slice(0,160))}
console.log('OpenUI system prompt tokens',n(O.generateSystemPrompt({library:lib.toSpec()} as any)))
// ---------- A2UI: the same components as a v1.0 catalog
const S={type:'string'},B={type:'boolean'},N={type:'number'},obj=(p:any,r:string[])=>({type:'object',properties:p,required:r}),arr=(i:any)=>({type:'array',items:i})
const ct='common_types.json#/$defs/',list={$ref:ct+'ChildList'},action={$ref:ct+'Action'}
const comp=(name:string,p:any,opt:string[]=[])=>[name,{type:'object',description:name,properties:{component:{const:name},...p},required:['component',...Object.keys(p).filter(k=>!opt.includes(k))]}]
const comps=Object.fromEntries([comp('FocusView',{candidateId:S,title:S,body:list,evidence:list,actions:list}),
 comp('Sentence',{parts:arr(obj({text:S,strong:B},['text'])),icon:S},['icon']),comp('ScopeLine',{kind:S,title:S,sharedWith:N,tone:S,words:S}),
 comp('StageList',{stages:arr(obj({name:S,state:S,at:S},['name','state']))}),comp('ChangeList',{groups:arr(obj({level:S,name:S,changes:arr(S)},['level','name','changes']))}),
 comp('PinNote',{index:N,text:S,author:S,versionLabel:S,resolved:B}),comp('Tile',{label:S,sub:S,kind:S,open:action}),comp('PillButton',{label:S,primary:B,press:action})] as any)
const id='https://example.com/catalogs/view.json'
writeFileSync('/tmp/fmt/catalog.json',JSON.stringify({$schema:'https://json-schema.org/draft/2020-12/schema',$id:id,protocolVersion:'1.0',title:'View',catalogId:id,components:comps,functions:{},$defs:{anyComponent:{oneOf:Object.keys(comps).map(k=>({$ref:'#/components/'+k})),discriminator:{propertyName:'component'}},anyFunction:{oneOf:[]}}}))
const cfg=A.CatalogConfig.fromPath('/tmp/fmt/catalog.json');const gen=new A.A2uiGenerator([cfg]);const caps:any={supportedCatalogIds:[id]}
const proc=gen.createProcessor(caps);const exp='<a2ui>\n'+order.map(k=>lines(false)[k]).join('\n')+'\n</a2ui>'
const parts:any=proc.parseResponse(exp);const msgs=parts.flatMap((x:any)=>x.a2ui??[])
console.log('\nA2UI Express tokens',n(exp),'same view as A2UI JSON',n(JSON.stringify(msgs)),'components',msgs[0]?.createSurface?.components?.length,'prompt tokens',n(proc.promptSnippet))
{const {decode}=await import('gpt-tokenizer/encoding/o200k_base') as any;const ids=encode(exp);const st=proc.openStream();let first=-1,rootAt=-1,emits=0,seen=0;const at:any=[]
 for(let i=0;i<ids.length;i++){const out:any=st.feed(decode([ids[i]]));const c=out.flatMap((x:any)=>x.a2ui??[]).flatMap((m:any)=>m.createSurface?.components??m.updateComponents?.components??[]);if(out.some((x:any)=>x.a2ui)){emits++;if(first<0)first=i+1;seen+=c.length;at.push([i+1,c.map((x:any)=>x.id).join('+')])}}
 st.close();console.log('A2UI stream',{tokens:ids.length,emits,firstAt:first,at})}
for(const[l,t]of[['unknown component','root = FocusView("c","t",[x],[],[])\nx = Script("alert(1)")'],['unknown event','root = FocusView("c","t",[],[],[x])\nx = PillButton("Delete", true, Event("deleteAll"))']]){try{console.log('A2UI',l,'ACCEPTED',JSON.stringify(proc.parseResponse(`<a2ui>\n${t}\n</a2ui>`)).slice(0,200))}catch(e:any){console.log('A2UI',l,'REFUSED',String(e.message).slice(0,220))}}
