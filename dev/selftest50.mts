// Registered Month → ordinary editor → Save, reopen, resave and edit a sibling. Synthetic RAM only.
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
const fs=require("node:fs");
const runtime=process.env.MYAGENDA_TEST_RUNTIME?fs.readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"):
  (await esbuild.build({stdin:{contents:'export {default} from "./src/main";',resolveDir:path.resolve(import.meta.dirname,"..")},
    bundle:true,platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"})).outputFiles[0].text;
function pluginFrom(code:string){const m={exports:{} as any};new Function("module","exports","require",code)(m,m.exports,(id:string)=>id==="obsidian"?stub:require(id));return m.exports.default;}
const Plugin=pluginFrom(runtime);
let writes=0, syncs=0, settingWrites=0, saveCalls=0;
const lang=process.env.MYAGENDA_TEST_LANG==="zh"?"zh":"en";
const files=new Map<string,string>(), dirs=new Set<string>();
const vault={on:noop,getAbstractFileByPath:()=>undefined,
 createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,v:string)=>{if(files.has(k))throw new Error("exists");files.set(k,v);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,list:async()=>({files:[...files.keys()]}),
 process:async(k:string,edit:(v:string)=>string)=>{const next=edit(files.get(k)!);files.set(k,next);writes++;}}};
function fixture(Runtime:any, active:boolean){const p=new Runtime();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},loadData:async()=>({lang,folder:"Fixture"}),
 saveData:async()=>{settingWrites++;},loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_id:string,f:Function)=>{if(active)factory=f;},addRibbonIcon:noop,
 addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,recordMonthActivity:noop});return p;}
const p=fixture(Plugin,true);
await p.onload();
const store=p.notes; const delegate=p.saveEventsList.bind(p);p.saveEventsList=(xs:any[])=>{saveCalls++;return delegate(xs);};
Object.assign(p,{loadEvents:async()=>(await store.loadAll()).events,pendingLocalCount:()=>0,invalidate:noop,refreshPanels:noop,
 refreshTodayInjection:noop,syncNow:()=>{syncs++;}});
