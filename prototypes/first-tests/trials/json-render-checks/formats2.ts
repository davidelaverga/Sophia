import { encode } from 'gpt-tokenizer/encoding/o200k_base'
import * as O from '/tmp/fmt/node_modules/@openuidev/lang-core/dist/index.mjs'
import { z } from '/tmp/fmt/node_modules/zod/index.js'
const refs='root = FocusView("Where Finch stands", [Sentence("finch.now"), ScopeLine("finch"), StageList("build.finch-b2"), ChangeList("b1..b2"), PinNote("pin.1")], [Tile("b2"), Tile("report.finch-b2")], [PillButton(@OpenRecord()), PillButton(@JoinRoom())])\n'
console.log('OpenUI by reference tokens',encode(refs).length)
const T=O.defineComponent({name:'Text',description:'t',props:z.object({text:z.string()}),component:null as any})
const Sl=O.defineComponent({name:'Slider',description:'s',props:z.object({value:O.markReactive?z.number():z.number(),min:z.number(),max:z.number()}),component:null as any})
const St=O.defineComponent({name:'Stack',description:'s',props:z.object({children:z.array(z.union([T.ref,Sl.ref]))}),component:null as any})
const lib=O.createLibrary({root:'Stack',components:[St,T,Sl]})
const src='$people = 3\n$days = 5\nroot = Stack([Slider($people, 1, 12), Slider($days, 1, 20), total, note])\ntotal = Text("Person-days: " + $people * $days)\nnote = Text($people * $days > 20 ? "More than one sprint" : "Fits in a sprint")\n'
const r:any=O.createParser(lib.toJSONSchema(),'Stack').parse(src);console.log('errors',r.meta.errors,'state',r.stateDeclarations)
for(const s of [{$people:3,$days:5},{$people:6,$days:5}] as any[]){const ctx:any={getState:(k:string)=>s[k]??s['$'+k],resolveRef:()=>null};const e:any=O.evaluateElementProps(r.root,{ctx,library:lib,store:{get:(k:string)=>s[k],set(){} ,getSnapshot:()=>s,subscribe:()=>()=>{}} } as any);console.log(s,JSON.stringify(e.props.children.map((c:any)=>c.props)))}
