// Registered Month editor, all-day start changes, Save and note reload; all data and IO synthetic.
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


const characterize=process.env.MYAGENDA_CHARACTERIZE==="1" && !!process.env.MYAGENDA_TEST_RUNTIME;
const cases=[
  ["ordinary","2026-12-08","2026-12-09"],["year rollover","2026-12-31","2027-01-01"],
  ["leap eve","2028-02-28","2028-02-29"],["leap day","2028-02-29","2028-03-01"],
  ["common February","2027-02-28","2027-03-01"],["spring shift","2026-03-08","2026-03-09"],
  ["autumn shift","2026-11-01","2026-11-02"],
];
const base={...ev0,isAllDay:true,startsAt:"2026-12-07",endsAt:undefined};
try {
  for(const [label,startDay,exclusive] of cases){
    await seed(base);const f=await editor(7);eq(label+" original end absent",f.end.value,"");
    f.start.value=startDay;fire(f.start);const shown=f.end.value;
    const r=await save(f);const raw=[...files.values()].join("\n");
    if(characterize){console.log(JSON.stringify({label,tz:process.env.TZ,changed:startDay,shown,saved:range(r),rawEnd:raw.split("\n").find(s=>s.includes("ends::"))}));continue;}
    eq(label+" visible exclusive end",shown,exclusive);eq(label+" reload",range(r),[startDay,exclusive]);
    eq(label+" preserved UID/type/count",[r.id,r.isAllDay,(await store.loadAll()).events.length],[base.id,true,1]);
    eq(label+" serialized end",raw.includes("ends:: "+exclusive),true);
    eq(label+" renders on start",pills(await month(startDay),Number(startDay.slice(8))),["Renamed"]);
    eq(label+" excludes end",pills(await month(exclusive),Number(exclusive.slice(8))),[]);
  }
  if(!characterize){
    await seed({...base,endsAt:"2026-12-11"});let f=await editor(7);f.start.value="2026-12-08";fire(f.start);
    eq("existing end retained",range(await save(f)),["2026-12-08","2026-12-11"]);
    await seed(base);f=await editor(7);eq("no change does not invent end",range(await save(f)),["2026-12-07",undefined]);
    await seed(base);f=await editor(7);f.start.value="2026-12-08";fire(f.start);f.end.value="";fire(f.end);
    eq("user may intentionally clear proposed end",range(await save(f)),["2026-12-08",undefined]);
    await seed(base);f=await editor(7);f.start.value="2026-12-08";fire(f.start);f.end.value="2026-12-14";fire(f.end);
    eq("explicit override of proposal",range(await save(f)),["2026-12-08","2026-12-14"]);
    await seed(base);f=await editor(7);const before=[...files.entries()];f.start.value="2026-12-11";fire(f.start);f.m.querySelector(".ag2-btn-ghost").click();await tick();
    eq("cancel no writes",[...files.entries()],before);
    await seed(base);f=await editor(7);f.start.value="";fire(f.start);eq("empty start no fabricated date",f.end.value,"");
    await seed({...ev0,endsAt:undefined});f=await editor(7);f.start.value="2026-12-31T23:40";fire(f.start);
    eq("timed remains one local hour with midnight rollover",range(await save(f)),["2026-12-31T23:40:00","2027-01-01T00:40:00"]);
    await seed(base);f=await editor(7);f.start.value="2026-12-09";fire(f.start);f.start.value="2026-12-31";fire(f.start);
    eq("untouched automatic end follows second change",range(await save(f)),["2026-12-31","2027-01-01"]);
    for(const eventName of ["input","change"]){
      await seed(base);f=await editor(7);f.start.value="2026-12-11";fire(f.start);
      f.end.value="2026-12-12";fire(f.end,eventName);f.start.value="2026-12-10";fire(f.start);
      eq("explicitly accepted identical end remains manual "+eventName,range(await save(f)),["2026-12-10","2026-12-12"]);
    }
    await seed(base);f=await editor(7);f.start.value="2026-12-08";fire(f.start);f.start.value="";fire(f.start);
    eq("clearing start clears only auto-suggested end",f.end.value,"");
    await seed({...base,endsAt:"2026-12-11"});f=await editor(7);f.start.value="";fire(f.start);
    eq("clearing start does not discard explicit end",f.end.value,"2026-12-11");
    console.log("All-day empty-end auto-fill: "+checks+" checks passed (registered Month editor, local note reload, rendered dates).");
  }
}finally{dom.window.close();}
