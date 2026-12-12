// The registered Month editor and the runtime’s real note store + VaultFileIO, isolated behind an in-memory adapter.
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
const files=new Map<string,string>(), dirs=new Set<string>();
const counts={writes:0,attempts:0,sync:0,refresh:0};
let waitIO:Promise<void>|undefined,failBefore=false,failAfter=false;
async function ioGate(){counts.attempts++; if(waitIO)await waitIO; if(failBefore)throw new Error("fixture I/O refused");}
const vault={on:noop,getAbstractFileByPath:()=>undefined,
 createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,v:string)=>{await ioGate(); if(files.has(k))throw new Error("exists");files.set(k,v);counts.writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,list:async()=>({files:[...files.keys()]}),
 process:async(k:string,edit:(v:string)=>string)=>{await ioGate();const next=edit(files.get(k)!);files.set(k,next);counts.writes++;}}};
const p=new Plugin();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},loadData:async()=>({lang:"en",folder:"Fixture"}),
 loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_id:string,f:Function)=>{factory=f;},addRibbonIcon:noop,
 addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,recordMonthActivity:noop});
await p.onload();
const store=p.notes;
Object.assign(p,{loadEvents:async()=>(await store.loadAll()).events,pendingLocalCount:()=>0,invalidate:noop,refreshPanels:noop,
 refreshTodayInjection:async()=>{counts.refresh++;if(failAfter)throw new Error("fixture post-write refresh refused");},syncNow:()=>{counts.sync++;}});
