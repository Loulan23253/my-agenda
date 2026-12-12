// Registered panel -> native month DnD handlers -> actual plugin callback -> in-memory monthly note.
// DOM geometry is synthetic; this is not a native-device or desktop UI test.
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
const notices:string[]=[]; const noop=()=>{}, stub={...require("./obsidian-cjs-stub.cjs"), Modal, Notice:class{constructor(s:string){notices.push(s)}}, ItemView:class{contentEl=element("div");}};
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
const base={id:"series@test",title:"Original",startsAt:"2026-12-07",endsAt:"2026-12-10",isAllDay:true,repeats:{rule:"FREQ=WEEKLY;COUNT=4"}};
async function seed(ev:any) {files.clear();await store.saveChanges([ev],await store.loadAll());}
async function month(ev:any,anchor:string){
 await seed(ev); const v=factory({});v.tab="month";v.anchor=new Date(anchor+"T12:00:00");
 await v.buildResults(v.contentEl.createDiv());const cells=[...v.contentEl.querySelectorAll(".ag2-monthcell")];
 // Each rendered cell has a concrete civil date, including neighbouring months.
 const first=cells.findIndex((c:any)=>!c.classList.contains("is-other")&&c.querySelector(".ag2-monthday").textContent==="1");
 const day=(s:string)=>cells[first+Math.round((Date.parse(s)-Date.parse(anchor.slice(0,7)+"-01"))/86400000)];
 return {day};
}
async function drag(m:any,from:string,to:string,title="Original",choose?:"single"|"series",legacyKey?:string) {
 const pill=[...m.day(from).querySelectorAll(".ag2-monthpill")].find((p:any)=>p.textContent===title);
 assert.ok(pill,"drag source missing: "+from+" "+title);
 const values=new Map(); const dataTransfer={setData:(k:string,v:string)=>values.set(k,v),getData:(k:string)=>values.get(k)||"",get types(){return [...values.keys()]}};
 function emit(target:any,type:string){const e=new w.Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,"dataTransfer",{value:dataTransfer});target.dispatchEvent(e);}
 modal=undefined;notices.length=0;
 emit(pill,"dragstart");
 if(legacyKey) dataTransfer.setData("application/x-ag2-occ",legacyKey);
 emit(m.day(to),"dragover");emit(m.day(to),"drop");emit(pill,"dragend");await tick();
 if(choose && modal?.contentEl?.querySelector(".ag2-choice")){modal.contentEl.querySelectorAll(".ag2-choice")[choose==="single"?1:0].click();await tick();}
 return (await store.loadAll()).events;
}
async function blocked(ev:any,anchor:string,at:string,to:string,title?:string){
 const m=await month(ev,anchor);const before=[...files];
 await drag(m,at,to,title);
 eq("No range chooser "+at+" "+title,modal,undefined);
 eq("Actionable notice "+at,notices.length===1&&notices[0].includes("Only this occurrence"),true);
 eq("Identical stored note(s) "+at,[...files],before);
}
try{
 for(const at of ["2026-12-07","2026-12-08","2026-12-09","2026-12-15"]) await blocked(base,"2026-12-08",at,"2026-12-11");
 await blocked({...base,startsAt:"2026-11-30",endsAt:"2026-12-03"},"2026-12-01","2026-12-01","2026-12-04");
 await blocked({...base,startsAt:"2026-12-30",endsAt:"2027-01-02"},"2027-01-03","2027-01-01","2027-01-05");
 await blocked({...base,startsAt:"2026-03-07",endsAt:"2026-03-10"},"2026-03-07","2026-03-08","2026-03-13");
 await blocked({...base,startsAt:"2026-10-31",endsAt:"2026-11-03"},"2026-11-01","2026-11-01","2026-11-04");
 const mixed={...base,recurrenceOverrides:[{id:base.id,title:"Short override",startsAt:"2026-12-08",endsAt:"2026-12-09",isAllDay:true,recurrenceId:"2026-12-14"}]};
 await blocked(mixed,"2026-12-08","2026-12-08","2026-12-11","Original");
 const mixPanel=await month(mixed,"2026-12-08");
 const mixAfter=(await drag(mixPanel,"2026-12-08","2026-12-11","Short override"))[0];
 eq("Only the one-day override moved despite same UID/visible start",
  mixAfter.recurrenceOverrides.map((e:any)=>[e.recurrenceId,e.startsAt,e.endsAt]),[["2026-12-14","2026-12-11","2026-12-12"]]);
 eq("Master not excluded",mixAfter.skippedDates,undefined);
 const legacy=await month(mixed,"2026-12-08");const snapshot=[...files];
 await drag(legacy,"2026-12-08","2026-12-11","Original",undefined,base.id+"|2026-12-08");
 eq("Ambiguous older payload cannot choose an arbitrary lookalike",[...files],snapshot);
 const longOverride={...base,endsAt:"2026-12-08",recurrenceOverrides:[{id:base.id,title:"Extended",startsAt:"2026-12-09",endsAt:"2026-12-12",isAllDay:true,recurrenceId:"2026-12-14"}]};
 await blocked(longOverride,"2026-12-08","2026-12-09","2026-12-15","Extended");
 await blocked(longOverride,"2026-12-08","2026-12-10","2026-12-15","Extended");
 const m=await month(base,"2026-12-08");const before=[...files]; await drag(m,"2026-12-08","2026-12-08");
 eq("Same date remains no-op",[[...files],notices.length],[before,0]);
 const clicked=m.day("2026-12-08").querySelector(".ag2-monthpill");clicked.click();await tick();
 modal.contentEl.querySelectorAll(".ag2-choice")[1].click();await tick();
 eq("Refusal does not disable correct single editor",
  [...modal.contentEl.querySelectorAll('input[type="date"]')].map((i:any)=>i.value),["2026-12-07","2026-12-10"]);
 eq("Click alone never writes",[...files],before);
 for(const end of [undefined,"2026-12-08"]){
  const view=await month({...base,endsAt:end},"2026-12-07");const result=await drag(view,"2026-12-07","2026-12-11","Original","single");
  eq("Allowed normal recurring shift: "+end,result.find((e:any)=>e.id===base.id).skippedDates,["2026-12-07"]);
  const extra=result.find((e:any)=>e.id!==base.id);
  eq("Moved correct range, optional end preserved",[extra.startsAt,extra.endsAt],["2026-12-11",end?"2026-12-12":undefined]);
 }
 const standalone=await month({...base,repeats:undefined},"2026-12-07");
 const one=(await drag(standalone,"2026-12-08","2026-12-11"))[0];
 eq("Standalone multi-day move still shifts full interval",[one.startsAt,one.endsAt],["2026-12-10","2026-12-13"]);
 const series=await month({...base,endsAt:"2026-12-08"},"2026-12-07");
 const group=(await drag(series,"2026-12-07","2026-12-11","Original","series"))[0];
 eq("One-day whole-series shift still available",[group.startsAt,group.endsAt],["2026-12-11","2026-12-12"]);
 console.log("Month recurring all-day drag: "+checks+" checks passed (registered Month, real drag/drop, RAM Markdown)");
}finally{dom.window.close();}
