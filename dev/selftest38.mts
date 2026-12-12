// Registered Month → series editor → actual Save; an in-memory monthly note and no network.
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const {JSDOM} = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {pretendToBeVisual:true});
const w=dom.window, doc=w.document;
Object.assign(globalThis, {window:w, document:doc});
function element(tag:string, opts:any={}) {
  const n=doc.createElement(tag); n.className=opts.cls??""; n.textContent=opts.text??"";
  for(const k of ["type","value","placeholder"]) if(k in opts)n[k]=opts[k];
  return n;
}
const hp=w.HTMLElement.prototype;
hp.createEl=function(tag:string,opts:any){const n=element(tag,opts);this.append(n);return n;};
hp.createDiv=function(o:any){return this.createEl("div",o);};hp.createSpan=function(o:any){return this.createEl("span",o);};
hp.addClass=function(...x:string[]){this.classList.add(...x);};hp.toggleClass=function(x:string,t:boolean){this.classList.toggle(x,t);};
hp.setAttr=function(k:string,v:string){this.setAttribute(k,v);}; hp.setText=function(s:string){this.textContent=s;};
hp.empty=function(){this.replaceChildren();};
Object.assign(globalThis,{createDiv:(o:any)=>element("div",o),createSpan:(o:any)=>element("span",o)});
let modal:any, factory:Function;
class Modal {
  modalEl=element("div");contentEl=this.modalEl.createDiv();setTitle(_s:string){}
  onClose?:()=>void; closed=0;open(){doc.body.append(this.modalEl);modal=this;}close(){this.closed++;this.modalEl.remove();this.onClose?.();}
}
Object.defineProperty(hp,"innerText",{configurable:true,get(){return this.textContent;},set(value){this.textContent=value;}});
const notices:string[]=[];
const noop=()=>{}, stub={...require("./obsidian-cjs-stub.cjs"), Notice:class{constructor(msg:string){notices.push(msg);}},Modal, ItemView:class{contentEl=element("div");}};
const bundle=process.env.MYAGENDA_TEST_RUNTIME?undefined:await esbuild.build({stdin:{contents:'export {default as Plugin} from "./src/main";', resolveDir:path.resolve(import.meta.dirname,"..")},
  bundle:true,platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"});
const module:any={exports:{}};if(bundle)new Function("require","module","exports",bundle.outputFiles[0].text)((id:string)=>id==="obsidian"?stub:require(id),module,module.exports);
let Plugin=module.exports.Plugin;
if(process.env.MYAGENDA_TEST_RUNTIME){const m={exports:{} as any};new Function("module","exports","require",require("node:fs").readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"))(m,m.exports,(id:string)=>id==="obsidian"?stub:require(id));Plugin=m.exports.default;}
let writes=0, syncs=0, settingWrites=0, saveCalls=0;
const lang=process.env.MYAGENDA_TEST_LANG==="zh"?"zh":"en";
const files=new Map<string,string>(), dirs=new Set<string>();
const vault={on:noop,getAbstractFileByPath:()=>undefined,
 createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,v:string)=>{if(files.has(k))throw new Error("exists");files.set(k,v);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,list:async()=>({files:[...files.keys()]}),
 process:async(k:string,edit:(v:string)=>string)=>{const next=edit(files.get(k)!);files.set(k,next);writes++;}}};
const p=new Plugin();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},loadData:async()=>({lang,folder:"Fixture"}),
 saveData:async()=>{settingWrites++;},loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_id:string,f:Function)=>{factory=f;},addRibbonIcon:noop,
 addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,recordMonthActivity:noop});
await p.onload();
const store=p.notes; const delegate=p.saveEventsList.bind(p);p.saveEventsList=(xs:any[])=>{saveCalls++;return delegate(xs);};
Object.assign(p,{loadEvents:async()=>(await store.loadAll()).events,pendingLocalCount:()=>0,invalidate:noop,refreshPanels:noop,
 refreshTodayInjection:noop,syncNow:()=>{syncs++;}});
