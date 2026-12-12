// The compiled plugin, a registered view, a captured real timer callback, and RAM month notes.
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
const RealDate=Date, day="2026-12-07";let epoch=new RealDate(day+"T11:59:45").getTime();
const clock=(s:string)=>{epoch=new RealDate(s.includes("T")?s:day+"T"+s).getTime();};
globalThis.Date=new Proxy(RealDate,{construct(C,args){return Reflect.construct(C,args.length?args:[epoch]);},
 get(C,key){return key==="now"?()=>epoch:Reflect.get(C,key);}});
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
const workers=new Map<number,()=>void>(),debounces=new Map<number,()=>void>(),periods:number[]=[];let id=0;
w.setInterval=(cb:()=>void,ms:number)=>{periods.push(ms);workers.set(++id,cb);return id;};
w.clearInterval=(n:number)=>workers.delete(n);
w.setTimeout=(cb:()=>void,ms:number)=>{debounces.set(++id,cb);return id;};w.clearTimeout=(n:number)=>debounces.delete(n);
w.requestAnimationFrame=()=>1;
const fire=()=>{for(const cb of [...workers.values()])cb();};
const timers=()=>{for(const [n,cb] of [...debounces]){debounces.delete(n);cb();}};
const ev=(id:string,a:string,b?:string,category="Work")=>({id,title:id,category,startsAt:day+"T"+a,...(b?{endsAt:day+"T"+b}:{}),isAllDay:false});
const fixtures=[ev("Lab","11:30:00","12:00:00"),ev("Meet","11:50:00","12:00:00"),ev("Lunch","12:30:00","13:00:00","Home"),
 ev("Call","12:15:30",undefined,"Home"),{...ev("Holiday","00:00:00"),startsAt:day,endsAt:"2026-12-08",isAllDay:true},
 {...ev("Series","12:20:00","12:30:00"),startsAt:"2026-12-06T12:20:00",endsAt:"2026-12-06T12:30:00",repeats:{rule:"FREQ=DAILY;COUNT=3"}},
 {...ev("Overnight","00:00:00","11:59:59"),startsAt:"2026-12-06T23:00:00"}];
