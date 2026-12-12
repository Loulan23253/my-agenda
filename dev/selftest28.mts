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


const characterize=!!process.env.MYAGENDA_TEST_RUNTIME&&process.env.MYAGENDA_CHARACTERIZE==="1";
if(characterize){
for(const [kind,base,end] of [
 ["timed",{...ev0},"2026-12-07T08:30"],["timed-prior-day",{...ev0},"2026-12-06T18:00"],
 ["all-day",{...ev0,isAllDay:true,startsAt:"2026-12-07",endsAt:"2026-12-09"},"2026-12-06"],
 ["timed-equal",{...ev0,startsAt:"2026-12-07T09:00:00"},"2026-12-07T09:00"],
 ["all-day-equal",{...ev0,isAllDay:true,startsAt:"2026-12-07",endsAt:"2026-12-09"},"2026-12-07"],
] as const) {
 await seed(base);const f=await editor(7);f.end.value=end;fire(f.end);
 const r=await save(f);
 console.log(JSON.stringify({kind,entry:end,closed:modal.closed,storedEnd:[...files.values()].join().split("\n").find(s=>s.includes("ends::")),range:range(r),day7:pills(await month(),7)}));
}
}
const all={...ev0,isAllDay:true,startsAt:"2026-12-07",endsAt:"2026-12-09"};
const controls=()=>{const m=modal.contentEl,[start,end]=m.querySelectorAll('input[type="datetime-local"],input[type="date"]');
 return {m,start,end,title:m.querySelector(".ag2-f-title"),save:m.querySelector(".ag2-btn-primary")};};
