// Draft recurrence: real registered Month empty-cell click -> editor -> save/reparse synthetic monthly note.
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
async function openNew(day="2026-12-07"){
 files.clear(); const v=factory({});v.tab="month";v.anchor=new Date(day+"T12:00:00");
 await v.buildResults(v.contentEl.createDiv());
 const c=[...v.contentEl.querySelectorAll(".ag2-monthcell:not(.is-other)")].find((c:any)=>c.querySelector(".ag2-monthday").textContent===String(Number(day.slice(8))));
 c.click(); await tick(); return form();
}
const fire=(el:any,name="change")=>el.dispatchEvent(new w.Event(name,{bubbles:true}));
function form(){
 const m=modal.contentEl;
 const dt=m.querySelectorAll('input[type="date"],input[type="datetime-local"]');
 return {m,start:dt[0],end:dt[1],repeat:m.querySelector("select"), custom:m.querySelector('input[placeholder="FREQ=WEEKLY"]'),all:m.querySelector('[type=checkbox]')};
}
function setDate(f:any,day:string,event="change"){
 f.start.value=f.all.checked?day:day+"T09:00"; f.end.value=f.all.checked?day:day+"T10:00";
 if(event) fire(f.start,event);
}
function pick(f:any,key:string){f.repeat.value=key;fire(f.repeat);}
async function save(f:any,title="fixture"){f.m.querySelector(".ag2-f-title").value=title;f.m.querySelector(".ag2-btn-primary").click();await tick();return (await store.loadAll()).events;}
async function read(f:any){return (await save(f))[0];}
async function openExisting(rule:string,all=false){
 files.clear();const ev={id:"fixture@local",title:"Existing",startsAt:"2026-12-07"+(all?"":"T09:00:00"),endsAt:(all?"2026-12-08":"2026-12-07T10:00:00"),isAllDay:all,repeats:{rule}};
 await store.saveChanges([ev],await store.loadAll());const v=factory({});v.ctx.openEditor((await store.loadAll()).events[0],"2026-12-07");return form();
}
const wk=(w:string)=>"FREQ=WEEKLY;BYDAY="+w,bw=(w:string)=>"FREQ=WEEKLY;INTERVAL=2;BYDAY="+w;
try {
 for(const [key,fn] of [["weekly",wk],["biweekly",bw]] as const){
  for(const all of [false,true]){
   for(const before of [false,true]){
    const f=await openNew();if(all){f.all.checked=true;fire(f.all);}
    if(before)pick(f,key);setDate(f,"2026-12-09");if(!before)pick(f,key);
    eq("resolved form "+[key,all,before],f.custom.value,fn("WE"));
    const e=await read(f);eq("stored "+[key,all,before],[e.startsAt,e.repeats.rule],["2026-12-09"+(all?"":"T09:00:00"),fn("WE")]);
   }
  }
  const f=await openNew();pick(f,key);setDate(f,"2026-12-06","");eq("save even if change not yet delivered "+key,(await read(f)).repeats.rule,fn("SU"));
  const rev=await openNew();pick(rev,key);setDate(rev,"2027-01-01","input");eq("cross year input",rev.custom.value,fn("FR"));setDate(rev,"2026-11-28");eq("reverse month",(await read(rev)).repeats.rule,fn("SA"));
 }
 const unchanged=await openNew();pick(unchanged,"weekly");eq("unchanged default",(await read(unchanged)).repeats.rule,wk("MO"));
 const toggle=await openNew();pick(toggle,"weekly");setDate(toggle,"2026-12-09");pick(toggle,"daily");setDate(toggle,"2026-12-11");pick(toggle,"biweekly");eq("reenter new preset",(await read(toggle)).repeats.rule,bw("FR"));
 for(const [key,want] of [["none",undefined],["daily","FREQ=DAILY"],["monthly","FREQ=MONTHLY"],["yearly","FREQ=YEARLY"]] as const){
  const f=await openNew();pick(f,"biweekly");pick(f,key);setDate(f,"2026-12-09");eq("leave linked preset "+key,(await read(f)).repeats?.rule,want);
 }
 const changed=await openNew();pick(changed,"weekly");setDate(changed,"2026-12-10","");pick(changed,"custom");eq("switch raw before final date change event",changed.custom.value,wk("TH"));setDate(changed,"2026-12-11");eq("custom no longer tracks date",(await read(changed)).repeats.rule,wk("TH"));
 for(const rule of [wk("MO"),"FREQ=WEEKLY;BYDAY=MO,TH;COUNT=9","FREQ=WEEKLY;INTERVAL=3;BYDAY=FR;WKST=SU"]){
  const f=await openNew();pick(f,"custom");f.custom.value=rule;fire(f.custom,"input");setDate(f,"2026-12-09");eq("entered RRULE not overridden "+rule,(await read(f)).repeats.rule,rule);
 }
 for(const [rule,mode,all] of [[wk("MO"),"weekly",false],[wk("MO"),"weekly",true],[bw("MO"),"biweekly",false],[wk("TU"),"custom",false],["FREQ=WEEKLY;BYDAY=MO,FR;COUNT=6","custom",false],["FREQ=MONTHLY;BYDAY=-1FR","custom",true]] as const){
  const f=await openExisting(rule,all);eq("pre-existing correctly recognized "+rule,f.repeat.value,mode);
  setDate(f,"2026-12-09");const e=await read(f);eq("pre-existing not silently rewritten "+rule,e.repeats.rule,rule);
 }
 const fresh=await openExisting(wk("MO"));setDate(fresh,"2026-12-09");pick(fresh,"biweekly");setDate(fresh,"2026-12-10");eq("deliberate replacement",(await read(fresh)).repeats.rule,bw("TH"));
 for(const all of [false,true]){
  const f=await openNew();if(all){f.all.checked=true;fire(f.all);}
  f.start.value="";fire(f.start,"input");pick(f,"weekly");eq("no fabricated BYDAY",f.custom.value,"");
  const empty=await save(f,"keep my draft");eq("blank start no event",empty.length,0);eq("kept draft",f.m.querySelector(".ag2-f-title").value,"keep my draft");
  eq("visible actionable error",f.m.querySelector('[role=alert]:not([hidden])')?.textContent.includes("start date"),true);
  setDate(f,"2028-02-29");eq("clear error on correction",f.m.querySelector('[role=alert]:not([hidden])'),null);
  eq("leap-date correction",(await read(f)).repeats.rule,wk("TU"));
 }
 const k=await openNew();pick(k,"weekly");setDate(k,"2026-03-08");eq("spring change day",(await read(k)).repeats.rule,wk("SU"));
 const k2=await openNew();k2.all.checked=true;fire(k2.all);pick(k2,"biweekly");setDate(k2,"2026-11-01");k2.all.checked=false;fire(k2.all);eq("fall-back and all-day/timed switch",(await read(k2)).repeats.rule,bw("SU"));
 console.log("Draft weekday: "+checks+" checks passed (registered view, preset/custom/date controls, synthetic monthly persistence)");
} finally {dom.window.close();}