let checks=0; const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
const ev0={id:"precision@fixture", title:"Base", startsAt:"2026-12-07T09:00:42", endsAt:"2026-12-07T10:30:57", isAllDay:false};
async function seed(e:any) {files.clear();dirs.clear();await store.saveChanges([e],await store.loadAll());}
async function month(anchor="2026-12-07"){
 const v=factory({});v.tab="month";v.anchor=new Date(anchor+"T12:00:00");v.ctx.today=()=>new Date(anchor+"T12:00:00");
 await v.buildResults(v.contentEl.createDiv()); return v.contentEl;
}
function cell(m:any,d:number){return [...m.querySelectorAll(".ag2-monthcell:not(.is-other)")].find((n:any)=>n.querySelector(".ag2-monthday").textContent===String(d)) as HTMLElement;}
function pills(m:any,d:number){return [...cell(m,d).querySelectorAll(".ag2-monthpill")].map(n=>n.textContent);}
async function editor(d:number, scope="series", anchor="2026-12-07"){
 const n=cell(await month(anchor),d).querySelector(".ag2-monthpill") as HTMLElement;
 assert.ok(n,"visible month item "+d);modal=undefined;n.click();await tick();
 if(modal?.contentEl.querySelector(".ag2-choice")){modal.contentEl.querySelectorAll(".ag2-choice")[scope==="single"?1:0].click();await tick();}
 const m=modal.contentEl, [start,end]=m.querySelectorAll('input[type="datetime-local"],input[type="date"]');
 return {m,start,end,title:m.querySelector(".ag2-f-title"),save:m.querySelector(".ag2-btn-primary")};
}
async function save(f:any,title="Renamed"){f.title.value=title;f.save.click();await tick();return (await store.loadAll()).events[0];}
const rule="FREQ=DAILY;COUNT=4";
const set=(field:any,value:string,event="change")=>{field.value=value;field.dispatchEvent(new w.Event(event,{bubbles:true}));};
const selects=(f:any)=>({preset:f.m.querySelector("select"),raw:f.m.querySelector('input[placeholder="FREQ=WEEKLY"]')});
const io=()=>[writes,saveCalls,syncs,settingWrites],snap=()=>[...files.entries()];
async function markers(){const m=await month();return [7,8,9,10,11].map(n=>pills(m,n));}
function sample(day:boolean,cancelled=false){
 const wall=(d:string,time:string)=>"2026-12-"+d+(day?"":"T"+time);
 const base:any={id:"example@fixture",title:"Series",isAllDay:day,startsAt:wall("07","09:00:42"),endsAt:wall(day?"08":"07","10:30:57"),
 repeats:{rule},notes:"Initial notes",category:"Music",skippedDates:[wall("09","09:00:42")]};
 base.recurrenceOverrides=[{id:base.id,title:cancelled?"Cancelled rehearsal":"Moved rehearsal",isAllDay:day,recurrenceId:wall("08","09:00:42"),
 startsAt:wall("11","11:00:00"),endsAt:wall(day?"12":"11","12:00:00"),notes:"Rehearsal",...(cancelled?{status:"cancelled"}:{})}];
 return base;
}
async function attempt(f:any,kind:string){
 const {preset,raw}=selects(f);
 if(kind==="none")set(preset,"none");else{set(preset,"custom");set(raw,kind==="space"?"   ":"","input");}
 f.save.click();await tick();return kind==="none"?preset:raw;
}
const characterization=process.env.MYAGENDA_CHARACTERIZE==="1";
try{
 if(characterization){
  await seed(sample(false));const before=await markers(),f=await editor(7),initial=io();await attempt(f,"none");
  const [after]=(await store.loadAll()).events;console.log(JSON.stringify({before,after:await markers(),rule:after.repeats?.rule??null,
    storedExceptions:after.recurrenceOverrides?.length,closed:modal.closed,actionIO:io().map((n,i)=>n-initial[i]),notices}));
 }else{
  for(const [label,isDay,kind,cancel] of [["timed preset",false,"none",false],["all-day custom blanks",true,"space",false],["cancelled exception",false,"empty",true]] as const){
   const base=sample(isDay,cancel);await seed(base);
   const original=snap(),before=io(),originalFields=structuredClone((await store.loadAll()).events[0]),visible=await markers(),settings=JSON.stringify(p.settings);
   eq(label+" baseline real visible slots",visible,[["Series"],[],[],["Series"],[base.recurrenceOverrides[0].title]]);
   const f=await editor(7);f.title.value="Draft";const place=f.m.querySelector(".ag2-f-wide");place.value="Draft place";
   const field=await attempt(f,kind),err=f.m.querySelector('[role="alert"]:not([hidden])');
   eq(label+" kept editor and draft",[modal.closed,modal.modalEl.isConnected,f.title.value,place.value],[0,true,"Draft","Draft place"]);
   eq(label+" localized correction",Boolean(err?.textContent.includes(lang==="zh"?"只编辑某一次":"edit a single occurrence")),true);
   eq(label+" points to visible repeat field",[doc.activeElement===field,field.getAttribute("aria-invalid"),field.getAttribute("aria-describedby")],[true,"true",err.id]);
   eq(label+" no persistence, callback or sync",io(),before);eq(label+" exact original Markdown",snap(),original);
   eq(label+" live settings unchanged",JSON.stringify(p.settings),settings);eq(label+" calendar unchanged",await markers(),visible);
   f.save.click();await tick();eq(label+" repeated blocked click no second warning",f.m.querySelectorAll('[role="alert"]:not([hidden])').length,1);
   eq(label+" repeated blocked click still no IO",io(),before);
   const {preset,raw}=selects(f);set(preset,"custom");set(raw,rule,"input");
   eq(label+" invalid marker clears on correction",[err.hidden,field.hasAttribute("aria-invalid"),field.hasAttribute("aria-describedby")],[true,false,false]);
   f.save.click();await tick();const [saved]=(await store.loadAll()).events;
   eq(label+" correction allowed",modal.closed,1);eq(label+" retains exceptions, skips and notes",[saved.recurrenceOverrides,saved.skippedDates,saved.notes],[originalFields.recurrenceOverrides,originalFields.skippedDates,originalFields.notes]);
   eq(label+" draft changes kept, original rule restored",[saved.title,saved.place,saved.repeats?.rule],["Draft","Draft place",rule]);
   eq(label+" corrected save callback once",io().slice(1),[before[1]+1,before[2]+1,before[3]]);
  }
  const cancelled=sample(false);await seed(cancelled);
  const orig=snap(),before=io(),dialog=await editor(7);await attempt(dialog,"none");
  dialog.m.querySelector(".ag2-btn-ghost:not(.ag2-danger)").click();await tick();
  eq("user can cancel blocked conversion",[modal.closed,io(),snap()],[1,before,orig]);
  for(const [label,overrides,skips] of [["ordinary recurring",undefined,undefined],["empty exception list",[],undefined],["skip-only",undefined,["2026-12-08"]]] as const){
   await seed({...ev0,repeats:{rule},recurrenceOverrides:overrides,skippedDates:skips});const f=await editor(7);await attempt(f,"none");const [s]=(await store.loadAll()).events;
   eq(label+" no false positive",modal.closed,1);eq(label+" converted master remains at its anchor",await markers(),[["Base"],[],[],[],[]]);
   eq(label+" no silent skip migration",[s.repeats,s.skippedDates],[undefined,skips]);
  }
  // An exception-only import's placeholder has no RRULE; its actual child remains editable.
  const detached=sample(false);detached.repeats=undefined;detached.recurrenceId=detached.recurrenceOverrides[0].recurrenceId;
  await seed(detached);const f=await editor(11);f.title.value="Updated detached exception";f.save.click();await tick();
  eq("pre-existing exception-only import can still edit the actual occurrence",modal.closed,1);
  eq("no fabricated series or promoted exception",await markers(),[[],[],[],[],["Updated detached exception"]]);
  eq("no settings persistence",settingWrites,0);eq("no error notices",notices,[]);
  console.log(checks+" registered recurrence removal checks passed");
 }
}finally{dom.window.close();}
