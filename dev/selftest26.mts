// Exercise the installed Month view, All-day switch, Save, real note store and rendered dates. All IO is synthetic.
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
const vault={on:noop,getAbstractFileByPath:()=>undefined,
 createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,v:string)=>{if(files.has(k))throw new Error("exists");files.set(k,v);},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,list:async()=>({files:[...files.keys()]}),
 process:async(k:string,edit:(v:string)=>string)=>{const next=edit(files.get(k)!);files.set(k,next);}}};
const p=new Plugin();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},loadData:async()=>({lang:"en",folder:"Fixture"}),
 loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_id:string,f:Function)=>{factory=f;},addRibbonIcon:noop,
 addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,recordMonthActivity:noop});
await p.onload();
const store=p.notes;
Object.assign(p,{loadEvents:async()=>(await store.loadAll()).events,pendingLocalCount:()=>0,invalidate:noop,refreshPanels:noop,
 refreshTodayInjection:noop,syncNow:noop});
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

const toggle=(f:any,on:boolean)=>{ const el=f.m.querySelector(".ag2-switch");el.checked=on;fire(el); };

const characterize=process.env.MYAGENDA_CHARACTERIZE==="1" && !!process.env.MYAGENDA_TEST_RUNTIME;
const examples=[
 ["same-day","2026-12-07T09:00:00","2026-12-07T10:00:00","2026-12-08"],
 ["overnight","2026-12-07T23:00:00","2026-12-08T01:00:00","2026-12-09"],
 ["exact midnight","2026-12-07T23:00:00","2026-12-08T00:00:00","2026-12-08"],
 ["hidden seconds after midnight","2026-12-07T23:59:59","2026-12-08T00:00:01","2026-12-09"],
 ["same minute","2026-12-07T00:00:01","2026-12-07T00:00:59","2026-12-08"],
 ["month/year","2026-12-30T16:00:00","2026-12-31T00:10:00","2027-01-01"],
 ["leap day","2028-02-28T16:00:00","2028-02-29T11:00:00","2028-03-01"],
 ["spring DST","2026-03-07T23:30:00","2026-03-08T22:30:00","2026-03-09"],
 ["autumn DST","2026-11-01T00:15:00","2026-11-01T23:55:00","2026-11-02"],
];
try {
 for (const [label,start,end,exclusive] of examples){
  const day=start.slice(0,10), n=Number(day.slice(8));
  await seed({...ev0,startsAt:start,endsAt:end});const f=await editor(n,"series",day);
  toggle(f,true);const shown=[f.start.value,f.end.value];const r=await save(f);
  const m=await month(day), evidence={label,start,end,shown,saved:range(r),days:[7,8,9].filter(d=>pills(m,d).length)};
  if(characterize){console.log(JSON.stringify(evidence));continue;}
  eq(label+" visible date controls",shown,[day,exclusive]);eq(label+" saved exclusive interval",range(r),[day,exclusive]);
  eq(label+" persisted kind/UID/title",[r.isAllDay,r.id,r.title],[true,ev0.id,"Renamed"]);
  const raw=[...files.values()].join("\n");eq(label+" raw end",raw.includes("ends:: "+exclusive),true);
  if(label==="overnight" || label==="hidden seconds after midnight")eq(label+" both occupied days and not next",evidence.days,[7,8]);
  if(label==="exact midnight" || label==="same-day")eq(label+" one day only",evidence.days,[7]);
 }
 if(!characterize){
  const base={...ev0,startsAt:"2026-12-07T23:00:42",endsAt:"2026-12-08T00:00:15"};
  await seed(base);let f=await editor(7);toggle(f,true);toggle(f,false);toggle(f,true);toggle(f,false);
  eq("toggles preserve original interval and seconds",range(await save(f)),range(base));
  await seed(base);f=await editor(7);f.end.value="2026-12-09T00:00";toggle(f,true);
  eq("changed endpoint no stale seconds",range(await save(f)),["2026-12-07","2026-12-09"]);
  await seed(base);f=await editor(7);toggle(f,true);f.end.value="2026-12-11";fire(f.end);
  eq("manually edited exclusive end wins",range(await save(f)),["2026-12-07","2026-12-11"]);
  await seed({...ev0,endsAt:undefined});f=await editor(7);toggle(f,true);
  eq("absent end is not invented",range(await save(f)),["2026-12-07",undefined]);
  const ad={...ev0,isAllDay:true,startsAt:"2026-12-07",endsAt:"2026-12-11"};await seed(ad);f=await editor(7);
  toggle(f,false);toggle(f,true);eq("original all-day range retained",range(await save(f)),range(ad));
  await seed(base);const original=[...files.entries()];f=await editor(7);toggle(f,true);
  f.m.querySelector(".ag2-btn-ghost").click();await tick();eq("cancel zero note changes",[...files.entries()],original);
  files.clear();dirs.clear();cell(await month(),7).click();await tick();
  const m=modal.contentEl,[start,end]=m.querySelectorAll("input[type=datetime-local]");
  f={m,start,end,title:m.querySelector(".ag2-f-title"),save:m.querySelector(".ag2-btn-primary")};toggle(f,true);
  eq("new default event occupies one civil day",range(await save(f)),["2026-12-07","2026-12-08"]);
  console.log("Timed to all-day civil intervals: "+checks+" checks passed (Month editor, RAM note reload and rerender).");
 }
}finally{dom.window.close();}
