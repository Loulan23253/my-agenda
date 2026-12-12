// Registered Agenda → actual scheduled 30s callback and same-anchor fresh render. Synthetic RAM only.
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
 ...[7,8,9,10,11,31].map(n=>({...ev("Lab "+n,"09:00:00","10:00:00"), startsAt:iso+String(n).padStart(2,"0")+"T09:00:00",endsAt:iso+String(n).padStart(2,"0")+"T10:00:00"})),
 {...ev("Shop","12:00:00","12:30:00","Home")},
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
const title=(v:any)=>q(v,".ag2-largetitle")?.textContent;
const labels=(v:any)=>qq(v,".ag2-daylabel").map(e=>e.textContent);
const rows=(v:any)=>qq(v,".ag2-event-row").map(e=>e.textContent);
const mark=(v:any,c:string)=>qq(v,".ag2-strip-num."+c).map(n=>n.dataset.ag2Date);
const chips=(v:any)=>qq(v,".ag2-chip").map(e=>[e.textContent,e.classList.contains("off")]);
const dots=(v:any)=>qq(v,".ag2-strip-dot").map(e=>e.parentElement.textContent);
const markState=(v:any)=>[title(v),labels(v),mark(v,"is-today"),mark(v,"is-selected")];
const language=process.env.MYAGENDA_TEST_LANG==="zh",today=language?"今天":"Today",tomorrow=language?"明天":"Tomorrow";
const clockNow=(v:any)=>click(q(v,".ag2-navtoday-btn"));
try {
 clock("23:59:50");const v=await open(),ref=await open();const own=[...workers.values()][0];
 eq("one previous interval per panel",periods,[30000,30000]);eq("opened in default Agenda",q(v,".ag2-navitem.active")?.textContent,q(v,".ag2-navitem")?.textContent);
 for (const u of [v,ref]){
   const hidden=qq(u,".ag2-chip").find(n=>n.textContent==="Home");await click(hidden);
   input(u,"Lab");timers();await tick();
 }
 const search=q(v,".ag2-searchinput");search.focus();search.setSelectionRange(1,2);
 const priorRows=rows(v),priorDots=dots(v),priorChips=chips(v);eq("row filter",priorRows.length,8);
 eq("first two groups before midnight",labels(v).slice(0,2),[today,tomorrow]);eq("header before midnight",title(v),today);
 const selectors=[".ag2-largetitle",".ag2-searchinput",".ag2-strip-num",".ag2-results",".ag2-body",".ag2-daygroup",".ag2-daylabel",".ag2-daycount",".ag2-event-row",".ag2-event-title",".ag2-mark",".ag2-chip"];
 const nodes=selectors.map(s=>qq(v,s));assert.ok(nodes.every(ns=>ns.length>0));q(v,".ag2-results").scrollTop=123;
 const fresh=async()=>{await nav(ref,0);};
 for(const [inst,key,ri] of [
  ["2026-12-08T00:00:05","2026-12-08",1],["2026-12-08T18:00:00","2026-12-08",1],
  ["2026-12-10T12:00:00","2026-12-10",3],["2027-01-01T00:00:05","",6],
  ["2026-12-06T12:00:00","",-1],["2026-12-07T00:00:01","2026-12-07",0],
  ["2026-12-14T00:00:00","",-1],["2027-12-07T13:00:00","",-1]
 ] as const){
   const r=reads;clock(inst);own();
   eq(inst+" reads during tick",reads,r);eq(inst+" today marker",mark(v,"is-today"),key?[key]:[]);
   eq(inst+" selected unchanged",mark(v,"is-selected"),["2026-12-07"]);
   eq(inst+" rows unchanged",rows(v),priorRows);eq(inst+" dots unchanged",dots(v),priorDots);eq(inst+" chips unchanged",chips(v),priorChips);
   eq(inst+" number of Today groups",labels(v).filter(l=>l===today).length,ri<0?0:1);if(ri>=0)eq(inst+" Today group",labels(v)[ri],today);
   eq(inst+" header literal",title(v)===today,ri===0);eq(inst+" retained scroll",q(v,".ag2-results").scrollTop,123);
   eq(inst+" focus/caret/selection",[doc.activeElement===search,search.selectionStart,search.selectionEnd,search.value],[true,1,2,"Lab"]);
   for (const [i,s] of selectors.entries()){const curr=qq(v,s);eq(inst+" same nodes for "+s,curr.length===nodes[i].length&&curr.every((n,k)=>n===nodes[i][k]),true);}
   await fresh();eq(inst+" exact relative/absolute localized captions match fresh registered render",markState(v),markState(ref));
 }
 // Leap / month / year rollover, both configured week starts, clock moving forward and backward.
 for(const [a,b] of [["2026-12-31","2027-01-01"],["2028-02-28","2028-02-29"],["2026-12-12","2026-12-13"],["2028-03-01","2028-02-29"]]){
   p.settings.weekStart=0;clock(a+"T23:59:59");await clockNow(v);await clockNow(ref);clock(b+"T00:00:01");own();await fresh();
   eq(a+" to "+b+" same anchor fresh",markState(v),markState(ref));eq(a+" retained selected date",mark(v,"is-selected"),[a]);eq(a+" caption no longer Today",title(v)===today,false);
 }
 p.settings.weekStart=1;
 // Navigate and search; clock refresh never creates groups or resurrects filtered events.
 clock("2026-12-07T23:59:59");await clockNow(v);await arrow(v,1);
 eq("user-selected tomorrow is not yet Today",title(v)===today,false);
 input(v,"missing phrase");timers();await tick();const empty=q(v,".ag2-empty");assert.ok(empty);
 clock("2026-12-08T00:00:01");own();eq("selected future date enters Today",title(v),today);
 eq("identical empty state and no fake groups",[q(v,".ag2-empty")===empty,labels(v).length],[true,0]);
 // The header exists before the results. A delayed read resolving after midnight paints a
 // consistent caption/strip/groups without waiting for a later tick. Stale reads cannot publish.
 clock("2026-12-07T23:59:59");await clockNow(v);
 input(v,"Lab");timers();await tick();const gates:Function[]=[];
 v.ctx.loadEvents=()=>new Promise(resolve=>{reads++;gates.push(resolve);});
 v.rerender();const old=gates.shift()!;v.rerender();const latest=gates.shift()!;
 clock("2026-12-08T00:00:01");latest(fixtures);await tick();
 eq("settle across midnight fixes header without tick",title(v)===today,false);
 eq("settle across midnight fixes labels",labels(v)[1],today);eq("settle across midnight fixes strip",mark(v,"is-today"),["2026-12-08"]);
 const snapshotAfter=markState(v);old([]);await tick();eq("stale older results have no effect",markState(v),snapshotAfter);
 // A tick may also land before a read resolves. It may refresh existing header; no false rows/dots.
 clock("2026-12-07T23:59:00");await clockNow(v);const pending=gates.shift()!;
 clock("2026-12-08T00:00:04");own();eq("header changes even while waiting",title(v)===today,false);eq("pending empty visual",[labels(v),mark(v,"is-today")],[[],[]]);
 pending(fixtures);await tick();eq("consistent after settlement and same-day repeated tick",markState(v),snapshotAfter);
 v.ctx.loadEvents=load;const holder=v.contentEl.parentElement;v.contentEl.remove();clock("2026-12-09T00:00:40");own();eq("detached timer inert",markState(v),snapshotAfter);holder.append(v.contentEl);own();
 eq("reattached catches up",mark(v,"is-today"),["2026-12-09"]);const closed=markState(v);await v.onClose();
 clock("2026-12-07T12:00:01");own();eq("closed timer inert",markState(v),closed);await v.onOpen();await tick();
 const reopened=markState(v);clock("2026-12-08T00:00:08");own();eq("old callback cannot mutate reopened view",markState(v),reopened);
 [...workers.values()].at(-1)!();eq("new timer works",mark(v,"is-today"),["2026-12-08"]);
 await v.onClose();await ref.onClose();eq("intervals removed",workers.size,0);
 eq("synthetic monthly Markdown, settings and sync counters unaffected",snapshot(),before);
 console.log(checks+" registered Agenda midnight clock-label checks passed.");
} finally {globalThis.Date=RealDate;dom.window.close();}
