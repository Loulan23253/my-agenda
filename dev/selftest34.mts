// Registered Day/Week timed block gestures, synthetic geometry, real in-memory VaultFileIO/MonthlyNoteStore.
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url), fs=require("node:fs");
const {JSDOM}=require("jsdom"), dom=new JSDOM("<html><body></body></html>",{pretendToBeVisual:true});
const w=dom.window, doc=w.document, noop=()=>{};
Object.assign(globalThis,{window:w,document:doc});
function element(tag:string,o:any={}){ const n=doc.createElement(tag);n.className=o.cls??"";n.textContent=o.text??"";
 for(const k of ["type","value","placeholder"])if(k in o)n[k]=o[k];return n;}
const hp=w.HTMLElement.prototype;
hp.createEl=function(t:string,o:any){const n=element(t,o);this.append(n);return n;};
hp.createDiv=function(o:any){return this.createEl("div",o);};hp.createSpan=function(o:any){return this.createEl("span",o);};
hp.addClass=function(...xs:string[]){this.classList.add(...xs);};hp.toggleClass=function(c:string,b:boolean){this.classList.toggle(c,b);};
hp.setAttr=function(k:string,v:string){this.setAttribute(k,v);};hp.setText=function(s:string){this.textContent=s;};
hp.empty=function(){this.replaceChildren();};hp.setCssProps=function(o:any){for(const [k,v] of Object.entries(o))this.style.setProperty(k,v);};
Object.assign(globalThis,{createDiv:(o:any)=>element("div",o),createSpan:(o:any)=>element("span",o)});
const notices:string[]=[];
let modal:any=null;
let modalOpens=0;
class Modal {
 modalEl=element("div");contentEl=this.modalEl.createDiv();setTitle(_s:string){}
 open(){doc.body.append(this.modalEl);modal=this;modalOpens++;}
 close(){this.modalEl.remove();}
}
const language=process.env.MYAGENDA_SLICE_TEST_LANG==="zh"?"zh":"en";
const stub={...require("./obsidian-cjs-stub.cjs"),Modal,Notice:class{constructor(msg:string){notices.push(msg);}},ItemView:class{contentEl=element("div");async onClose(){}}};
const requireId=(s:string)=>s==="obsidian"?stub:require(s);
const code=process.env.MYAGENDA_TEST_RUNTIME?fs.readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"):
 (await esbuild.build({stdin:{contents:'export {default} from "./src/main";',resolveDir:path.resolve(import.meta.dirname,"..")},bundle:true,
 platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"})).outputFiles[0].text;
const m={exports:{} as any};new Function("module","exports","require",code)(m,m.exports,requireId);
const files = new Map<string,string>(), dirs = new Set<string>();
let writes=0, syncs=0;
const vault={on:noop,getAbstractFileByPath:()=>undefined,createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,s:string)=>{assert.ok(!files.has(k));files.set(k,s);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,
 list:async()=>({files:[...files.keys()]}),process:async(k:string,f:Function)=>{files.set(k,f(files.get(k)!));writes++;}}};
let factory:Function;
const p=new m.exports.default();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},
 loadData:async()=>({lang:language,folder:"Fixture"}),loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,
 registerView:(id:string,f:Function)=>{assert.equal(id,"myagenda-v2-panel");factory=f;},
 addRibbonIcon:noop,addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,
 recordMonthActivity:noop,syncNow:()=>{syncs++;}});
await p.onload();
hp.removeClass=function(...c:string[]){this.classList.remove(...c);};
Object.assign(p,{refreshPanels:noop,refreshTodayInjection:noop});
const tick=()=>new Promise<void>(r=>setImmediate(r));
let checks=0;
const eq=(name:string,actual:unknown,want:unknown)=>{assert.deepEqual(actual,want,name);checks++;};
function rect(n:any,top:number,height:number,left:number,width:number){
 n.getBoundingClientRect=()=>({top,height,bottom:top+height,left,width,right:left+width});
}
function fire(b:any,type:string,x:number,y:number) {
 const e=new w.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,button:0});
 Object.defineProperties(e,{pointerId:{value:1},isPrimary:{value:true}}); b.dispatchEvent(e);
}

