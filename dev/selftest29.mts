// Registered Month editor, interval validation, Save and note reload; all data and IO synthetic.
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
const notices:string[]=[];
const noop=()=>{}, stub={...require("./obsidian-cjs-stub.cjs"), Notice:class{constructor(msg:string){notices.push(msg);}},Modal, ItemView:class{contentEl=element("div");}};
const bundle=await esbuild.build({stdin:{contents:'export {default as Plugin} from "./src/main";', resolveDir:path.resolve(import.meta.dirname,"..")},
  bundle:true,platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"});
const module:any={exports:{}};new Function("require","module","exports",bundle.outputFiles[0].text)((id:string)=>id==="obsidian"?stub:require(id),module,module.exports);
let Plugin=module.exports.Plugin;
if(process.env.MYAGENDA_TEST_RUNTIME){const m={exports:{} as any};new Function("module","exports","require",require("node:fs").readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"))(m,m.exports,(id:string)=>id==="obsidian"?stub:require(id));Plugin=m.exports.default;}
let writes=0, syncs=0;
const lang=process.env.MYAGENDA_TEST_LANG==="zh"?"zh":"en";
const files=new Map<string,string>(), dirs=new Set<string>();
const vault={on:noop,getAbstractFileByPath:()=>undefined,
 createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,v:string)=>{if(files.has(k))throw new Error("exists");files.set(k,v);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,list:async()=>({files:[...files.keys()]}),
 process:async(k:string,edit:(v:string)=>string)=>{const next=edit(files.get(k)!);files.set(k,next);writes++;}}};
const p=new Plugin();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},loadData:async()=>({lang,folder:"Fixture"}),
 loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_id:string,f:Function)=>{factory=f;},addRibbonIcon:noop,
 addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,recordMonthActivity:noop});
await p.onload();
const store=p.notes;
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
function range(e:any){return [e.startsAt,e.endsAt];}
const fire=(el:any,evt="change")=>el.dispatchEvent(new w.Event(evt,{bubbles:true}));


const controls=()=>{const m=modal.contentEl,[start,end]=m.querySelectorAll('input[type="datetime-local"],input[type="date"]');
 return {m,start,end,title:m.querySelector(".ag2-f-title"),save:m.querySelector(".ag2-btn-primary")};};
async function blank(anchor="2026-03-08"){files.clear();dirs.clear();cell(await month(anchor),+anchor.slice(-2)).click();await tick();return controls();}
const old=process.env.MYAGENDA_CHARACTERIZE==="1";
if(old)try{
 for(const [anchor,start,end] of [
 ["2026-12-07","2026-12-07T09:00","2026-12-07T09:00"],
 ["2026-12-07","2026-12-07T00:00","2026-12-07T00:00"],
 ["2026-03-08","2026-03-08T02:15","2026-03-08T04:30"],
 ["2026-03-08","2026-03-08T00:40","2026-03-08T02:45"]]){
 const f=await blank(anchor);f.start.value=start;f.end.value=end;fire(f.end);await save(f,"Fixture");const r=(await store.loadAll()).events[0];
 const re=await editor(+anchor.slice(-2),"series",anchor);
 console.log(JSON.stringify({zone:process.env.TZ,entered:[start,end],note:[...files.values()][0].split("\n").filter(s=>s.includes("starts::")||s.includes("ends::")),read:range(r),month:pills(await month(anchor),+anchor.slice(-2)),reopened:[re.start.value,re.end.value]}));modal.close();
 }
}finally{dom.window.close();}

