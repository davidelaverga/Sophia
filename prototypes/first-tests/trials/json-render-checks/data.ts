import type { SurfaceSpec } from '../surface/validate.ts'
// "Where is Finch, and what changed?" answered as one FocusView over today's catalog.
const stage=(name:string,state:string,at:string|null)=>({name,state,at})
export const BLOCKS: Record<string,{slot:string,description:string,element:any}> = {
 sentence:{slot:'body',description:'One sentence: B2 was handed to Build and two checks remain',element:{type:'Sentence',props:{parts:[{text:'Finch B2',strong:true},{text:' is with Build. Two checks remain before it is ready.'}],icon:'build'}}},
 scope:{slot:'body',description:'Who can see this',element:{type:'ScopeLine',props:{scope:{kind:'project',title:'Finch',sharedWith:3},state:{tone:'wait',words:'Building'},due:null}}},
 stages:{slot:'body',description:'The four Build stages and which one is running',element:{type:'StageList',props:{stages:[stage('Handed over','done','14:02'),stage('Building','now',null),stage('Returned','next',null),stage('Checked','next',null)]}}},
 changes:{slot:'body',description:'What changed between B1 and B2, by component and section',element:{type:'ChangeList',props:{groups:[{level:'component',name:'Date picker',changes:['Shows the days already booked','Half days can be chosen']},{level:'section',name:'Summary',changes:['Remaining days are shown before sending']}]}}},
 pin:{slot:'body',description:'The open comment on B2',element:{type:'PinNote',props:{index:1,text:'Can the manager see who else is away?',author:'Marta',versionLabel:'B2',resolved:false}}},
 people:{slot:'body',description:'Who is in the Finch room now',element:{type:'People',props:{names:['Marta','Jon'],more:0}}},
 tileVersion:{slot:'evidence',description:'Opens version B2',element:{type:'Tile',props:{label:'Finch B2',sub:'Approved version',kind:'version'},on:{open:{action:'openRecord'}}}},
 tileReport:{slot:'evidence',description:'Opens the Build report',element:{type:'Tile',props:{label:'Build report',sub:'Started 14:02',kind:'report'},on:{open:{action:'openRecord'}}}},
 tileRequest:{slot:'evidence',description:'Opens the original request',element:{type:'Tile',props:{label:'Time-off request form',sub:'Asked by Marta',kind:'request'},on:{open:{action:'openRecord'}}}},
 pillOpen:{slot:'actions',description:'Button that opens the record',element:{type:'PillButton',props:{label:'Open the report',primary:true,busy:false},on:{press:{action:'openRecord'}}}},
 pillJoin:{slot:'actions',description:'Button that opens the room',element:{type:'PillButton',props:{label:'Enter the room',primary:false,busy:false},on:{press:{action:'joinRoom'}}}},
 pillRegen:{slot:'actions',description:'Button that asks for a new version',element:{type:'PillButton',props:{label:'Make a new version',primary:false,busy:false},on:{press:{action:'regenerate'}}}},
}
export const ROOT={type:'FocusView',props:{candidateId:'build-stage:finch-b2',title:'Where Finch stands'},on:{close:{action:'closeFocus'}}}
export function assemble(ids:string[]):SurfaceSpec{
 const slots:Record<string,string[]>={body:[],evidence:[],actions:[]};const elements:any={}
 for(const i of ids){slots[BLOCKS[i].slot].push(i);elements[i]={...BLOCKS[i].element,children:[]}}
 return {root:'root',elements:{root:{...ROOT,children:[],slots},...elements}}
}