let checks=0; const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
const rejected:any[]=[];const onRejected=(e:unknown)=>rejected.push(e);process.on("unhandledRejection",onRejected);
const one={id:"stable@fixture",title:"Base",startsAt:"2026-12-07T09:00:42",endsAt:"2026-12-07T10:00:57",isAllDay:false};
const series={...one,repeats:{rule:"FREQ=WEEKLY;COUNT=4"},skippedDates:["2026-12-14T09:00:42"]};
async function seed(kind:string){
 files.clear();dirs.clear();waitIO=undefined;failBefore=false;failAfter=false;
 if(kind!=="new")await store.saveChanges([kind==="plain"?one:series],await store.loadAll());
 Object.assign(counts,{writes:0,attempts:0,sync:0,refresh:0});rejected.length=0;
}
async function editor(kind:string) {
 const v=factory({});v.tab="month";v.anchor=new Date("2026-12-07T12:00:00");v.ctx.today=()=>v.anchor;
 await v.buildResults(v.contentEl.createDiv());const d=kind==="override"?"21":"7";
 const c=[...v.contentEl.querySelectorAll(".ag2-monthcell:not(.is-other)")].find((n:any)=>n.querySelector(".ag2-monthday").textContent===d);
 (kind==="new"?c:c.querySelector(".ag2-monthpill")).click();await tick();
 if(modal?.contentEl.querySelector(".ag2-choice")){modal.contentEl.querySelectorAll(".ag2-choice")[kind==="override"?1:0].click();await tick();}
 const m=modal.contentEl;return {modal,m,title:m.querySelector(".ag2-f-title"),save:m.querySelector(".ag2-btn-primary")};
}
const baseline=process.env.MYAGENDA_CHARACTERIZE==="1" && !!process.env.MYAGENDA_TEST_RUNTIME;
function startGate(){let done!:()=>void;waitIO=new Promise<void>(r=>{done=r;});return done;}
try {
 for(const kind of ["new","plain","series","override"]){
  await seed(kind);const f=await editor(kind);f.title.value="Edited";
  const done=startGate();f.save.click();f.save.click();
  if(!baseline){
    f.save.dispatchEvent(new w.Event("click",{bubbles:true})); // bypass native disabled-button suppression
    eq(kind+" synchronous accessibility state",f.m.getAttribute("aria-busy"),"true");
    eq(kind+" whole draft guarded",[...f.m.querySelectorAll("input,select,button")].every((x:any)=>x.disabled),true);
    eq(kind+" notes locked",f.m.querySelector('[role=textbox]').getAttribute("contenteditable"),"false");
    eq(kind+" feedback while pending",f.save.textContent,"Saving…");
    f.m.querySelector(".ag2-btn-ghost").dispatchEvent(new w.Event("click",{bubbles:true}));
    eq(kind+" no footer close while pending",f.modal.closed,0);
  }
  await tick();const during=counts.attempts;
  done();await tick();await tick();
  const read=await store.loadAll();const evidence={kind,during,writes:counts.writes,sync:counts.sync,closes:f.modal.closed,unhandled:rejected.length,duplicates:read.duplicates,rows:read.events.length};
  if(baseline){console.log(JSON.stringify(evidence));continue;}
  eq(kind+" one pending IO attempt",during,1);eq(kind+" one mutation",counts.writes,1);
  eq(kind+" one sync request",counts.sync,1);eq(kind+" one close",f.modal.closed,1);
  f.save.dispatchEvent(new w.Event("click",{bubbles:true}));await tick();eq(kind+" detached duplicate ignored",counts.attempts,1);
  eq(kind+" no unhandled rejection",rejected.length,0);
  eq(kind+" one logical event",[read.events.length,read.duplicates],[1,0]);
  const e=read.events[0];eq(kind+" title",kind==="override"?e.recurrenceOverrides[0].title:e.title,"Edited");
  if(kind==="override")eq("one override with exact identity",e.recurrenceOverrides.map((x:any)=>x.recurrenceId),["2026-12-21T09:00:42"]);
  if(kind==="series" || kind==="override")eq(kind+" master RRULE and skip unchanged",[e.repeats,e.skippedDates],[series.repeats,series.skippedDates]);
 }
 for(const after of [false,true]){
  await seed("new");const f=await editor("new");f.title.value="Retained draft";
  failAfter=after;failBefore=!after;f.save.click();await tick();await tick();
  const pre=(await store.loadAll()).events;const evidence={after,rows:pre.length,unhandled:rejected.length,closed:f.modal.closed,visibleError:[...f.m.querySelectorAll('[role=alert]')].some((n:any)=>!n.hidden&&!!n.textContent)};
  if(baseline){console.log(JSON.stringify(evidence));f.modal.close();continue;}
  eq("failure before/after write "+after,evidence,{after,rows:after?1:0,unhandled:0,closed:0,visibleError:true});
  eq("draft retained "+after,f.title.value,"Retained draft");
  eq("manual retry enabled "+after,f.save.disabled,false);
  eq("unlocked notes "+after,f.m.querySelector('[role=textbox]').getAttribute("contenteditable"),"plaintext-only");
  eq("field & footer usable "+after,[...f.m.querySelectorAll("input,select,button")].some((x:any)=>x.disabled),false);
  eq("failure does not imply rollback "+after,f.m.querySelector(".ag2-editor-save-feedback").textContent,
    "Save could not be confirmed. Check whether the event was written before retrying.");
  eq("busy state cleared "+after,f.m.hasAttribute("aria-busy"),false);
  eq("focus ready for manual retry "+after,doc.activeElement,f.save);
  failBefore=failAfter=false;f.save.click();await tick();await tick();const read=await store.loadAll();
  eq("retry once "+after,[read.events.length,read.duplicates,read.events[0].title,f.modal.closed,counts.sync],[1,0,"Retained draft",1,1]);
  if(after)eq("post-write retry stable ID",read.events[0].id,pre[0].id);
 }
 if(!baseline){
  // Explicit host dismissal cannot undo a write and must not close another editor.
  for(const fail of [false,true]){
    await seed("new");notices.length=0;const a=await editor("new");a.title.value="First";
    const done=startGate();a.save.click();await tick();a.modal.close();
    const b=await editor("new");b.title.value="Separate draft";failBefore=fail;
    done();await tick();await tick();
    eq("dismissed first editor not closed a second time "+fail,a.modal.closed,1);
    eq("second modal unaffected "+fail,[b.modal.closed,b.title.value,b.save.disabled],[0,"Separate draft",false]);
    eq("detached failure handled "+fail,rejected.length,0);
    eq("completion/failure does not imply cancellation "+fail,(await store.loadAll()).events.length,fail?0:1);
    eq("detached unconfirmed notice only on failure "+fail,notices.some(x=>x.includes("Save could not be confirmed")),fail);
    b.modal.close();
  }
 }
 if(!baseline)console.log("Ordinary editor single-flight: "+checks+" checks passed.");
}finally{process.off("unhandledRejection",onRejected);dom.window.close();}