type Tab="day"|"week";
type Action="move"|"resize"|"cancel";
type Entry={id:string;title:string;startsAt:string;endsAt:string;isAllDay:boolean;
 category?:string; notes?:string; repeats?:{rule:string};recurrenceId?:string;recurrenceOverrides?:Entry[]};
type Case={label:string;tab:Tab;anchor:string;entry:Entry;part?:number;action:Action;target?:number;
 crossColumn?:boolean;accepted?:[string,string];directEditor?:Entry;occurrenceEditor?:[string,string]};
const original:Entry={id:"one",title:"Night study",startsAt:"2026-03-03T22:00:00",
 endsAt:"2026-03-04T03:00:00",isAllDay:false,notes:"Keep this text",category:"Study"};
const state=(el:any)=>[el.style.top,el.style.height,el.innerHTML];
async function run(c:Case){
 files.clear();dirs.clear();p.invalidate();notices.length=0;modal=null;modalOpens=0;
 await p.notes.saveChanges([c.entry],await p.notes.loadAll());
 const old=[...files],counts=[writes,syncs];
 const v=factory!({});v.tab=c.tab;v.anchor=new Date(c.anchor+"T12:00:00");v.ctx.today=()=>new Date(v.anchor);
 await v.buildResults(v.contentEl.createDiv());
 const blocks=[...v.contentEl.querySelectorAll(".ag2-grid-block")];
 const b=blocks.filter((el:any)=>el.querySelector(".ag2-block-title").textContent===(c.directEditor??c.entry).title)[c.part??0];
 assert.ok(b,c.label+" registered visible block");
 const col=b.parentElement,wrap=col.parentElement,cols=[...wrap.querySelectorAll(".ag2-grid-col")],home=cols.indexOf(col);
 assert.notEqual(home,-1);
 rect(wrap.parentElement,0,1440,0,100*cols.length);rect(wrap,0,1440,0,100*cols.length);
 cols.forEach((el,i)=>rect(el,0,1440,100*i,100));
 const top=Math.round(parseFloat(b.style.top)*14.4),height=Math.round(parseFloat(b.style.height)*14.4),bottom=top+height;
 rect(b,top,height,home*100,100);
 const startX=home*100+50,endX=(c.crossColumn?(home+1)%cols.length:home)*100+50;
 const down=c.action==="resize"?bottom-2:top+7,up=c.action==="resize"?(c.target??bottom-45)-2:(c.target??1140);
 const before=state(b);
 fire(b,"pointerdown",startX,down);fire(b,"pointermove",endX,up);
 assert.ok(b.classList.contains("is-dragging"),c.label+" crossed gesture threshold");
 fire(b,c.action==="cancel"?"pointercancel":"pointerup",endX,up);
 if(c.action!=="cancel") b.click(); // native click immediately following pointerup must be swallowed
 await tick();await tick();
 eq(c.label+" / no automatic editor or scope choice",modalOpens,0);
 eq(c.label+" / cleaned transient nodes and classes",[
  !!wrap.querySelector(".ag2-drag-ghost"),b.classList.contains("is-drag-source"),b.classList.contains("is-dragging")],[false,false,false]);
 if(c.accepted){
  const record=(await p.notes.loadAll()).events[0];
  eq(c.label+" / persisted interval",[record.startsAt,record.endsAt],c.accepted);
  eq(c.label+" / one local change",[writes-counts[0],notices.length],[1,0]);
 }else{
  eq(c.label+" / restored block",state(b),before);
  eq(c.label+" / monthly note bytes",[...files],old);
  eq(c.label+" / write and sync counters",[writes,syncs],counts);
  eq(c.label+" / notification count",notices.length,c.action==="cancel"?0:1);
  if(c.action!=="cancel"){
   const explained=language==="en"?/nothing was changed.*click.*full time range/i:/未做修改.*点开日程.*完整的起止时间/;
   eq(c.label+" / explains alternative",explained.test(notices[0]),true);
  }
  // Simulate a separate deliberate click, then read the real editor inputs.
  fire(b,"pointerdown",startX,top+7);fire(b,"pointerup",startX,top+7);b.click();await tick();
  if(c.occurrenceEditor){
   const options=modal?.contentEl.querySelectorAll(".ag2-choice");assert.equal(options?.length,2);
   options[1].click();await tick();
  }
  const expected=c.occurrenceEditor??[(c.directEditor??c.entry).startsAt,(c.directEditor??c.entry).endsAt];
  eq(c.label+" / opens full interval",Array.from(modal.contentEl.querySelectorAll('input[type="datetime-local"]'),(x:any)=>x.value),
   expected.map(s=>s.slice(0,16)));
  eq(c.label+" / editor opens without writing",[writes,syncs],counts);
  modal.close();
 }
 v.contentEl.remove();
}
try {
 for(const tab of ["day","week"] as const){
  for(const tail of [false,true])for(const action of ["move","resize"] as const){
   await run({label:[tab,tail?"tail":"head",action].join(" "),tab,anchor:tail?"2026-03-04":"2026-03-03",
    entry:original,part:tab==="week"&&tail?1:0,action,crossColumn:tab==="week"});
  }
  const mid={...original,endsAt:"2026-03-05T03:00:00"};
  for(const action of ["move","resize"] as const)await run({label:tab+" middle "+action,tab,anchor:"2026-03-04",
   entry:mid,part:tab==="week"?1:0,action,crossColumn:tab==="week"});
  const exact={...original,endsAt:"2026-03-04T00:00:00"};
  await run({label:tab+" whole ends exactly at midnight",tab,anchor:"2026-03-03",entry:exact,action:"move",
   accepted:["2026-03-03T19:00:00","2026-03-03T21:00:00"]});
  await run({label:tab+" whole midnight resize",tab,anchor:"2026-03-03",entry:exact,action:"resize",target:1380,
   accepted:["2026-03-03T22:00:00","2026-03-03T23:00:00"]});
  const same={...original,startsAt:"2026-03-03T07:30:00",endsAt:"2026-03-03T08:15:00"};
  await run({label:tab+" same day move",tab,anchor:"2026-03-03",entry:same,action:"move",
   accepted:["2026-03-03T19:00:00","2026-03-03T19:45:00"]});
 }
 await run({label:"cross-month visible tail",tab:"day",anchor:"2026-04-01",action:"move",
  entry:{...original,startsAt:"2026-03-31T23:00:33",endsAt:"2026-04-01T01:00:44"}});
 await run({label:"spring transition boundary",tab:"day",anchor:"2026-03-08",action:"resize",
  entry:{...original,startsAt:"2026-03-07T22:00:00",endsAt:"2026-03-08T03:30:00"}});
 await run({label:"autumn transition boundary",tab:"week",anchor:"2026-11-01",part:1,action:"move",
  entry:{...original,startsAt:"2026-10-31T22:00:00",endsAt:"2026-11-01T03:00:00"}});
 await run({label:"cancel without warning",tab:"week",anchor:"2026-03-03",entry:original,action:"cancel"});
 const series={...original,repeats:{rule:"FREQ=WEEKLY;COUNT=2"}};
 await run({label:"recurring tail through scope and full editor",tab:"day",anchor:"2026-03-11",entry:series,action:"move",
  occurrenceEditor:["2026-03-10T22:00:00","2026-03-11T03:00:00"]});
 const override={...original,recurrenceId:"2026-03-10T22:00:00",title:"Edited occurrence",
  startsAt:"2026-03-10T21:00:00",endsAt:"2026-03-11T05:00:00"};
 await run({label:"saved single occurrence tail",tab:"day",anchor:"2026-03-11",
  entry:{...series,recurrenceOverrides:[override]},directEditor:override,action:"resize"});
 console.log(checks+" registered clipped timed-grid checks passed");
}finally{dom.window.close();}
