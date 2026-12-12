// Omitted DATE end: actual registered Day panel and memory-backed month notes.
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
const stub={...require("./obsidian-cjs-stub.cjs"),Notice:class{constructor(msg:string){notices.push(msg);}},ItemView:class{contentEl=element("div");async onClose(){}}};
const requireId=(s:string)=>s==="obsidian"?stub:require(s);
const code=process.env.MYAGENDA_TEST_RUNTIME?fs.readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"):
 (await esbuild.build({stdin:{contents:'export {default} from "./src/main";',resolveDir:path.resolve(import.meta.dirname,"..")},bundle:true,
 platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"})).outputFiles[0].text;
const m={exports:{} as any};new Function("module","exports","require",code)(m,m.exports,requireId);
const files = new Map<string,string>(), dirs = new Set<string>();
let writes=0, syncs=0, settingWrites=0;
const vault={on:noop,getAbstractFileByPath:()=>undefined,createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,s:string)=>{assert.ok(!files.has(k));files.set(k,s);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,
 list:async()=>({files:[...files.keys()]}),process:async(k:string,f:Function)=>{files.set(k,f(files.get(k)!));writes++;}}};
let factory:Function;
const p=new m.exports.default();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},
 saveData:async()=>{settingWrites++;},loadData:async()=>({lang:process.env.MYAGENDA_TEST_LANG==="zh"?"zh":"en",folder:"Fixture"}),loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,
 registerView:(id:string,f:Function)=>{assert.equal(id,"myagenda-v2-panel");factory=f;},
 addRibbonIcon:noop,addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,
 recordMonthActivity:noop,syncNow:()=>{syncs++;}});
await p.onload();
const RealDate=Date;let epoch=0;
const clock=(iso:string)=>{epoch=new RealDate(iso).getTime();};
globalThis.Date=new Proxy(RealDate,{construct(C,args){return Reflect.construct(C,args.length?args:[epoch]);},get(C,k){return k==="now"?()=>epoch:Reflect.get(C,k);}});
const ticks=new Map<number,()=>void>();let id=0;
w.setInterval=(cb:()=>void,ms:number)=>{assert.equal(ms,30000);ticks.set(++id,cb);return id;};
w.clearInterval=(n:number)=>ticks.delete(n);w.requestAnimationFrame=()=>1;
const later=()=>new Promise<void>(r=>setImmediate(r));
const key=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const shift=(day:string,n:number)=>{const [y,m,d]=day.split("-").map(Number);return key(new RealDate(y,m-1,d+n));};
const ad=(id:string,startsAt:string,endsAt?:string)=>({id,title:id,isAllDay:true,startsAt,...(endsAt!==undefined?{endsAt}:{})});
const td=(id:string,startsAt:string,endsAt?:string)=>({...ad(id,startsAt,endsAt),isAllDay:false});
let reads=0;
p.loadEvents=async()=>{reads++;return (await p.notes.loadAll()).events;};p.pendingLocalCount=()=>0;
const openDay=async()=>{const v=factory!({});doc.body.append(v.contentEl);await v.onOpen();v.contentEl.querySelectorAll(".ag2-navitem")[1].click();await later();return v;};
const snap=()=>JSON.stringify([[...files],[...dirs],writes,settingWrites,syncs,notices,p.settings]);
let checks=0;const eq=(name:string,a:any,b:any)=>{assert.deepEqual(a,b,name);checks++;};
const bar=(v:any)=>v.contentEl.querySelector(".ag2-todayprogress");
const ex=(v:any,name:string,n:number,den:number)=>eq(name,
 [v.contentEl.querySelector(".ag2-todayprogress-label")?.textContent,v.contentEl.querySelector(".ag2-todayprogress-fill")?.style.width],[n+"/"+den,Math.round(n*100/den)+"%"]);
const step=(iso:string)=>{clock(iso);for(const cb of ticks.values())cb();};
const broadDays=["2026-12-07","2026-03-08","2026-11-01","2024-02-29","2027-01-31","2027-12-31","2018-11-04"];
const badDate="2026-03-02";const recDay="2026-09-17";
const entries:any[]=broadDays.flatMap(d=>[ad("Missing-"+d,d),ad("Explicit-"+d,d,shift(d,1)),td("Timed-point-"+d,d+"T12:00:00")]);
entries.push(ad("equal",recDay,recDay),ad("multiday",shift(recDay,-1),shift(recDay,2)),
 {...ad("daily",shift(recDay,-1)),repeats:{rule:"FREQ=DAILY;COUNT=3"}},
 {...ad("moved",shift(recDay,-2),shift(recDay,-1)),repeats:{rule:"FREQ=DAILY;COUNT=2"},
  recurrenceOverrides:[{...ad("moved",recDay),title:"Exception today",recurrenceId:shift(recDay,-1)}]},
 {...ad("skipped",shift(recDay,-1)),repeats:{rule:"FREQ=DAILY;COUNT=3"},skippedDates:[recDay]},
 {...ad("moved-away",recDay),repeats:{rule:"FREQ=DAILY;COUNT=1"},
  recurrenceOverrides:[{...ad("moved-away",shift(recDay,2)),recurrenceId:recDay}]},
 td("point",recDay+"T10:00:00"),td("timed",recDay+"T11:00:00",recDay+"T12:00:00"),
 ad("bad-rolled","2026-02-30"),ad("timestamp-looking",badDate+"T09:00:00"),
 ad("actual-date",badDate),td("bad-peer",badDate+"T15:00:00"));
try{
 clock("2026-12-07T00:00:00");await p.notes.saveChanges(entries,await p.notes.loadAll()); const before=snap();
 for(const d of broadDays){
  clock(d+"T06:00:00");const v=await openDay(),b=bar(v),r=reads;
  ex(v,d+" morning both all-day records still active",0,3);
  step(d+"T11:59:59");ex(v,d+" just before timed point",0,3);
  step(d+"T12:00:00");ex(v,d+" timed point ends at its start",1,3);
  step(d+"T23:59:59");ex(v,d+" both all-day records still active just before midnight",1,3);
  eq(d+" original bar",b===bar(v),true);eq(d+" ticks read nothing",reads,r);
  step(shift(d,1)+"T00:00:15");eq(d+" R33 removes yesterday's bar",bar(v),null);
  await v.onClose();eq(d+" no live timers",ticks.size,0);
 }
 clock(recDay+"T09:59:59");const v=await openDay();
 ex(v,"explicit equal-end retains legacy / ordinary, recurring & moved all-day remain active",1,6);
 step(recDay+"T10:00:00");ex(v,"timed point retains start fallback",2,6);
 step(recDay+"T12:00:00");ex(v,"timed explicit end is inclusive",3,6);
 step(recDay+"T23:59:59");ex(v,"recurring exception and current multi-day slice not complete early",3,6);
 eq("exceptions + visible all-day bars",v.contentEl.querySelectorAll(".ag2-allday-pill").length,4);
 await v.onClose();
 clock(badDate+"T12:00:00");const legacy=await openDay();
 ex(legacy,"malformed rolled date and all-day timestamp preserve prior point semantics",2,4);
 await legacy.onClose();eq("all checks are read only",snap(),before);
 console.log(checks+" registered all-day missing-end progress checks passed (civil dates, recurrence and legacy boundaries).");
}finally{globalThis.Date=RealDate;dom.window.close();}
