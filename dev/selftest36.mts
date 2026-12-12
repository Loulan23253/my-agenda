// Registered Month drag/drop and local civil endpoints, real in-memory VaultFileIO/MonthlyNoteStore.
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url), fs=require("node:fs");
const {JSDOM}=require("jsdom"), dom=new JSDOM("<html><body></body></html>",{pretendToBeVisual:true});
const w=dom.window, doc=w.document, noop=()=>{};
Object.assign(globalThis,{window:w,document:doc});
function element(tag:string,o:any={}){ const n=doc.createElement(tag);n.className=o.cls??"";n.textContent=o.text??"";
 for(const k of ["type","value","placeholder"])if(k in o)n[k]=o[k];return n;}
const hp=w.HTMLElement.prototype;
hp.createEl=function(t:string,o:any){const n=element(t,o);this.append(n);return n;};
hp.createDiv=function(o:any){return this.createEl("div",o);};hp.createSpan=function(o:any){return this.createEl("span",o);};
hp.addClass=function(...xs:string[]){this.classList.add(...xs);};hp.toggleClass=function(c:string,b:boolean){this.classList.toggle(c,b);};
hp.setAttr=function(k:string,v:string){this.setAttribute(k,v);};hp.setText=function(s:string){this.textContent=s;};
hp.empty=function(){this.replaceChildren();};hp.setCssProps=function(o:any){for(const [k,v] of Object.entries(o))this.style.setProperty(k,v);};
Object.assign(globalThis,{createDiv:(o:any)=>element("div",o),createSpan:(o:any)=>element("span",o)});
const notices:string[]=[];
let modal:any=null;
let modalOpens=0;
class Modal {
 modalEl=element("div");contentEl=this.modalEl.createDiv();setTitle(_s:string){}
 open(){doc.body.append(this.modalEl);modal=this;modalOpens++;}
 close(){this.modalEl.remove();}
}
const language=process.env.MYAGENDA_MONTH_TEST_LANG==="zh"?"zh":"en";
const stub={...require("./obsidian-cjs-stub.cjs"),Modal,Notice:class{constructor(msg:string){notices.push(msg);}},ItemView:class{contentEl=element("div");async onClose(){}}};
const requireId=(s:string)=>s==="obsidian"?stub:require(s);
const code=process.env.MYAGENDA_TEST_RUNTIME?fs.readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"):
 (await esbuild.build({stdin:{contents:'export {default} from "./src/main";',resolveDir:path.resolve(import.meta.dirname,"..")},bundle:true,
 platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"})).outputFiles[0].text;
const m={exports:{} as any};new Function("module","exports","require",code)(m,m.exports,requireId);
const files = new Map<string,string>(), dirs = new Set<string>();
let writes=0, syncs=0;
const vault={on:noop,getAbstractFileByPath:()=>undefined,createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,s:string)=>{assert.ok(!files.has(k));files.set(k,s);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,
 list:async()=>({files:[...files.keys()]}),process:async(k:string,f:Function)=>{files.set(k,f(files.get(k)!));writes++;}}};
let factory:Function;
const p=new m.exports.default();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},
 loadData:async()=>({lang:language,folder:"Fixture"}),loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,
 registerView:(id:string,f:Function)=>{assert.equal(id,"myagenda-v2-panel");factory=f;},
 addRibbonIcon:noop,addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,
 recordMonthActivity:noop,syncNow:()=>{syncs++;}});
