// Registered Month → ordinary / single-occurrence editor → Save and reopen. Synthetic RAM note only.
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
const io=()=>[writes,saveCalls,syncs,settingWrites],snap=()=>[...files.entries()];
const field=(f:any)=>f.m.querySelector(".ag2-editor-reminder input"), note=(f:any)=>f.m.querySelector(".ag2-f-note-ed");
const enter=(input:any,value:string)=>{input.value=value;input.dispatchEvent(new w.Event("input",{bubbles:true}));};
const res=async()=>(await store.loadAll()).events[0];
const base={...ev0,reminderMinutes:[17],category:"Class",place:"Study room",notes:"Desk 4"};
async function press(f:any){f.save.click();await tick();}
const remLine=(saved:any)=>saved?.reminderMinutes??null;
try {
  if(process.env.MYAGENDA_CHARACTERIZE==="1"){
    await seed(base);const f=await editor(7);enter(field(f),"30，10，0");await press(f);
    const again=await editor(7);
    console.log(JSON.stringify({entered:"30，10，0",reloaded:remLine(await res()),reopened:field(again).value,closed:!f.m.isConnected,errors:notices}));
  }else {
    for(const [raw,expected] of [
      [" 30，  10,0  ",[30,10,0]],["30, +5，-10, 5，5 ,0",[30,5,-10,5,5,0]],["+0005, -0",[5,0]],
      ["15, ",[15]],["10,,  ，5，",[10,5]],["10080",[10080]],["",[ ]],["   ",[]],[",,，",[]],
      ["9007199254740991，-9007199254740991",[9007199254740991,-9007199254740991]]
    ] as const) {
      await seed(base);const previous=io();const f=await editor(7),r=field(f),expect=expected.length?[...expected]:undefined;
      enter(r,raw);const hint=doc.getElementById(r.getAttribute("aria-describedby"));
      eq(raw+" format hint includes example and Chinese comma",!!hint?.textContent.includes("30") && !!hint?.textContent.includes(lang==="zh"?"全角":"，"),true);
      await press(f);const saved=await res();eq(raw+" accepted and modal closed",modal.closed,1);
      eq(raw+" complete persisted list",saved.reminderMinutes,expect);
      eq(raw+" unrelated details",[saved.id,saved.title,saved.notes,saved.startsAt,saved.category],[base.id,base.title,base.notes,base.startsAt,base.category]);
      eq(raw+" callback/sync/settings counts",io().slice(1),[previous[1]+1,previous[2]+1,previous[3]]);
      const f2=await editor(7);eq(raw+" reopened",(field(f2) as any).value,expected.join(", "));modal.close();
    }
    for (const raw of ["20，oops, 5","30,5min","7.5, 5","1e2","+","1 2","9007199254740992","-9007199254740992"]) {
      await seed(base);const before=snap(),calls=io(),f=await editor(7),r=field(f),hint=r.getAttribute("aria-describedby");
      enter(f.title,"Draft tutorial");enter(r,raw);await press(f);
      const err=f.m.querySelector('.ag2-editor-reminder [role="alert"]');
      eq(raw+" retained draft",[modal.closed,f.title.value,r.value],[0,"Draft tutorial",raw]);
      eq(raw+" no writes including save callback, sync or settings",io(),calls);eq(raw+" note bytes unchanged",snap(),before);
      eq(raw+" error and keyboard focus",[!!err&&!err.hidden,doc.activeElement===r,r.getAttribute("aria-invalid")],[true,true,"true"]);
      eq(raw+" hint plus error",r.getAttribute("aria-describedby"),hint+" "+err.id);
      eq(raw+" localized instruction",err.textContent.includes(lang==="zh"?"整数":"whole number"),true);
      await press(f);eq(raw+" no duplicate warning",f.m.querySelectorAll('.ag2-editor-reminder [role="alert"]').length,1);
      if(raw==="7.5, 5"){f.m.querySelector(".ag2-btn-ghost:not(.ag2-danger)").click();await tick();eq(raw+" cancellation is clean",[modal.closed,io(),snap()],[1,calls,before]);}
      else {enter(r,"+30，0");eq(raw+" corrected hint",[err.hidden,r.hasAttribute("aria-invalid"),r.getAttribute("aria-describedby")],[true,false,hint]);
       await press(f);const saved=await res();eq(raw+" retry saves corrected values and title",[modal.closed,saved.title,saved.reminderMinutes],[1,"Draft tutorial",[30,0]]);
       eq(raw+" retry only calls persistence once",io().slice(1),[calls[1]+1,calls[2]+1,calls[3]]);}
    }
    // Registered Month > “Only this occurrence” creates a stored exception, not a second UID.
    await seed({...base,repeats:{rule:"FREQ=DAILY;COUNT=3"}});const before=snap(),calls=io(),f=await editor(8,"single"),r=field(f);
    enter(r,"10，x");await press(f);eq("single occurrence invalid: no writes",[modal.closed,snap(),io()],[0,before,calls]);
    enter(r,"10，0,-5");await press(f);const series=await res(),o=series.recurrenceOverrides[0];
    eq("single occurrence keeps series reminders + rule",[series.reminderMinutes,series.repeats,series.recurrenceOverrides.length],[[17],{rule:"FREQ=DAILY;COUNT=3"},1]);
    eq("only intended occurrence receives new offsets",[o.id,o.recurrenceId,o.reminderMinutes],[base.id,"2026-12-08T09:00:42",[10,0,-5]]);
    eq("no additional note UID",(await store.loadAll()).events.length,1);
    // Historical JSON exceptions may contain a finite non-integer. On a title-only edit the untouched list is not normalized.
    const old={...o,reminderMinutes:[1.5,10]};await seed({...series,recurrenceOverrides:[old]});
    const f2=await editor(8);f2.title.value="Edited title";await press(f2);
    const persisted=(await res()).recurrenceOverrides[0];eq("untouched historical list survives title-only edit",[modal.closed,persisted.title,persisted.reminderMinutes],[1,"Edited title",[1.5,10]]);
    eq("no settings writes, no false error notices",[settingWrites,notices],[0,[]]);
    console.log(checks+" registered reminder list checks passed");
  }
}finally{dom.window.close();}