async function blank(){files.clear();dirs.clear();cell(await month(),7).click();await tick();return controls();}
function toggle(f:any,on:boolean){const input=f.m.querySelector(".ag2-switch");input.checked=on;fire(input);}
if(characterize){
 for(const isDay of [true,false])for(const isNew of [true,false])for(const clearEnd of [true,false]){
  let f:any;if(isNew){f=await blank();if(isDay)toggle(f,true);}else{await seed(isDay?all:ev0);f=await editor(7);}
  f.start.value="";fire(f.start);if(clearEnd){f.end.value="";fire(f.end);}const before=[writes,syncs];
  f.title.value="Missing start";f.save.click();await tick();
  const read=await store.loadAll();console.log(JSON.stringify({kind:"empty-start",isNew,isDay,clearEnd,closed:modal.closed,
   files:[...files.keys()],rawStart:[...files.values()].flatMap(t=>t.split("\n").filter(l=>l.includes("starts::"))),
   reread:read.events.map(range),writes:writes-before[0],syncs:syncs-before[1]}));
 }
}
async function reject(label:string,f:any){
 const before=[...files.entries()], initial=[f.start.value,f.end.value,f.title.value], io=[writes,syncs];
 f.save.click();f.save.click();await tick();
 const err=f.m.querySelector('[role="alert"]:not([hidden])');
 eq(label+" no persisted mutation",[...files.entries()],before);
 eq(label+" no write or sync call",[writes,syncs],io);
 eq(label+" dialog remains open",[modal.closed,modal.modalEl.isConnected],[0,true]);
 eq(label+" all fields retained",[f.start.value,f.end.value,f.title.value],initial);
 eq(label+" explicit local feedback",!!err && err.textContent.includes(lang==="zh"?"结束不能早于开始":"end cannot be earlier"),true);
 eq(label+" accessible correction target",[doc.activeElement===f.end,f.end.getAttribute("aria-invalid"),f.end.getAttribute("aria-describedby")], [true,"true",err.id]);
 eq(label+" retry enabled",[f.save.disabled,f.m.hasAttribute("aria-busy")],[false,false]);
 return err;
}
if(!characterize)try {
 for(const [name,base,end,repair] of [
  ["earlier same-day time",ev0,"2026-12-07T08:30","2026-12-07T11:15"],
  ["end on previous calendar date",ev0,"2026-12-06T23:59","2026-12-08T00:00"],
  ["same displayed minute but unchanged start has seconds",ev0,"2026-12-07T09:00","2026-12-07T09:01"],
  ["exclusive all-day end before start",all,"2026-12-06","2026-12-08"],
 ] as const){
   await seed(base);const f=await editor(7);f.title.value="Keep draft";f.end.value=end;fire(f.end);
   const err=await reject(name,f);
   if(name.startsWith("same displayed"))eq("retained sub-minute precision explained",err.textContent.includes(lang==="zh"?"秒数":"seconds"),true);
   f.end.value=repair;fire(f.end,"input");
   eq(name+" stale warning cleared",[err.hidden,f.end.hasAttribute("aria-invalid"),f.end.hasAttribute("aria-describedby")],[true,false,false]);
   const counts=[writes,syncs];const r=await save(f,"Keep draft");
   eq(name+" retry writes exactly once",[writes,syncs],[counts[0]+1,counts[1]+1]);
   eq(name+" correct interval reloaded",range(r),[base.startsAt,base.isAllDay?repair:repair+":00"]);
   eq(name+" save closes, UID and draft retained",[modal.closed,r.id,r.title],[1,base.id,"Keep draft"]);
 }
 for(const isDay of [true,false]){
   const f=await blank();if(isDay)toggle(f,true);
   f.end.value=isDay?"2026-12-06":"2026-12-06T23:59";fire(f.end);
   f.title.value="Keep new";await reject("new draft "+isDay,f);f.m.querySelector(".ag2-btn-ghost").click();await tick();
   eq("cancel after invalid new draft "+isDay,[modal.closed,files.size,(await store.loadAll()).events.length],[1,0,0]);
   await seed(isDay?all:ev0);const g=await editor(7),before=g.end.value;
   g.start.value=isDay?"2026-12-15":"2026-12-15T09:01";fire(g.start);
   eq("owned end not silently shifted "+isDay,g.end.value,before);
   await reject("start moved past end "+isDay,g);g.end.value="";fire(g.end);
   const r=await save(g);eq("optional end permitted after correction "+isDay,[r.endsAt,r.startsAt,r.isAllDay],[undefined,isDay?"2026-12-15":"2026-12-15T09:01:00",isDay]);
 }
 // Missing DATE and datetime-local starts must not fall back to a stale date or an unknown month.
 for(const isDay of [true,false])for(const isNew of [true,false])for(const clearEnd of [true,false]){
   const label="missing start "+[isDay,isNew,clearEnd].join("/");
   let f:any;if(isNew){f=await blank();if(isDay)toggle(f,true);}else{await seed(isDay?all:ev0);f=await editor(7);}
   const originalStart=f.start.value;
   f.start.value="";fire(f.start);if(clearEnd){f.end.value="";fire(f.end);}
   f.title.value="Retained missing start";const oldEnd=f.end.value,before=[...files.entries()],io=[writes,syncs];
   f.save.click();f.save.click();await tick();
   const err=f.m.querySelector('[role="alert"]:not([hidden])');
   eq(label+" zero physical file changes",[...files.entries()],before);
   eq(label+" no write or sync callback",[writes,syncs],io);
   eq(label+" focused required start",[doc.activeElement===f.start,f.start.getAttribute("aria-invalid"),f.start.getAttribute("aria-describedby")], [true,"true",err?.id]);
   eq(label+" actionable message",!!err&&err.textContent.includes(lang==="zh"?"开始日期":"start date"),true);
   eq(label+" unchanged fields, retryable",[modal.closed,f.start.value,f.end.value,f.title.value,f.save.disabled],[0,"",oldEnd,"Retained missing start",false]);
   f.start.value=originalStart;fire(f.start,"input");
   eq(label+" warning cleared",[err.hidden,f.start.hasAttribute("aria-invalid")],[true,false]);
   if(clearEnd){f.end.value="";fire(f.end);}
   const r=await save(f,"Recovered");
   eq(label+" corrected date writes exactly once",[writes-io[0],syncs-io[1],modal.closed],[1,1,1]);
   eq(label+" correct reloaded event",[r.title,r.startsAt.slice(0,10),r.isAllDay,(await store.loadAll()).events.length],["Recovered","2026-12-07",isDay,1]);
   if(clearEnd)eq(label+" blank end remains optional",r.endsAt,undefined);
 }
 // A recurring occurrence must not add a new override/skip when validation fails.
 await seed({...ev0,repeats:{rule:"FREQ=WEEKLY;BYDAY=MO"}});const one=await editor(14,"single");
 one.end.value="2026-12-14T08:00";fire(one.end);await reject("single occurrence",one);
 let r=(await store.loadAll()).events[0];
 eq("recurrence exception state untouched",[r.repeats,r.recurrenceOverrides??[],r.skippedDates??[]],[{rule:"FREQ=WEEKLY;BYDAY=MO"},[],[]]);
 one.m.querySelector(".ag2-btn-ghost").click();
 for(const [label,base,end,expectedRaw,expectedRead] of [
  ["all-day equality",all,"2026-12-07","2026-12-07","2026-12-07"],
  ["timed equality",{...ev0,startsAt:"2026-12-07T09:00:00"},"2026-12-07T09:00","2026-12-07T09:00:00","2026-12-07T10:00:00"],
  ["midnight next day",ev0,"2026-12-08T00:00","2026-12-08T00:00:00","2026-12-08T00:00:00"],
 ] as const){
   await seed(base);const f=await editor(7);f.end.value=end;fire(f.end);r=await save(f);
   eq(label+" accepted",modal.closed,1);
   eq(label+" raw end", [...files.values()].join("\n").includes("ends:: "+expectedRaw),true);
   eq(label+" previous reload semantics",r.endsAt,expectedRead);
 }
 // A reversed all-day interval is not pickable on Month. Open the existing event via
 // the same registered panel context (do not pretend a vanished pill can be clicked).
 const legacy={...all,endsAt:"2026-12-06"};await seed(legacy);
 let v=factory({});v.ctx.openEditor((await store.loadAll()).events[0],"2026-12-07");let lf=controls();
 r=await save(lf,"Legacy title");eq("legacy metadata-only save permitted",[...range(r),r.title],[legacy.startsAt,legacy.endsAt,"Legacy title"]);
 v.ctx.openEditor(r,"2026-12-07");lf=controls();lf.end.value="2026-12-05";fire(lf.end);
 await reject("modified legacy range not grandfathered",lf);lf.end.value="2026-12-08";fire(lf.end);r=await save(lf);
 eq("legacy can be repaired explicitly",range(r),[legacy.startsAt,"2026-12-08"]);
 const zone=process.env.TZ;
 try{
  process.env.TZ="America/New_York";
  for(const [label,start,end] of [["civil gap masks reversal","2026-03-08T03:05","2026-03-08T02:55"],
                                  ["normalization would introduce reversal","2026-03-08T02:55","2026-03-08T03:05"]]){
   const f=await blank();f.start.value=start;f.end.value=end;await reject(label,f);f.m.querySelector(".ag2-btn-ghost").click();
  }
  const f=await blank();f.start.value="2026-11-01T01:15";f.end.value="2026-11-01T01:40";r=await save(f);
  eq("autumn ambiguous local clocks keep original wall values; offset unspecified",range(r),["2026-11-01T01:15:00","2026-11-01T01:40:00"]);
 }finally{if(zone===undefined)delete process.env.TZ;else process.env.TZ=zone;}
 console.log("Editor reversed intervals: "+checks+" checks passed (registered editor, RAM note reload, invalid/no-write and correction).");
}finally{dom.window.close();}
