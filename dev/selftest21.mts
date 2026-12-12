// Registered panel -> real day-fragment click -> scope choice -> editor -> in-memory monthly note.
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
const base={id:"series@test",title:"Original",startsAt:"2026-12-07",endsAt:"2026-12-10",isAllDay:true,repeats:{rule:"FREQ=WEEKLY;COUNT=4"}};
async function seed(ev:any) {files.clear();await store.saveChanges([ev],await store.loadAll());}
async function click(ev:any,tab:string,day:string,index=0,scope="single") {
 await seed(ev);
 const v=factory({}); v.tab=tab;v.anchor=new Date(day+"T12:00:00");v.ctx.today=()=>new Date(day+"T12:00:00");
 await v.buildResults(v.contentEl.createDiv());let el;
 if(tab==="month"){const cell=[...v.contentEl.querySelectorAll(".ag2-monthcell:not(.is-other)")].find((c:any)=>c.querySelector(".ag2-monthday").textContent===String(Number(day.slice(-2))));
 el=cell.querySelectorAll(".ag2-monthpill")[index];}
 else if(tab==="agenda"){el=v.contentEl.querySelector(".ag2-daygroup").querySelectorAll(".ag2-event-row")[index];}
 else{const blocks=[...v.contentEl.querySelectorAll(".ag2-grid-block")];el=blocks[index];}
 assert.ok(el,"visible slice click "+tab+" "+day);modal=undefined;el.click();await tick();
 if(modal?.contentEl.querySelector(".ag2-choice")){modal.contentEl.querySelectorAll(".ag2-choice")[scope==="single"?1:0].click();await tick();}
 assert.ok(modal.contentEl.querySelector(".ag2-f-title"),"editor opened");return modal.contentEl;
}
async function saveRename(m:any,title:string){m.querySelector(".ag2-f-title").value=title;m.querySelector(".ag2-btn-primary").click();await tick();return (await store.loadAll()).events[0];}
function fields(m:any){return [...m.querySelectorAll('input[type="date"],input[type="datetime-local"]')].map((i:any)=>i.value);}
const timed={...base,isAllDay:false,startsAt:"2026-12-07T23:15:37",endsAt:"2026-12-08T01:45:42"};
async function assertSingle(ev:any,tab:string,day:string,start:string,end?:string,index=0){
 const label=[tab,day,index,ev.startsAt].join(" / ");const m=await click(ev,tab,day,index);
 eq(label+" editor wall clock/date",fields(m),[start.slice(0,16),end?.slice(0,16)??""]);
 const reread=await saveRename(m,"Changed one");eq(label+" series", [reread.id,reread.title,reread.startsAt,reread.endsAt,reread.repeats.rule],
   [ev.id,ev.title,ev.startsAt,ev.endsAt,ev.repeats.rule]);
 eq(label+" one exception",reread.recurrenceOverrides.length,1);const o=reread.recurrenceOverrides[0];
 eq(label+" stored override",[o.id,o.recurrenceId,o.startsAt,o.endsAt,o.title],[ev.id,start,start,end,"Changed one"]);
}
try {
 // Click a later recurrence (not the master), on its first, middle, and last visible day.
 for(const tab of ["month","agenda"]){for(const day of ["14","15","16"]){
  await assertSingle(base,tab,"2026-12-"+day,"2026-12-14","2026-12-17");
 }}
 for(const tab of ["month","agenda","day","week"]){
  await assertSingle(timed,tab,"2026-12-14","2026-12-14T23:15:37","2026-12-15T01:45:42");
  await assertSingle(timed,tab,"2026-12-15","2026-12-14T23:15:37","2026-12-15T01:45:42",tab==="week"?1:0);
 }
 await assertSingle({...base,endsAt:undefined},"month","2026-12-14","2026-12-14");
 const over={...base,startsAt:"2026-12-05",endsAt:"2026-12-08",repeats:{rule:"FREQ=DAILY;COUNT=4"}};
 for (const [n,st,en] of [[0,"2026-12-05","2026-12-08"],[1,"2026-12-06","2026-12-09"],[2,"2026-12-07","2026-12-10"]] as const)
   await assertSingle(over,"month","2026-12-07",st,en,n);
 const moved={...base,recurrenceOverrides:[{id:base.id,title:"Moved",recurrenceId:"2026-12-14",startsAt:"2026-12-17",endsAt:"2026-12-20",isAllDay:true}]};
 const movedForm=await click(moved,"month","2026-12-18");
 eq("moved override full range",fields(movedForm),["2026-12-17","2026-12-20"]);
 const next=(await saveRename(movedForm,"Changed moved")).recurrenceOverrides;
 eq("update original exception, never add displayed-day override",next.map((e:any)=>[e.recurrenceId,e.startsAt,e.endsAt]),[["2026-12-14","2026-12-17","2026-12-20"]]);
 const entire=await click(base,"month","2026-12-15",0,"series");eq("whole series remains original master",fields(entire),["2026-12-07","2026-12-10"]);
 const whole=await saveRename(entire,"Whole series");eq("whole series no override",[whole.title,whole.recurrenceOverrides?.length??0],["Whole series",0]);
 const one=await click({...base,repeats:undefined},"month","2026-12-08");eq("one-off keeps entire interval",fields(one),["2026-12-07","2026-12-10"]);
 const newTime=await click(timed,"month","2026-12-15");
 newTime.querySelectorAll('input[type="datetime-local"]')[1].value="2026-12-15T02:25";
 const changed=(await saveRename(newTime,"Changed end")).recurrenceOverrides[0];
 eq("minute edit applies to only the edited endpoint",[changed.recurrenceId,changed.startsAt,changed.endsAt],["2026-12-14T23:15:37","2026-12-14T23:15:37","2026-12-15T02:25:00"]);
 console.log("Single-occasion editor: "+checks+" checks passed (panel row/pill/block, scope, RAM note)");
} finally {dom.window.close();}