let checks=0; const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
const ev0={id:"precision@fixture", title:"Base", startsAt:"2026-12-07T09:00:42", endsAt:"2026-12-07T10:30:57", isAllDay:false};
async function month(anchor="2026-12-07"){
 const v=factory({});v.tab="month";v.anchor=new Date(anchor+"T12:00:00");v.ctx.today=()=>new Date(anchor+"T12:00:00");
 await v.buildResults(v.contentEl.createDiv()); return v.contentEl;
}
function cell(m:any,d:number){return [...m.querySelectorAll(".ag2-monthcell:not(.is-other)")].find((n:any)=>n.querySelector(".ag2-monthday").textContent===String(d)) as HTMLElement;}
async function editor(d:number, scope="series", anchor="2026-12-07"){
 const n=cell(await month(anchor),d).querySelector(".ag2-monthpill") as HTMLElement;
 assert.ok(n,"visible month item "+d);modal=undefined;n.click();await tick();
 if(modal?.contentEl.querySelector(".ag2-choice")){modal.contentEl.querySelectorAll(".ag2-choice")[scope==="single"?1:0].click();await tick();}
 const m=modal.contentEl, [start,end]=m.querySelectorAll('input[type="datetime-local"],input[type="date"]');
 return {m,start,end,title:m.querySelector(".ag2-f-title"),save:m.querySelector(".ag2-btn-primary")};
}
const note=(f:any)=>f.m.querySelector(".ag2-f-note-ed");
const change=(f:any,body:string)=>{note(f).innerText=body;note(f).dispatchEvent(new w.Event("input",{bubbles:true}));};
const press=async(f:any)=>{f.save.click();await tick();};
const base={...ev0,status:undefined,reminderMinutes:[17],category:"Class",place:"Study room",notes:"Desk 4"};
const sib={...base,id:"sibling@fixture",title:"Sibling",startsAt:"2026-12-08T09:00:42",endsAt:"2026-12-08T10:30:57",notes:"Day 2"};
const file="Fixture/2026-12.md";
const pre="# Raw journal\n\nfront text \t \n\n", manual="## Handwritten heading\nfree form text   \n\n";
let previous:any, previousReads=0, previousRawComparisons=0;
if(process.env.MYAGENDA_TEST_PREVIOUS_RUNTIME){previous=fixture(pluginFrom(fs.readFileSync(process.env.MYAGENDA_TEST_PREVIOUS_RUNTIME,"utf8")),false);await previous.onload();}
const R=String.raw;
const cases=[
  ["## 会议议程\n列出问题",R`\n## 会议议程\n列出问题`],
  ["## Agenda",R`\n## Agenda`],["##\t标题","\\n##\t标题"],["##　全角","\\n##　全角"],
  ["## [Agenda](target)\n- [ ] A\n### S",R`\n## [Agenda](target)\n- [ ] A\n### S`],
  [R`## 😀路径 C:\notes\n.md`,R`\n## 😀路径 C:\\notes\\n.md`],
  ["讨论计划\n## 会议议程\n列出问题",R`讨论计划\n## 会议议程\n列出问题`],
  ["# Agenda","# Agenda"],["### Agenda","### Agenda"],["##没有空格","##没有空格"],["##","##"],
  [R`\## Already escaped`,R`\\## Already escaped`],
  [R`\n## Agenda`,R`\\n## Agenda`],[R`\\n## Agenda`,R`\\\\n## Agenda`],
  ["- id:: not-a-field\n## Agenda",R`- id:: not-a-field\n## Agenda`],
  ["> ## Quote","> ## Quote"],["**Bold**\n\n## H2",R`**Bold**\n\n## H2`],
  ["## H\n\nline 2\n\n## H2",R`\n## H\n\nline 2\n\n## H2`],
  ["  ## H\n X  ","\\n## H\\n X"],["",""],["   ",""],
  ["## Agenda\u2028next","\\n## Agenda\u2028next"], ["## Agenda\u2029next","\\n## Agenda\u2029next"],
  ["## Agenda\rnext","\\n## Agenda\rnext"],
  ["## Agenda\u2028next\u2029last\rOK","\\n## Agenda\u2028next\u2029last\rOK"],
  ["##\t标题\u2029next\nreal line","\\n##\t标题\u2029next\\nreal line"],
  ["plain\u2028x\u2029y\rz","plain\u2028x\u2029y\rz"],
  ["### unchanged\rrest","### unchanged\rrest"],["##word\u2029rest","##word\u2029rest"],
] as const;
try{
 for (const [i,[input,encoded]] of cases.entries()){
   files.clear();dirs.clear();
   await store.saveChanges([base,sib],await store.loadAll());
   const initial=files.get(file)!, tail=initial.slice(initial.indexOf("## 09:00–10:30 Sibling"));
   const nl=(i%2===0)?"\n":"\r\n", toNL=(text:string)=>text.replace(/\n/g,nl);
   files.set(file,toNL(pre+initial+manual));const draft=await editor(7);
   const oldCalls=saveCalls;change(draft,input);await press(draft);
   const expected=input.trim(),raw=files.get(file)!, read=await store.loadAll(), event=read.events.find((e:any)=>e.id===ev0.id);
   eq("modal closed "+i,draft.m.isConnected,false);eq("single delegate "+i,saveCalls,oldCalls+1);
   eq("only original/sibling "+i,read.events.map((e:any)=>e.id),[ev0.id,sib.id]);
   const {notes:_,...rest}=base;eq("event fields "+i,event,expected?{...rest,notes:expected}:rest);
   eq("unrelated sibling read "+i,read.events[1],sib);
   eq("no skipped/duplicate note "+i,[read.skipped,read.duplicates],[0,0]);
   eq("preamble untouched "+i,raw.startsWith(toNL(pre)),true);
   eq("manual and sibling bytes untouched "+i,raw.endsWith(toNL(tail+manual)),true);
   const start=raw.indexOf("- remind:: 17")+("- remind:: 17").length,end=raw.indexOf(toNL("\n\n## 09:00–10:30 Sibling"));
   eq("exact stored body "+i,raw.slice(start,end),encoded?nl+nl+encoded:"");
   const again=await editor(7);eq("reopened text "+i,note(again).innerText,expected);
   await press(again);eq("re-save closed "+i,again.m.isConnected,false);eq("byte-stable resave "+i,files.get(file),raw);
   if(previous){
     const oldRead=await previous.notes.loadAll();assert.deepEqual(oldRead.events,read.events);previousReads++;
   }
   const siblingForm=await editor(8);change(siblingForm,"sibling edit");await press(siblingForm);
   eq("can edit sibling "+i,siblingForm.m.isConnected,false);
   const reread=(await store.loadAll()).events;eq("updated sibling without changing original "+i,reread.map((e:any)=>e.notes),[expected||undefined,"sibling edit"]);
   eq("no extra target body or changed delimiters "+i,files.get(file),raw.replace("Day 2","sibling edit"));
 }
 // A second would-be raw boundary after a literal Unicode separator/lone CR is
 // outside this prefix-only fix. Neither invent a new format nor partially
 // mask it. Verify the writer's exact legacy bytes, optionally using .40 itself.
 for(const separator of ["\u2028","\u2029","\r"])for(const beginning of ["## Agenda","normal","##"]){
   const value=beginning+separator+"## Next";
   const write=async (target:any)=>{
     files.clear();dirs.clear();await target.saveChanges([{...base,notes:value},sib],await target.loadAll());return files.get(file)!;
   };
   const actual=await write(store), left=actual.indexOf("- remind:: 17")+"- remind:: 17".length,
     right=actual.indexOf("\n\n## 09:00–10:30 Sibling");
   eq("no partial encoding for raw interior boundary",actual.slice(left,right),"\n\n"+value);
   if(previous){const old=await write(previous.notes);assert.equal(actual,old);previousRawComparisons++;}
 }
 // Saving a sibling must neither adopt nor rewrite a pre-existing ambiguous hand-written section.
 const oldAmbiguous="## 09:00–10:30 Base\n- id:: precision@fixture\n- starts:: 2026-12-07T09:00:42\n\n## Orphan or manual heading\nold text  \n\n";
 files.clear();dirs.clear();dirs.add("Fixture");files.set(file,pre+oldAmbiguous);
 const before=await store.loadAll();eq("ambiguous untouched old text not misassigned",before.events[0].notes,undefined);
 await store.saveChanges([sib],before);eq("sibling insertion leaves original header/section bytes",files.get(file)!.startsWith(pre+oldAmbiguous),true);
 const other=await editor(8);change(other,"## New");await press(other);
 eq("sibling edit leaves original bytes",files.get(file)!.startsWith(pre+oldAmbiguous),true);
 eq("old ambiguous text not adopted after sibling edit",(await store.loadAll()).events[0].notes,undefined);
 eq("only RAM month",Array.from(files.keys()),[file]);eq("only normal post-save stub callbacks and no settings writes",[syncs,settingWrites],[3*cases.length+1,0]);
 eq("no failed-save notices",notices,[]);
 if(previous)console.log("Accepted prior runtime cross-read "+previousReads+"/"+cases.length+"; legacy interior raw byte comparisons "+previousRawComparisons+"/9");
 console.log(checks+" registered Month note-body checks passed");
} finally {dom.window.close();}