if(!old)try {
 const initialZone=process.env.TZ;
 const close=()=>modal.close();
 async function blocked(label:string,f:any,bad:any){
   const before=[...files.entries()],io=[writes,syncs];const v=[f.start.value,f.end.value,f.title.value];
   f.save.click();f.save.click();await tick();
   const msg=f.m.querySelector('[role="alert"]:not([hidden])');
   eq(label+" no file changed",[...files.entries()],before);
   eq(label+" no writes or sync invoked",[writes,syncs],io);
   eq(label+" draft remains visible",[modal.closed,modal.modalEl.isConnected],[0,true]);
   eq(label+" no fields normalized",[f.start.value,f.end.value,f.title.value],v);
   eq(label+" identifies local time",!!msg && msg.textContent.includes(lang==="zh"?"本地时区":"local time zone"),true);
   eq(label+" identifies endpoint",!!msg && msg.textContent.includes(bad.getAttribute("aria-label")),true);
   eq(label+" field linked and focused",[doc.activeElement===bad,bad.getAttribute("aria-invalid"),bad.getAttribute("aria-describedby")],[true,"true",msg.id]);
   eq(label+" retry is enabled",[f.save.disabled,f.m.hasAttribute("aria-busy")],[false,false]);
   return msg;
 }
 try{
  for(const [zone,date,absent,st,en,after] of [
   ["America/New_York","2026-03-08","02:30","01:10","05:00","03:15"],
   ["Australia/Lord_Howe","2026-10-04","02:10","01:10","05:00","02:35"],
  ] as const){
   process.env.TZ=zone;
   for(const current of [false,true])for(const side of ["start","end"] as const){
    const key=[zone,current?"edit":"new",side].join(" ");
    const original={...ev0,startsAt:date+"T"+st+":00",endsAt:date+"T"+en+":00"};
    let f:any;if(current){await seed(original);f=await editor(+date.slice(-2),"series",date);}else f=await blank(date);
    f.start.value=date+"T"+st;f.end.value=date+"T"+en;f[side].value=date+"T"+absent;f.title.value=key; // No change event: Save must use final control values.
    const msg=await blocked(key,f,f[side]);const before=[writes,syncs];
    f[side].value=date+"T"+after;fire(f[side],"input");
    eq(key+" stale error cleared",[msg.hidden,f[side].hasAttribute("aria-invalid"),f[side].hasAttribute("aria-describedby")],[true,false,false]);
    const expected=[f.start.value,f.end.value];
    f.save.click();await tick();const records=(await store.loadAll()).events;
    eq(key+" one save",[writes-before[0],syncs-before[1],modal.closed],[1,1,1]);
    eq(key+" one event with intended clocks",records.map((e:any)=>[e.title,...range(e)]),[[key,...expected.map(v=>v+":00")]]);
    if(current)eq(key+" same UID",records[0].id,original.id);
    const re=await editor(+date.slice(-2),"series",date);
    eq(key+" actual panel reopens values",[re.start.value,re.end.value],expected);close();
   }
  }
  process.env.TZ="America/New_York";
  // Legacy canonical local clocks may be from another zone. Each untouched endpoint keeps seconds;
  // valid changes to its peer must not cause new validation failures on the old value.
  for(const side of ["start","end"] as const)for(const changeOther of [false,true]){
   const date="2026-03-08",base={...ev0,startsAt:date+"T"+(side==="start"?"02:12:17":"00:45:17"),endsAt:date+"T"+(side==="end"?"02:45:43":"05:10:43"),timeZone:"Asia/Shanghai"};
   await seed(base);const f=await editor(8,"series",date),other=side==="start"?"end":"start";
   if(changeOther)f[other].value=date+"T"+(other==="end"?"05:30":"00:30");
   const reads=await save(f,"Metadata "+side);
   eq("old "+side+" untouched with peer change "+changeOther,range(reads),[
     other==="start" && changeOther?date+"T00:30:00":base.startsAt,other==="end" && changeOther?date+"T05:30:00":base.endsAt]);
   eq("legacy metadata retained "+side+changeOther,[reads.timeZone,reads.id,modal.closed],["Asia/Shanghai",base.id,1]);
  }
  {
   const f=await blank();f.start.value="2026-03-08T02:00";f.end.value="";f.title.value="Optional end";await blocked("gap with no end",f,f.start);
   f.start.value="2026-03-08T03:00";const r=await save(f);eq("optional end valid",range(r),["2026-03-08T03:00:00",undefined]);
  }
  {
   const f=await blank();f.start.value="2026-03-08T02:00";f.end.value="2026-03-08T02:45";f.title.value="Both";await blocked("both gap, start first",f,f.start);
   f.start.value="2026-03-08T01:50";const err=await blocked("now end invalid",f,f.end);
   f.m.querySelector(".ag2-btn-ghost").click();await tick();
   eq("cancel persists nothing",[modal.closed,files.size,(await store.loadAll()).events.length],[1,0,0]);
  }
  {
   const b={...ev0,startsAt:"2026-03-01T01:00:00",endsAt:"2026-03-01T04:30:00",repeats:{rule:"FREQ=WEEKLY;BYDAY=SU"}};
   await seed(b);const f=await editor(8,"single","2026-03-08");f.start.value="2026-03-08T02:15";f.title.value="Only this occurrence";
   await blocked("single occurrence",f,f.start);let r=(await store.loadAll()).events[0];
   eq("failure does not create an exception",[r.recurrenceOverrides??[],r.skippedDates??[]],[[],[]]);
   f.start.value="2026-03-08T03:15";r=await save(f,"Only this occurrence");
   eq("corrected exception retains canonical identity and desired times",r.recurrenceOverrides.map((x:any)=>[x.recurrenceId,x.startsAt,x.endsAt]),[["2026-03-08T01:00:00","2026-03-08T03:15:00","2026-03-08T04:30:00"]]);
   eq("master not moved",range(r),[b.startsAt,b.endsAt]);
  }
  {
    const f=await blank();f.start.value="2026-03-08T02:40";f.end.value="2026-03-08T04:00";
    const sw=f.m.querySelector(".ag2-switch");sw.checked=true;fire(sw);const r=await save(f);
    eq("all-day conversion uses civil dates",[r.isAllDay,...range(r)],[true,"2026-03-08","2026-03-09"]);
  }
  for(const [zone,a,b] of [
   ["UTC","2026-03-08T02:30","2026-03-08T05:00"],
   ["Asia/Shanghai","2026-03-08T02:30","2026-03-08T05:00"],
   ["America/New_York","2026-03-08T01:59","2026-03-08T03:00"],
   ["America/New_York","2026-11-01T01:10","2026-11-01T01:45"],
   ["Australia/Lord_Howe","2026-10-04T02:30","2026-10-04T03:15"],
  ] as const){
   process.env.TZ=zone;const f=await blank();f.start.value=a;f.end.value=b;const r=await save(f);
   eq(zone+" legitimate clock "+a,[modal.closed,...range(r)],[1,a+":00",b+":00"]);
  }
  process.env.TZ="Pacific/Apia";{
   const f=await blank();f.start.value="2011-12-30T18:30";f.end.value="2012-01-01T11:00";f.title.value="Skipped civil date";await blocked("skipped date",f,f.start);close();
  }
 }finally{if(initialZone===undefined)delete process.env.TZ;else process.env.TZ=initialZone;}
 console.log("Ordinary editor clock gaps: "+checks+" checks passed (registered Month UI, RAM notes, reopen, correction, recurrence and zone controls).");
}finally{dom.window.close();}