await p.onload();
hp.removeClass=function(...c:string[]){this.classList.remove(...c);};
Object.assign(p,{refreshPanels:noop,refreshTodayInjection:noop});
const tick=()=>new Promise<void>(r=>setImmediate(r));
let checks=0;
const eq=(name:string,actual:unknown,want:unknown)=>{assert.deepEqual(actual,want,name);checks++;};
type E={id:string;title:string;startsAt:string;endsAt?:string;isAllDay:boolean;notes?:string;repeats?:{rule:string};recurrenceId?:string;recurrenceOverrides?:E[]};
type C={name:string;zone:string;ev:E;from:string;to:string;title?:string;expect?:[string,string?];choice?:"series"|"single"|"cancel";silent?:true;legacy?:true};
const make=(startsAt:string,endsAt?:string):E=>({id:"m27",title:"Lab",notes:"Keep notes",startsAt,endsAt,isAllDay:false});
const fixed=make("2027-03-13T02:15:27","2027-03-13T03:00:41");
const series={...fixed,repeats:{rule:"FREQ=WEEKLY;COUNT=4"}};
const saved={...make("2027-03-12T23:45:07","2027-03-13T02:21:17"),title:"Changed lab",recurrenceId:"2027-03-20T02:15:27"};
const modified={...series,recurrenceOverrides:[saved]};
const march={zone:"America/New_York",from:"2027-03-13",to:"2027-03-14",ev:fixed};
const initialTZ=process.env.TZ;
async function run(c:C){
 process.env.TZ=c.zone;files.clear();dirs.clear();p.invalidate();notices.length=0;modalOpens=0;modal=null;
 await p.notes.saveChanges([c.ev],await p.notes.loadAll());
 const original=[...files],counts=[writes,syncs],input=(await p.notes.loadAll()).events;
 const v=factory!({});v.tab="month";v.anchor=new Date(c.from+"T12:00:00");v.ctx.today=()=>new Date(v.anchor);
 doc.body.append(v.contentEl);await v.onOpen();await tick();
 const day=(k:string)=>[...v.contentEl.querySelectorAll(".ag2-monthcell")].find(n=>!n.classList.contains("is-other")&&n.querySelector(".ag2-monthday").textContent===String(Number(k.slice(-2))));
 const visible=(k:string)=>[...day(k).querySelectorAll(".ag2-monthpill")].find(n=>n.title===(c.title??c.ev.title));
 const pill=visible(c.from);assert.ok(pill,c.name+" drag source");
 const data=new Map(),dt={setData:(k:string,v:string)=>data.set(k,v),getData:(k:string)=>data.get(k)||"",get types(){return [...data.keys()];}};
 function fire(el:any,t:string){const e=new w.Event(t,{bubbles:true,cancelable:true});Object.defineProperty(e,"dataTransfer",{value:dt});el.dispatchEvent(e);}
 fire(pill,"dragstart");fire(day(c.to),"dragover");fire(day(c.to),"drop");fire(pill,"dragend");await tick();
 eq(c.name+" actual scope prompt count",modalOpens,c.choice?1:0);
 if(c.choice){if(c.choice==="cancel"){modal.close();modal.onClose?.();}else modal.contentEl.querySelectorAll(".ag2-choice")[c.choice==="single"?1:0].click();await tick();}
 const after=(await p.notes.loadAll()).events;v.rerender();await tick();await tick();
 if(!c.expect){
  eq(c.name+" identical bytes",[...files],original);eq(c.name+" zero writes/sync calls",[writes,syncs],counts);
  eq(c.name+" unchanged cold read",after,input);eq(c.name+" original still visible",!!visible(c.from),true);
  eq(c.name+" notice count",notices.length,c.silent?0:1);
  if(!c.silent){
   const msg=notices[0];eq(c.name+" reason",c.legacy?/split overnight|分段显示的跨日/.test(msg):language==="zh"?/本时区不存在.*日程未改变/.test(msg):/does not exist in your local time zone.*Nothing was changed/i.test(msg),true);
  }
 }else{
  const master=after.find((e:any)=>e.id===c.ev.id);
  const item=c.choice==="single"?after.find((e:any)=>e.id!==c.ev.id):c.title?master.recurrenceOverrides.find((e:any)=>e.title===c.title):master;
  eq(c.name+" exact persisted endpoints",[item?.startsAt,item?.endsAt],[c.expect[0],c.expect[1]]);
  eq(c.name+" preserve user fields",[item.title,item.notes],[c.title??c.ev.title,"Keep notes"]);
  eq(c.name+" written once/no refusal",[writes>counts[0],syncs-counts[1],notices],[true,1,[]]);
  eq(c.name+" moved pill visible",!!visible(c.to),true);
  if(c.choice==="single")eq(c.name+" only selected instance changed",[master.startsAt,master.endsAt,master.skippedDates],[c.ev.startsAt,c.ev.endsAt,[c.from]]);
  if(c.title)eq(c.name+" exception identity",item.recurrenceId,c.ev.recurrenceOverrides![0].recurrenceId);
 }
 await v.onClose();v.contentEl.remove();modal?.modalEl.remove();
}
try{
 await run({...march,name:"nonexistent start"});
 await run({...march,name:"nonexistent end",ev:make("2027-03-13T01:15:32","2027-03-13T02:59:59")});
 await run({...march,name:"both missing",ev:make("2027-03-13T02:01:21","2027-03-13T02:59:59")});
 await run({...march,name:"open-ended missing start",ev:make("2027-03-13T02:56:12")});
 await run({...march,name:"valid open end",ev:make("2027-03-13T03:00:31"),expect:["2027-03-14T03:00:31"]});
 const overnight=make("2027-03-12T22:51:13","2027-03-13T02:35:31");
 await run({...march,name:"tail slice target missing",ev:overnight});
 await run({...march,name:"head slice secondary endpoint missing",from:"2027-03-12",to:"2027-03-13",ev:overnight});
 await run({...march,name:"ends straddle gap but are valid",ev:make("2027-03-13T01:59:59","2027-03-13T03:00:01"),expect:["2027-03-14T01:59:59","2027-03-14T03:00:01"]});
 for(const zone of ["Asia/Shanghai","UTC"])await run({...march,zone,name:zone+" no gap",expect:["2027-03-14T02:15:27","2027-03-14T03:00:41"]});
 await run({...march,name:"backward move",from:"2027-03-15",ev:make("2027-03-15T02:45:16")});
 await run({...march,name:"no-op no notice",to:march.from,silent:true});
 await run({...march,name:"anchor target invalid before prompt",ev:series});
 await run({...march,name:"later target invalid before prompt",from:"2027-03-20",ev:series});
 const later={...march,from:"2027-03-20",to:"2027-03-21",ev:series};
 await run({...later,name:"series actual master destination invalid",choice:"series"});
 await run({...later,name:"single unaffected by unrelated historical gap",choice:"single",expect:["2027-03-21T02:15:27","2027-03-21T03:00:41"]});
 await run({...later,name:"cancel scope without evaluating historical gap",choice:"cancel",silent:true});
 await run({...march,name:"valid series",to:"2027-03-15",ev:series,choice:"series",expect:["2027-03-15T02:15:27","2027-03-15T03:00:41"]});
 await run({...march,name:"single override full end missing",ev:modified,title:saved.title});
 await run({...march,name:"valid saved override",to:"2027-03-15",ev:modified,title:saved.title,expect:["2027-03-14T23:45:07","2027-03-15T02:21:17"]});
 await run({...march,name:"split recurring previous guard priority",ev:{...overnight,repeats:series.repeats},legacy:true});
 await run({...march,name:"whole civil day unchanged",ev:{...fixed,startsAt:march.from,endsAt:march.to,isAllDay:true},expect:[march.to,"2027-03-15"]});
 await run({zone:"America/New_York",name:"fall-back still floating",from:"2026-10-30",to:"2026-10-31",ev:make("2026-10-30T23:30:11","2026-10-31T01:30:33"),expect:["2026-10-31T23:30:11","2026-11-01T01:30:33"]});
 const howe={zone:"Australia/Lord_Howe",from:"2026-10-03",to:"2026-10-04"};
 await run({...howe,name:"half-hour gap",ev:make("2026-10-03T02:15:59","2026-10-03T02:30:07")});
 await run({...howe,name:"exact first valid time",ev:make("2026-10-03T02:30:07","2026-10-03T03:10:19"),expect:["2026-10-04T02:30:07","2026-10-04T03:10:19"]});
 await run({zone:"America/Sao_Paulo",name:"missing midnight end",from:"2018-11-02",to:"2018-11-03",ev:make("2018-11-02T23:51:13","2018-11-03T00:00:00")});
 await run({zone:"Pacific/Apia",name:"whole civil end day missing",from:"2011-12-28",to:"2011-12-29",ev:make("2011-12-28T20:12:59","2011-12-29T09:00:45")});
 await run({zone:"Pacific/Apia",name:"valid across skipped date",from:"2011-12-29",to:"2011-12-31",ev:make("2011-12-29T10:12:59","2011-12-29T11:00:45"),expect:["2011-12-31T10:12:59","2011-12-31T11:00:45"]});
 console.log(checks+" registered Month civil drag checks passed");
}finally{if(initialTZ===undefined)delete process.env.TZ;else process.env.TZ=initialTZ;dom.window.close();}
