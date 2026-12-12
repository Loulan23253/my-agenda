// Registered Month → actual 30s callback and same-anchor fresh render. Synthetic RAM only.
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
const timers=()=>{for(const [n,cb] of [...debounces]){debounces.delete(n);cb();}};
const ev=(id:string,a:string,b?:string,category="Work")=>({id,title:id,category,startsAt:day+"T"+a,...(b?{endsAt:day+"T"+b}:{}),isAllDay:false});
const iso="2026-12-";
const fixtures=[
 ...[1,7,8,9,10,11,31].map(n=>({...ev("Lab "+n,"09:00:00","10:00:00"), startsAt:iso+String(n).padStart(2,"0")+"T09:00:00",endsAt:iso+String(n).padStart(2,"0")+"T10:00:00"})),
 {...ev("Shop","12:00:00","12:30:00","Home")},
 ...["B", "C", "D", "E"].map(c=>({...ev("Lab "+c,"14:00:00","16:00:00"),startsAt:"2026-12-31T14:00:00",endsAt:"2026-12-31T16:00:00"})),
 {...ev("Lab NY","09:00:00","10:00:00"),startsAt:"2027-01-01",endsAt:"2027-01-02",isAllDay:true},
 {...ev("Lab Jan2","09:00:00","10:00:00"),startsAt:"2027-01-02T09:00:00",endsAt:"2027-01-02T10:00:00"},
];
await p.notes.saveChanges(fixtures,await p.notes.loadAll());
let reads=0;const load=async()=>{reads++;return (await p.notes.loadAll()).events;};p.loadEvents=load;p.pendingLocalCount=()=>0;
const snapshot=()=>JSON.stringify([[...files],[...dirs],writes,settingWrites,syncs,notices,p.settings]);const before=snapshot();
const open=async()=>{const v=factory!({});doc.body.append(v.contentEl);await v.onOpen();await tick();return v;};
const q=(v:any,s:string)=>v.contentEl.querySelector(s),qq=(v:any,s:string)=>[...v.contentEl.querySelectorAll(s)];
const click=async(n:any)=>{assert.ok(n);n.click();await tick();};const nav=(v:any,i:number)=>click(qq(v,".ag2-navitem")[i]);
const arrow=(v:any,i:number)=>click(qq(v,".ag2-tb-arrow")[i]);
let checks=0;const eq=(name:string,a:any,b:any)=>{assert.deepEqual(a,b,name);checks++;};
const input=(v:any,query:string)=>{const i=q(v,".ag2-searchinput");i.value=query;i.focus();i.dispatchEvent(new w.Event("input",{bubbles:true}));return i;};
const cells=(v:any)=>qq(v,".ag2-monthcell");
const classAt=(v:any,selector:string)=>cells(v).map((c,i)=>c.matches(selector)?i:-1).filter(i=>i!==-1);
const marker=(v:any)=>classAt(v,".is-today");
const selection=(v:any)=>cells(v).flatMap((c,i)=>c.querySelector(".is-selected")?[i]:[]);
const monthCaption=(v:any)=>q(v,".ag2-largetitle")?.textContent;
const displayDates=(v:any)=>cells(v).map(c=>[c.querySelector(".ag2-monthday")?.textContent,c.classList.contains("is-other")]);
const nowButton=(v:any)=>click(q(v,".ag2-navtoday-btn"));
// Independently compute a selected month's 42 local calendar dates: don't consume the new DOM attribute.
const gridKeys=(anchor:string,start:number)=>{
 const month=new RealDate(anchor.slice(0,7)+"-01T12:00:00");
 const delta=(month.getDay()-start+7)%7;
 return Array.from({length:42},(_,i)=>{const d=new RealDate(month);d.setDate(1-delta+i);
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
};
const capture=(v:any)=>[monthCaption(v),displayDates(v),marker(v),selection(v),qq(v,".ag2-monthpill").map(p=>p.textContent)];
try {
 clock("2026-12-31T23:59:50");const v=await open(),ref=await open(),own=[...workers.values()][0];
 eq("one scheduled clock each",periods,[30000,30000]);
 for(const u of [v,ref]){await nav(u,3);await click(qq(u,".ag2-chip").find(n=>n.textContent==="Home"));input(u,"Lab");timers();await tick();}
 const anchor="2026-12-31", keys=gridKeys(anchor,p.settings.weekStart);
 eq("full December grid",cells(v).length,42);eq("initial today",marker(v).map(i=>keys[i]),[anchor]);
 eq("initial selected day",selection(v).map(i=>keys[i]),[anchor]);
 const more=q(v,".ag2-monthmore");await click(more);
 const opened=q(v,".ag2-month-open");assert.ok(opened);
 const pill=opened.querySelector(".ag2-monthpill");pill.dispatchEvent(new w.Event("dragstart",{bubbles:true}));
 const search=q(v,".ag2-searchinput");search.focus();search.setSelectionRange(1,2);
 q(v,".ag2-results").scrollTop=137;
 const selectors=[".ag2-largetitle",".ag2-monthgrid",".ag2-monthcell",".ag2-monthday",".ag2-monthpill",".ag2-monthmore",".ag2-chip",".ag2-searchinput"];
 const original=selectors.map(s=>qq(v,s));
 const fixed={title:monthCaption(v),days:displayDates(v),pills:qq(v,".ag2-monthpill").map(n=>n.textContent),chips:qq(v,".ag2-chip").map(n=>n.className)};
 // Include dates not in this grid and matching day numbers in a different month/year.
 for (const when of ["2027-01-01T00:00:03","2027-01-01T12:30:00","2027-01-03T11:00:00","2027-02-01T12:00:00","2025-12-31T00:00:01","2026-12-01T11:00:00","2026-11-30T11:00:00","2026-12-31T22:00:00"]){
   clock(when);const oldReads=reads;own();
   const target=when.slice(0,10);eq(when+" highlights correct cell indices",marker(v),keys.flatMap((k,i)=>k===target?[i]:[]));
   eq(when+" selection doesn't follow clock",selection(v).map(i=>keys[i]),[anchor]);
   eq(when+" no event reads",reads,oldReads);
   eq(when+" title/month/pills/filter unchanged",{title:monthCaption(v),days:displayDates(v),pills:qq(v,".ag2-monthpill").map(n=>n.textContent),chips:qq(v,".ag2-chip").map(n=>n.className)},fixed);
   eq(when+" kept expanded cell",q(v,".ag2-month-open")===opened,true);eq(when+" kept drag source",pill.classList.contains("is-dragging"),true);
   eq(when+" retained search/caret/focus/scroll",[search.value,search.selectionStart,search.selectionEnd,doc.activeElement===search,q(v,".ag2-results").scrollTop],["Lab",1,2,true,137]);
   for(const [i,s] of selectors.entries()){const curr=qq(v,s);eq(when+" unchanged nodes "+s,curr.length===original[i].length&&curr.every((n,j)=>n===original[i][j]),true);}
   const obs=new w.MutationObserver(noop);obs.observe(v.contentEl,{attributes:true,subtree:true,characterData:true,childList:true});own();
   eq(when+" same-date tick doesn't mutate",obs.takeRecords().length,0);obs.disconnect();
   await nav(ref,3);eq(when+" fresh same-anchor render",capture(v),capture(ref));
 }
 pill.dispatchEvent(new w.Event("dragend",{bubbles:true}));
 eq("original pill dragend still works",pill.classList.contains("is-dragging"),false);
 await click(more);eq("original more toggle still works",q(v,".ag2-month-open"),null);
 const edits:any[]=[];v.ctx.openEditor=(...args:any[])=>edits.push(args);
 await click(pill);eq("old pill opens original event",edits.pop()[0].title,pill.title);
 await click(cells(v)[keys.indexOf("2027-01-01")]);eq("spillover click targets actual date",edits.pop().slice(0,2),[null,"2027-01-01"]);
 for (const [start,selected,b] of [[0,"2028-02-28","2028-02-29"],[1,"2028-02-29","2028-03-01"],[0,"2026-03-08","2026-03-09"],[1,"2026-11-01","2026-10-31"]] as const){
   p.settings.weekStart=start;clock(selected+"T23:59:56");await nowButton(v);await nowButton(ref);clock(b+"T00:00:02");own();await nav(ref,3);
   const local=gridKeys(selected,start);eq(selected+" -> "+b+" explicit day",marker(v).map(i=>local[i]),[b]);eq(selected+" selected retained",selection(v).map(i=>local[i]),[selected]);eq(selected+" matches fresh",capture(v),capture(ref));
 }
 p.settings.weekStart=1;clock("2026-12-31T23:59:55");await nowButton(v);await nowButton(ref);
 input(v,"nothing matches");timers();await tick();
 eq("no pills after no-match query",qq(v,".ag2-monthpill").length,0);
 clock("2027-01-01T00:00:05");own();eq("empty month calendar still updates",marker(v).map(i=>keys[i]),["2027-01-01"]);
 eq("no phantom events in empty results",qq(v,".ag2-monthpill").length,0);
 // Late loads and tab changes must not retain or paint an obsolete Month grid.
 const gates:Function[]=[];v.ctx.loadEvents=()=>new Promise(resolve=>{reads++;gates.push(resolve);});
 clock("2026-12-31T23:59:55");v.rerender();const stale=gates.shift()!;
 v.rerender();const newest=gates.shift()!;clock("2027-01-01T00:00:05");own();
 eq("pending tick doesn't manufacture a grid",cells(v).length,0);newest(fixtures);await tick();
 eq("late load captures current local day",marker(v).map(i=>keys[i]),["2027-01-01"]);
 const settled=cells(v)[0];stale([]);await tick();eq("superseded load can't replace latest grid",settled===cells(v)[0],true);
 v.ctx.loadEvents=load;const parent=v.contentEl.parentElement;v.contentEl.remove();clock("2027-01-02T00:00:05");own();
 eq("detached grid not touched",marker(v).map(i=>keys[i]),["2027-01-01"]);parent.append(v.contentEl);own();
 eq("re-attached grid catches up",marker(v).map(i=>keys[i]),["2027-01-02"]);
 await v.onClose();clock("2027-01-03T12:00:00");own();eq("closed tick cannot mutate",marker(v).map(i=>keys[i]),["2027-01-02"]);
 await v.onOpen();await tick();eq("reopen fresh on same anchor",marker(v).map(i=>keys[i]),["2027-01-03"]);
 clock("2027-01-02T12:00:00");own();eq("old callback cannot paint reopened Month",marker(v).map(i=>keys[i]),["2027-01-03"]);
 const current=[...workers.values()].at(-1)!;current();eq("new callback active",marker(v).map(i=>keys[i]),["2027-01-02"]);
 await nav(v,4);const stats=q(v,".ag2-results"),statsHTML=stats.innerHTML;clock("2027-01-03T12:00:00");current();
 eq("Stats untouched",stats.innerHTML,statsHTML);eq("no Month grid in Stats",cells(v).length,0);
 await v.onClose();await ref.onClose();eq("all clocks cleared",workers.size,0);
 eq("RAM files, settings, writes and sync untouched",snapshot(),before);
 console.log(checks+" registered Month midnight today-marker checks passed.");
} finally {globalThis.Date=RealDate;dom.window.close();}