await p.notes.saveChanges(fixtures,await p.notes.loadAll());
let reads=0;const load=async()=>{reads++;return (await p.notes.loadAll()).events;};p.loadEvents=load;p.pendingLocalCount=()=>0;
const snapshot=()=>JSON.stringify([[...files],[...dirs],writes,settingWrites,syncs,notices,p.settings]);const before=snapshot();
const open=async()=>{const v=factory!({});doc.body.append(v.contentEl);await v.onOpen();await tick();return v;};
const q=(v:any,s:string)=>v.contentEl.querySelector(s),qq=(v:any,s:string)=>[...v.contentEl.querySelectorAll(s)];
const click=async(n:any)=>{assert.ok(n);n.click();await tick();};const nav=(v:any,i:number)=>click(qq(v,".ag2-navitem")[i]);
const arrow=(v:any,i:number)=>click(qq(v,".ag2-tb-arrow")[i]);const label=(v:any)=>q(v,".ag2-todayprogress-label");
const fill=(v:any)=>q(v,".ag2-todayprogress-fill");const bar=(v:any)=>q(v,".ag2-todayprogress");
let checks=0;const eq=(name:string,a:any,b:any)=>{assert.deepEqual(a,b,name);checks++;};
const ex=(name:string,v:any,n:number,den=7)=>{eq(name+" label",label(v)?.textContent,n+"/"+den);eq(name+" fill",fill(v)?.style.width,Math.round(n*100/den)+"%");};
const input=(v:any,query:string)=>{const i=q(v,".ag2-searchinput");i.value=query;i.focus();i.dispatchEvent(new w.Event("input",{bubbles:true}));return i;};
try {
 const v=await open();await nav(v,1);ex("before any deadline",v,0);eq("one existing clock",periods,[30000]);
 const e=[bar(v),label(v),fill(v),q(v,".ag2-grid-block"),q(v,".ag2-searchinput"),q(v,".ag2-nowline")];assert.ok(e.every(Boolean));
 const initialLine=e[5].style.top,r0=reads;
 const obs=new w.MutationObserver(()=>{});obs.observe(bar(v),{subtree:true,attributes:true,childList:true,characterData:true});
 for(const [s,n] of [["11:59:58",0],["11:59:59",1],["12:00:00",3],["12:00:15",3],["12:15:29",3],
  ["12:15:30",4],["12:30:00",5],["13:00:00",6],["11:30:00",0]] as const){
   const unchanged=label(v).textContent===n+"/7";clock(s);fire();ex("clock "+s,v,n);
   const records=obs.takeRecords();if(unchanged)eq("no DOM changes for same count "+s,records.length,0);
 }
 obs.disconnect();eq("red line still advances",e[5].style.top!==initialLine,true);eq("ticks never read",reads,r0);
 eq("no new interval over nine ticks",periods,[30000]);
 for(const [i,node] of [bar(v),label(v),fill(v),q(v,".ag2-grid-block"),q(v,".ag2-searchinput"),q(v,".ag2-nowline")].entries())eq("same DOM node "+i,node===e[i],true);

 // Search/category only narrow grid, never today's denominator. A tick may not steal focus or alter the selection.
 const search=input(v,"Lunch");timers();await tick();ex("filtered baseline",v,0);eq("only searched block",qq(v,".ag2-block-title").map(x=>x.textContent),["Lunch"]);
 search.focus();search.setSelectionRange(1,4);const r1=reads,block=q(v,".ag2-grid-block");clock("12:00:00");fire();ex("search includes hidden lab endpoints",v,3);
 eq("focused input + range",[doc.activeElement===search,search.selectionStart,search.selectionEnd],[true,1,4]);eq("filtered block retained",q(v,".ag2-grid-block")===block,true);eq("no filter reload",reads,r1);
 await click(qq(v,".ag2-chip").find(n=>n.textContent==="Home"));eq("no visible timed blocks",qq(v,".ag2-grid-block").length,0);
 clock("12:15:30");fire();ex("category-hidden no-end event still counts",v,4);
 input(v,"");timers();await tick();await click(qq(v,".ag2-chip")[0]);

 // A delayed obsolete result cannot install a stale updater. A reload's new descriptor wins, even with a smaller denominator.
 const gates:any[]=[];const queued=()=>new Promise(resolve=>{reads++;gates.push(resolve);});v.ctx.loadEvents=queued;
 const oldLabel=label(v),saved=oldLabel.textContent;v.rerender();const older=gates.shift();const oldInput=input(v,"Lunch");timers();const newer=gates.shift();
 clock("13:00:00");fire();eq("no bar while pending",bar(v),null);eq("detached bar not repainted",oldLabel.textContent,saved);
 newer([fixtures[2]]);await tick();ex("new snapshot one event",v,1,1);
 const current=label(v);older(fixtures);await tick();clock("12:59:59");fire();ex("stale result never installs older seven-event state",v,0,1);eq("latest label kept",current===label(v),true);
 v.ctx.loadEvents=load;input(v,"");timers();await tick();
 await arrow(v,1);eq("future Day no progress",bar(v),null);const r2=reads;fire();eq("tick never invents bar on unselected day",bar(v),null);eq("future Day no read",reads,r2);
 await arrow(v,0);ex("back on today",v,5);
 for(const i of [0,2,3,4]){await nav(v,i);fire();eq("other tab no bar "+i,bar(v),null);}
 await nav(v,1);ex("return Day",v,5);clock("2026-12-08T00:00:15");const r3=reads;fire();
 eq("previous day's today-only bar removed",bar(v),null);eq("midnight tick no reload",reads,r3);
 eq("no automatic navigation",q(v,".ag2-strip-num.is-selected").textContent,"7");await click(q(v,".ag2-navtoday-btn"));ex("fresh render new date",v,0,1);
 // Verify two independently opened leaves, then verify an already-cleared callback cannot run after close or reopen.
 clock("11:59:45");await click(q(v,".ag2-navtoday-btn"));
 const other=await open();await nav(other,1);ex("second open",other,0);ex("first open",v,0);eq("one timer per open leaf",workers.size,2);
 const [oldcb,othercb]=[...workers.values()];const held=label(v);await v.onClose();eq("one interval after first leaf close",workers.size,1);
 clock("13:00:00");oldcb();othercb();ex("closed snapshot untouched",v,0);ex("remaining leaf advances",other,6);eq("closed leaf keeps held DOM untouched",label(v)===held,true);
 await v.onOpen();await tick();ex("reopen takes current time",v,6);clock("11:00:00");oldcb();ex("stale interval cannot paint reopened leaf",v,6);
 fire();ex("new interval correct after reopen",v,0);await v.onClose();await other.onClose();eq("all intervals cleared",workers.size,0);
 eq("opening sets exactly one period each lifecycle",periods,[30000,30000,30000]);eq("notes settings and counters unchanged",snapshot(),before);
 console.log(checks+" registered Day clock progress checks passed (actual 30-second callbacks, RAM month notes, time boundaries and lifecycle).");
}finally{globalThis.Date=RealDate;dom.window.close();}
