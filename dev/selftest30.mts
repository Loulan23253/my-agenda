// Registered panel + JSDOM. Real input, nav and filter controls; deterministic local-read ordering.
// No network, calendar account, actual vault, or native Obsidian UI.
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
const p=new m.exports.default();let factory:Function;
Object.assign(p,{app:{vault:{on:noop},workspace:{onLayoutReady:noop}},loadData:async()=>({lang:"en",folder:"Fixture"}),
 loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_s:string,f:Function)=>{factory=f;},
 addRibbonIcon:noop,addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop});
await p.onload();
const mk=(id:string,title:string,day:string,cat:string)=>({id,title,startsAt:day+"T09:10:00",endsAt:day+"T10:20:00",category:cat,isAllDay:false});
const events=[mk("a","alpha one","2026-12-07","Work"),mk("b","bravo two","2026-12-08","Home"),mk("c","bravo three","2026-12-09","Work")];
const tick=()=>new Promise(r=>setImmediate(r));
const queued:any[]=[];
p.loadEvents=()=>new Promise((resolve,reject)=>queued.push({resolve,reject}));
p.pendingLocalCount=()=>0;
let timer=1;const timers=new Map<number,()=>void>(),frames=new Map<number,()=>void>(),intervals=new Set<number>();
w.setTimeout=(fn:()=>void)=>{const n=timer++;timers.set(n,fn);return n;};w.clearTimeout=(n:number)=>timers.delete(n);
w.requestAnimationFrame=(fn:()=>void)=>{const n=timer++;frames.set(n,fn);return n;};
w.setInterval=()=>{const n=timer++;intervals.add(n);return n;};w.clearInterval=(n:number)=>intervals.delete(n);
function drain(m:Map<number,()=>void>){for(const [id,fn] of [...m]){m.delete(id);fn();}}
const take=()=>{assert.ok(queued.length,"an actual load was pending");return queued.shift();};
const open=async()=>{const v=factory({});v.ctx.today=()=>new Date(2026,11,7,12);v.anchor=v.ctx.today();doc.body.append(v.contentEl);await v.onOpen();return v;};
const send=(i:any,s:string)=>{i.focus();i.value=s;i.dispatchEvent(new w.Event("input",{bubbles:true}));};
const nav=(v:any,idx:number)=>v.contentEl.querySelectorAll(".ag2-navitem")[idx].click();
const q=(v:any,s:string)=>v.contentEl.querySelector(s), list=(v:any,s:string)=>[...v.contentEl.querySelectorAll(s)];
const visible=(v:any)=>list(v,".ag2-event-title").map((el:any)=>el.textContent);
const strips=(v:any)=>list(v,".ag2-strip-host").length;
const errors=(v:any)=>list(v,".ag2-empty").map((el:any)=>el.textContent).filter((s:string)=>s.includes("test failure"));
const characterize=process.env.MYAGENDA_CHARACTERIZE==="1";
let checks=0;function eq(name:string,a:any,b:any){assert.deepEqual(a,b,name);checks++;}
try {
 // Slow initial open, two overlapping searches, latest result first. Same source snapshot for each read.
 const v=await open(),initial=take(), i=q(v,"input[type=search]");send(i,"alpha");drain(timers);const older=take();
 send(i,"bravo");i.setSelectionRange(1,3);drain(timers);const newest=take();newest.resolve(events);await tick();
 const afterFresh={strips:strips(v),titles:visible(v),filters:list(v,".ag2-filter").length};
 older.reject(new Error("old test failure"));await tick();initial.resolve(events);await tick();
 const afterOld={strips:strips(v),errors:errors(v),filters:list(v,".ag2-filter").length,titles:visible(v)};
 if(characterize)console.log(JSON.stringify({afterFresh,afterOld}));
 else{
  eq("newest result renders correctly",afterFresh,{strips:1,titles:["bravo two","bravo three"],filters:1});
  eq("old success and rejection leave current DOM intact",afterOld,{strips:1,errors:[],filters:1,titles:["bravo two","bravo three"]});
  eq("live input identity unchanged",q(v,".ag2-searchinput")===i,true);eq("focus stays in input",doc.activeElement===i,true);
  eq("typed query/selection unchanged",[i.value,i.selectionStart,i.selectionEnd],["bravo",1,3]);
  eq("only matching word highlighted",list(v,".ag2-mark").map((n:any)=>n.textContent),["bravo","bravo"]);
  eq("strip dots reflect filtered data",list(v,".ag2-strip-dot").length,2);
  const chip=list(v,".ag2-chip").find((el:any)=>el.textContent==="Work");chip.click();take().resolve(events);await tick();
  eq("single remaining visible item after filter",visible(v),["bravo two"]);
  const opened:string[]=[];v.ctx.openEditor=(ev:any)=>opened.push(ev.id);q(v,".ag2-event-row").click();eq("one real row click opens its own item",opened,["b"]);
  const clear=list(v,".ag2-chip")[0];clear.click();take().resolve(events);await tick();
  eq("show all restores both items",visible(v),["bravo two","bravo three"]);
 }
 // A rejection from the former request during the newer input's debounce must not paint an error.
 const active=q(v,".ag2-searchinput");send(active,"alpha");drain(timers);const beforeInput=take();send(active,"bravo");beforeInput.reject(new Error("debounce test failure"));await tick();
 if(!characterize)eq("new edit invalidates even before timer fires",errors(v),[]);drain(timers);const live=take();live.reject(new Error("current test failure"));await tick();
 if(!characterize)eq("current read error remains visible",errors(v),["Error: current test failure"]);
 // Navigate to a different view while search is unresolved and verify the old read cannot append a strip.
 send(active,"");drain(timers);const beforeTab=take();nav(v,4);const currentTab=take();currentTab.resolve(events);await tick();
 const pre=v.contentEl.innerHTML;beforeTab.resolve(events);await tick();
 if(!characterize){eq("old read cannot alter current tab",v.contentEl.innerHTML,pre);eq("one stats strip",strips(v),1);}
 // An interrupted day-view load must not append stale progress, including on results-only refresh.
 nav(v,1);const dayOld=take();const d=q(v,".ag2-searchinput");send(d,"bravo");drain(timers);const dayNew=take();dayNew.resolve(events);await tick();
 while(queued.length){take().resolve(events);await tick();}
 const beforeDay=v.contentEl.innerHTML;dayOld.resolve(events);await tick();while(queued.length){take().resolve(events);await tick();}
 if(!characterize){eq("late day result leaves current DOM intact",v.contentEl.innerHTML,beforeDay);eq("one progress bar",list(v,".ag2-todayprogress").length,1);
 eq("unfiltered today progress",[...q(v,".ag2-todayprogress-label").textContent].join(""),"1/1");}
 // Pending before close, then close and reopen same view. No timer/read continuation from prior lifecycle.
 nav(v,0);const beforeClose=take();await v.onClose();const closed=v.contentEl.innerHTML;beforeClose.resolve(events);await tick();
 if(!characterize){eq("closed leaf not mutated",v.contentEl.innerHTML,closed);eq("closed leaf has no interval",intervals.size,0);}
 await v.onOpen();take().resolve(events);await tick();
 if(!characterize){eq("reopen paints latest result",visible(v),["bravo two","bravo three"]);eq("reopen creates one strip",strips(v),1);}
 const f=q(v,".ag2-searchinput");send(f,"alpha");nav(v,3);const month=take();drain(timers);
 if(!characterize)eq("tab render consumes pending search without second read",queued.length,0);
 month.resolve(events);await tick();while(queued.length){take().resolve(events);await tick();}drain(frames);
 if(!characterize){eq("month no strip",strips(v),0);eq("query persisted through switch",q(v,".ag2-searchinput").value,"alpha");
 eq("month title only filtered results",list(v,".ag2-monthpill").map((el:any)=>el.textContent.includes("alpha one")),[true]);}
 await v.onClose();v.contentEl.remove();
 // Simulate close immediately after async onOpen starts (before the onOpen promise settles).
 const fast=factory({});doc.body.append(fast.contentEl);const opening=fast.onOpen(),pending=take();const closing=fast.onClose();
 await Promise.all([opening,closing]);const closedEarly=fast.contentEl.innerHTML;pending.resolve([]);await tick();
 if(!characterize){eq("no interval starts after immediate close",intervals.size,0);eq("no render after immediate close",fast.contentEl.innerHTML,closedEarly);}
 // Exercise the actual plugin cache/notice boundary as well, without altering previous callers' snapshots or rejection contracts.
 delete p.loadEvents;const gates:any[]=[];p.notes.loadAll=()=>new Promise((resolve,reject)=>gates.push({resolve,reject}));
 const snapshot=(xs:any[],bad="")=>({events:xs,unreadable:bad?[{file:"Synthetic.md",heading:bad}]:[],skipped:bad?1:0});
 const dataA=[events[0]],dataB=[events[1]];p.invalidate();notices.length=0;
 const old=p.loadEvents(),olderGate=gates.shift(),fresh=p.loadEvents(),newerGate=gates.shift();
 newerGate.resolve(snapshot(dataB));await fresh;olderGate.resolve(snapshot(dataA,"obsolete"));const oldReturn=await old;
 const cached=await p.loadEvents();
 if(characterize)console.log(JSON.stringify({oldReturn:oldReturn[0].title,cached:cached[0].title,notices}));
 else{eq("current snapshot survives late success",cached,dataB);eq("first consumer retains its own successful result",oldReturn,dataA);
 eq("no obsolete unreadable notice",notices,[]);eq("cache hit needs no read",gates.length,0);}
 // Invalidate between a read and its settlement, first with no newer read to replace it.
 for(const action of ["explicit","file-change"]){p.invalidate();notices.length=0;const old=p.loadEvents(),og=gates.shift();
   if(action==="explicit")p.invalidate();else p.touchCache("Fixture/t.md");og.resolve(snapshot(dataA,"obsolete"));await old;
   const f=p.loadEvents();const fg=gates.shift();
   if(!characterize){eq(action+" invalidation cannot be undone",!!fg,true);eq(action+" stale warning suppressed",notices,[]);}
   fg?.resolve(snapshot(dataB));await f;
 }
 // Newest rejection remains a rejection, old success cannot mask it, and the next read can recover.
 p.invalidate();const a=p.loadEvents(),ag=gates.shift(),b=p.loadEvents(),bg=gates.shift();
 bg.reject(new Error("synthetic current read"));let err="";try{await b;}catch(e){err=String(e);}
 ag.resolve(snapshot(dataA));await a;const recovered=p.loadEvents(),rg=gates.shift();
 if(!characterize){eq("new rejection is not swallowed",err,"Error: synthetic current read");eq("failure recoverable with a new read",!!rg,true);}
 rg?.resolve(snapshot(dataB,"current"));await recovered;
 // Same diagnostic dedupes; a currently clean snapshot resets the signature and permits a later genuine diagnostic.
 if(!characterize){
   eq("genuine current diagnostic visible",notices.filter(s=>s.includes("current")).length,1);
   for(const [heading,count] of [["current",1],["",1],["current",2]]){p.invalidate();const rx=p.loadEvents();gates.shift().resolve(snapshot(dataB,heading));await rx;
      eq("diagnostic dedup/reset "+heading+" "+count,notices.filter(s=>s.includes("current")).length,count);}
   eq("no extra pending reads",gates.length,0);
 }
 if(!characterize)console.log(checks+" registered panel async render checks passed");
}finally{dom.window.close();}
