// Existing timed events: minute-resolution fields must not erase hidden seconds on metadata edits.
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
  open(){doc.body.append(this.modalEl);modal=this;}close(){this.modalEl.remove();}
}
const noop=()=>{}, stub={...require("./obsidian-cjs-stub.cjs"), Modal, ItemView:class{contentEl=element("div");}};
const bundle=await esbuild.build({stdin:{contents:'export {default as Plugin} from "./src/main";export {MonthlyNoteStore} from "./src/data/note-store";', resolveDir:path.resolve(import.meta.dirname,"..")},
  bundle:true,platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"});
const module:any={exports:{}};new Function("require","module","exports",bundle.outputFiles[0].text)((id:string)=>id==="obsidian"?stub:require(id),module,module.exports);
const {MonthlyNoteStore}=module.exports; let Plugin=module.exports.Plugin;
if(process.env.MYAGENDA_TEST_RUNTIME){const m={exports:{} as any};new Function("module","exports","require",require("node:fs").readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"))(m,m.exports,(id:string)=>id==="obsidian"?stub:require(id));Plugin=m.exports.default;}
const p=new Plugin();
Object.assign(p,{app:{vault:{on:noop},workspace:{onLayoutReady:noop}},loadData:async()=>({lang:"en"}),
  loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_id:string,f:Function)=>{factory=f;},addRibbonIcon:noop,
  addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop});
await p.onload();
const files=new Map<string,string>(), store=new MonthlyNoteStore({listFiles:async()=>[...files.keys()],
  readText:async(k:string)=>files.get(k)??null,ensureDir:noop,writeText:async(k:string,v:string)=>{files.set(k,v);}},"Fixture");
Object.assign(p,{notes:store,loadEvents:async()=>(await store.loadAll()).events,pendingLocalCount:()=>0,invalidate:noop,refreshPanels:noop,refreshTodayInjection:noop,syncNow:noop});
let checks=0; const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));

const ev0={id:"precision@fixture", title:"Base", startsAt:"2026-12-07T09:00:42", endsAt:"2026-12-07T10:30:57", isAllDay:false};
const repeat={...ev0, repeats:{rule:"FREQ=WEEKLY;COUNT=4"}, skippedDates:["2026-12-14T09:00:42"],
 recurrenceOverrides:[{...ev0,title:"Moved",startsAt:"2026-12-22T13:00:36",endsAt:"2026-12-22T15:30:12",recurrenceId:"2026-12-21T09:00:42"}]};
async function seed(e:any) {files.clear();await store.saveChanges([e],await store.loadAll());}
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
try {
 await seed(repeat);const before=await month();
 eq("baseline skip and moved original absent",[pills(before,7),pills(before,14),pills(before,21),pills(before,22),pills(before,28)],[["Base"],[],[],["Moved"],["Base"]]);
 const m=await editor(28);eq("minute controls on entire series from later instance",[m.start.value,m.end.value],["2026-12-07T09:00","2026-12-07T10:30"]);
 const e=await save(m), after=await month();  eq("title updated",e.title,"Renamed");eq("master precise interval survives unrelated edit",range(e),range(repeat));
 eq("RRULE/EXDATE exact",[e.repeats,e.skippedDates],[repeat.repeats,repeat.skippedDates]);eq("moved override identity exact",e.recurrenceOverrides[0].recurrenceId,repeat.recurrenceOverrides[0].recurrenceId);
 eq("moved override interval unchanged",range(e.recurrenceOverrides[0]),range(repeat.recurrenceOverrides[0]));
 eq("skip not resurrected",pills(after,14),[]);eq("no phantom at old slot of moved override",pills(after,21),[]);
 eq("only moved entry",pills(after,22),["Moved"]);eq("untouched weekly after",[pills(after,7),pills(after,28)],[["Renamed"],["Renamed"]]);
 const raw=[...files.values()].join("\n");eq("raw exact start",raw.includes("starts:: "+repeat.startsAt),true);eq("raw exact end",raw.includes("ends:: "+repeat.endsAt),true);
 for(const [start,end] of [["2026-12-07T09:00:01","2026-12-07T09:00:59"],["2026-12-07T23:59:59","2026-12-08T00:00:01"],["2026-12-07T09:00:00","2026-12-07T10:59:00"],["2026-12-07T09:00:42",undefined]]){
  await seed({...ev0,startsAt:start,endsAt:end});const f=await editor(7);const one=await save(f);eq("singleton roundtrip "+start,range(one),[start,end]);
 }
 for(const recurring of [false,true]){
  const base=recurring?repeat:ev0;await seed(base);let f=await editor(7);f.start.value="2026-12-07T09:02";fire(f.start);let r=await save(f);eq("deliberate start uses input; other endpoint retains seconds "+recurring,range(r),["2026-12-07T09:02:00",base.endsAt]);
  await seed(base);f=await editor(7);f.end.value="2026-12-07T11:04";fire(f.end);r=await save(f);eq("deliberate end uses input; other endpoint retains seconds "+recurring,range(r),[base.startsAt,"2026-12-07T11:04:00"]);
  await seed(base);f=await editor(7);f.end.value="";fire(f.end);r=await save(f);eq("cleared end remains absent "+recurring,range(r),[base.startsAt,undefined]);
  await seed(base);f=await editor(7);f.start.value="2026-12-08T09:00";f.end.value="2026-12-08T10:30";r=await save(f);eq("date-only edit is also a deliberate change "+recurring,range(r),["2026-12-08T09:00:00","2026-12-08T10:30:00"]);
 }
 await seed(ev0);let f=await editor(7);const cb=f.m.querySelector("input[type=checkbox]");cb.checked=true;fire(cb);f.end.value="2026-12-08";const day=await save(f);eq("switch to all-day", [day.isAllDay,...range(day)],[true,"2026-12-07","2026-12-08"]);
 f=await editor(7);const cb2=f.m.querySelector("input[type=checkbox]");cb2.checked=false;fire(cb2);f.start.value="2026-12-07T10:03";f.end.value="2026-12-07T11:04";const tm=await save(f);eq("all-day to timed uses actual entered clocks",[tm.isAllDay,...range(tm)],[false,"2026-12-07T10:03:00","2026-12-07T11:04:00"]);
 await seed(ev0);f=await editor(7);const rt=f.m.querySelector("input[type=checkbox]");rt.checked=true;fire(rt);rt.checked=false;fire(rt);eq("temporary all-day toggle restores the shown timed values",[f.start.value,f.end.value],[ev0.startsAt.slice(0,16),ev0.endsAt.slice(0,16)]);
 eq("unchanged final timed endpoints keep seconds after toggle",range(await save(f)),range(ev0));
 await seed({...ev0,isAllDay:true,startsAt:"2026-12-07",endsAt:"2026-12-10"});f=await editor(7);const all=await save(f);eq("all-day title edit remains all-day",[all.isAllDay,...range(all)],[true,"2026-12-07","2026-12-10"]);
 await seed(repeat);const sf=await editor(28,"single");const se=await save(sf,"Single");eq("single occurrence master unchanged",range(se),range(repeat));
 const single=se.recurrenceOverrides.find((o:any)=>o.recurrenceId==="2026-12-28T09:00:42");eq("single still preserves precision",range(single),["2026-12-28T09:00:42","2026-12-28T10:30:57"]);
 console.log("Existing timed editor precision: "+checks+" checks passed (registered Month/series/single/singleton -> save -> reread and rerender).");
} finally {dom.window.close();}
