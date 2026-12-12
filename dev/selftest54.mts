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

type Shape = "clean" | "moved" | "edited" | "cancelled" | "skipped" | "exact-skip" | "both" | "remote-skip" | "empty";
type Pick = "series" | "single" | "cancel" | "none";
const uid="month-guard@sample", movedTitle="Moved meeting", full=(d:number)=>"2026-12-"+String(d).padStart(2,"0");
function event(all:boolean, shape:Shape){
 const start=(d:number)=>full(d)+(all?"":"T09:15:27");
 const end=(d:number)=>full(d+(all?1:0))+(all?"":"T10:41:19");
 const item:any={id:uid,title:"Weekly meeting",notes:"Preserve me",startsAt:start(7),endsAt:end(7),isAllDay:all,repeats:{rule:"FREQ=WEEKLY;COUNT=4"}};
 if(["moved","edited","cancelled","both"].includes(shape)){
   const day=shape==="edited"||shape==="cancelled"?14:16;
   item.recurrenceOverrides=[{id:uid,title:movedTitle,startsAt:start(day),endsAt:end(day),isAllDay:all,recurrenceId:start(14),...(shape==="cancelled"?{status:"cancelled"}:{})}];
 }
 if(shape==="skipped"||shape==="exact-skip"||shape==="both"||shape==="remote-skip")item.skippedDates=[shape==="both"?full(21):shape==="remote-skip"?"2027-01-04":shape==="exact-skip"?start(14):full(14)];
 if(shape==="empty")Object.assign(item,{recurrenceOverrides:[],skippedDates:[]});
 return item;
}
async function run(all:boolean, shape:Shape, pick:Pick, opt:{from?:number;to?:number;direct?:boolean;late?:Shape;legacy?:boolean}={}){
 const label=[all?"all-day":"timed",shape,pick,JSON.stringify(opt)].join(" "), test=(n:string,a:any,b:any)=>eq(label+": "+n,a,b);
 files.clear();dirs.clear();p.invalidate();modal=null;modalOpens=0;notices.length=0;
 const plain=event(all,shape);await p.notes.saveChanges([plain],await p.notes.loadAll());
 const view=factory!({});view.tab="month";view.anchor=new Date(full(7)+"T12:00:00");view.ctx.today=()=>new Date(view.anchor);
 doc.body.append(view.contentEl);await view.onOpen();await tick();
 const day=(d:number)=>view.contentEl.querySelector('[data-ag2-month-date="'+full(d)+'"]');
 const titles=(d:number)=>[...day(d).querySelectorAll(".ag2-monthpill")].map(el=>el.title);
 const dates=()=>Array.from({length:31},(_,i)=>titles(i+1));
 const initialRead=await p.notes.loadAll(), initialBytes=[...files], initialCounts=[writes,syncs], initialLedger=JSON.stringify(p.journal);
 const src=opt.from??(opt.direct?16:7), dest=opt.to??(src+1);
 const chosen=[...day(src).querySelectorAll(".ag2-monthpill")].find(el=>el.title===(opt.direct?movedTitle:plain.title));
 assert.ok(chosen,label+" registered source pill");const original=dates(),selected=+view.anchor;
 const data=new Map<string,string>(), dt={setData:(k:string,s:string)=>data.set(k,s),getData:(k:string)=>data.get(k)??"",get types(){return [...data.keys()]}};
 const fire=(el:any,n:string)=>{const e=new w.Event(n,{bubbles:true,cancelable:true});Object.defineProperty(e,"dataTransfer",{value:dt});el.dispatchEvent(e);};
 fire(chosen,"dragstart");if(opt.legacy)dt.setData("application/x-ag2-occ",uid+"|"+JSON.parse(dt.getData("application/x-ag2-occ"))[1]);
 fire(day(dest),"dragover");fire(day(dest),"drop");fire(chosen,"dragend");await tick();
 test("scope count",modalOpens,pick==="none"?0:1);
 test("drag visuals cleared",!!view.contentEl.querySelector(".is-dragging, .ag2-month-drop"),false);
 if(opt.late)await p.notes.saveChanges([event(all,opt.late)],await p.notes.loadAll()); // local edit while the chooser is open, not a sync simulation
 const before=opt.late?await p.notes.loadAll():initialRead, bytes=opt.late?[...files]:initialBytes, counts=opt.late?[writes,syncs]:initialCounts, ledger=opt.late?JSON.stringify(p.journal):initialLedger;
 if(pick==="cancel"){modal.close();modal.onClose?.();}
 if(pick==="series"||pick==="single")modal.contentEl.querySelectorAll(".ag2-choice")[pick==="series"?0:1].click();
 await tick();await tick();
 const after=await p.notes.loadAll(),master=after.events.find((ev:any)=>ev.id===uid);
 const refuse=pick==="series"&&(!!opt.late||!["clean","empty"].includes(shape));
 const expected=language==="zh"?"这条重复日程有已修改或跳过的实例，未移动整个系列。若只想移动这一项，请重新拖动并选择「仅此实例」。":"This series has changed or skipped occurrences and was not moved. To move just this one, drag it again and choose “Only this occurrence”.";
 test("localized reason only after blocked choice",notices,refuse?[expected]:[]);
 if(refuse||pick==="cancel"||dest===src){
   test("raw fixture bytes unchanged",[...files],bytes);test("no file writes or sync call",[writes,syncs],counts);
   test("journal untouched",JSON.stringify(p.journal),ledger);test("all stored values unchanged",after.events,before.events);
   test("view selection unchanged",+view.anchor,selected);
   if(!opt.late){p.invalidate();view.rerender();await tick();await tick();test("same visible occurrences after fresh render",dates(),original);}
 }else if(pick==="single"){
   const detached=after.events.find((ev:any)=>ev.id!==uid);test("one detached item",after.events.length,2);
   test("kept exact parent start",master.startsAt,plain.startsAt);test("preserved modifications",master.recurrenceOverrides,before.events[0].recurrenceOverrides);
   test("preserved existing skips and added source",master.skippedDates,[...(before.events[0].skippedDates??[]),full(src)]);
   test("detached on target",detached.startsAt,full(dest)+(all?"":"T09:15:27"));
   test("save and sync",writes>counts[0]&&syncs===counts[1]+1,true);
 }else if(pick==="series"){
   test("plain master moves",master.startsAt,full(8)+(all?"":"T09:15:27"));test("plain master keeps end",master.endsAt,full(all?9:8)+(all?"":"T10:41:19"));
   test("no duplicate records",after.events.length,1);test("ordinary sync",syncs-counts[1],1);
 }
 if(opt.direct){
   test("direct override moved on original identity",[master.recurrenceOverrides[0].startsAt,master.recurrenceOverrides[0].recurrenceId],[full(dest)+(all?"":"T09:15:27"),plain.recurrenceOverrides[0].recurrenceId]);
   test("direct override preserves anchor",master.startsAt,plain.startsAt);
   test("direct override saves normally",syncs-counts[1],1);
 }
 await view.onClose();view.contentEl.remove();modal?.modalEl.remove();
}
try{
 for(const all of [true,false]){
  for(const shape of ["moved","edited","cancelled","skipped","both","remote-skip"] as Shape[])await run(all,shape,"series");
  if(!all)await run(all,"exact-skip","series");
  await run(all,"moved","series",{from:21,legacy:true});
  for(const late of ["moved","skipped"] as Shape[])await run(all,"clean","series",{late});
  await run(all,"moved","cancel");await run(all,"moved","none",{to:7});
  await run(all,"clean","series");await run(all,"empty","series");
  await run(all,"moved","single");await run(all,"skipped","single");
  await run(all,"moved","none",{direct:true});
 }
 console.log(checks+" registered Month series-exception checks passed");
}finally{dom.window.close();}
