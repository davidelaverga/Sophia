import { createSpecStreamCompiler } from '@json-render/core'
import { encode } from 'gpt-tokenizer/encoding/o200k_base'
import { validateSpec } from '../surface/validate.ts'
import { BLOCKS, ROOT, assemble } from './data.ts'
const ids=['sentence','scope','stages','changes','pin','tileVersion','tileReport','pillOpen','pillJoin']
const full=assemble(ids); console.log('full valid',validateSpec(full))
const strip=(e:any)=>{const {children,...r}=e;return r}
const slotOf=(i:string)=>BLOCKS[i].slot
// 1. root with all slots named first, children follow (json-render's usual order)
const A=[{op:'add',path:'/root',value:'root'},{op:'add',path:'/elements/root',value:strip(full.elements.root)},...ids.map(i=>({op:'add',path:'/elements/'+i,value:strip(full.elements[i])}))]
// 2. child first, then linked into its slot; scope first
const ord=['scope',...ids.filter(i=>i!=='scope')]
const B=[{op:'add',path:'/elements/scope',value:strip(full.elements.scope)},{op:'add',path:'/elements/root',value:{...ROOT,slots:{body:['scope'],evidence:[],actions:[]}}},{op:'add',path:'/root',value:'root'},...ord.slice(1).flatMap(i=>[{op:'add',path:'/elements/'+i,value:strip(full.elements[i])},{op:'add',path:`/elements/root/slots/${slotOf(i)}/-`,value:i}])]
for(const[n,ps]of[['root first',A],['child then link',B]] as any){const text=ps.map((p:any)=>JSON.stringify(p)).join('\n')+'\n';const c=createSpecStreamCompiler<any>();let ok=0,firstOk=-1,tok=0;const total=encode(text).length;const codes:any={}
 ps.forEach((p:any,k:number)=>{const l=JSON.stringify(p)+'\n';tok+=encode(l).length;const {result}=c.push(l);const v=validateSpec(structuredClone(result));if(v.ok){ok++;if(firstOk<0)firstOk=tok}else for(const x of new Set(v.problems.map(q=>q.code)))codes[x]=(codes[x]??0)+1})
 console.log(n,{patches:ps.length,tokens:total,validSteps:ok,firstValidAtToken:firstOk,codes})}
const jsx=`<FocusView candidateId="build-stage:finch-b2" title="Where Finch stands" onClose={closeFocus}>
<Sentence icon="build">**Finch B2** is with Build. Two checks remain before it is ready.</Sentence>
<ScopeLine project="Finch" sharedWith={3} tone="wait" state="Building" />
<StageList>
<Stage name="Handed over" state="done" at="14:02" />
<Stage name="Building" state="now" />
<Stage name="Returned" state="next" />
<Stage name="Checked" state="next" />
</StageList>
<ChangeList>
<Group level="component" name="Date picker">
- Shows the days already booked
- Half days can be chosen
</Group>
<Group level="section" name="Summary">
- Remaining days are shown before sending
</Group>
</ChangeList>
<PinNote index={1} author="Marta" version="B2">Can the manager see who else is away?</PinNote>
<Tile kind="version" label="Finch B2" sub="Approved version" onOpen={openRecord} />
<Tile kind="report" label="Build report" sub="Started 14:02" onOpen={openRecord} />
<PillButton primary onPress={openRecord}>Open the report</PillButton>
<PillButton onPress={joinRoom}>Enter the room</PillButton>
</FocusView>`
const refs='<FocusView title="Where Finch stands">\n<Sentence id="finch.now" />\n<ScopeLine id="finch" />\n<StageList id="build.finch-b2" />\n<ChangeList id="b1..b2" />\n<PinNote id="pin.1" />\n<Tile id="b2" />\n<Tile id="report.finch-b2" />\n<PillButton action="openRecord" />\n<PillButton action="joinRoom" />\n</FocusView>'
const md='**Finch B2** is with Build. Two checks remain before it is ready.\n\n- Handed over, done 14:02\n- Building, now\n- Returned, next\n- Checked, next\n\nWhat changed\n- Date picker: shows the days already booked; half days can be chosen\n- Summary: remaining days are shown before sending\n\nOpen comment on B2 from Marta: Can the manager see who else is away?'
console.log('tokens',{jsonWhole:encode(JSON.stringify(full)).length,jsxInline:encode(jsx).length,jsxRefs:encode(refs).length,plainText:encode(md).length})
