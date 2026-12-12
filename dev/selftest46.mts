// Registered Week + captured 30s clock; compare to fresh Week at the same, unchanged anchor.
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
const fixtures=[ev("Lab","10:00:00","11:00:00"),ev("Shop","12:00:00","12:30:00","Home"),
 {...ev("Next Lab","10:00:00"),startsAt:"2026-12-08T10:00:00",endsAt:"2026-12-08T11:00:00"}];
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
const num=(v:any,c:string,k:string)=>qq(v,"."+c+"."+k).map(n=>n.textContent);
const blocks=(v:any)=>qq(v,".ag2-block-title").map(n=>n.textContent);
const dots=(v:any)=>qq(v,".ag2-strip-dot,.ag2-minical-dot").map(n=>n.parentElement.textContent);
const line=(v:any)=>q(v,".ag2-nowline");
const marks=(v:any)=>[title(v),num(v,"ag2-strip-num","is-selected"),num(v,"ag2-strip-num","is-today"),
 qq(v,".ag2-grid-colhead.is-today").map(n=>n.textContent),qq(v,".ag2-nowline").length];
const fresh=async(v:any)=>{await nav(v,1);await nav(v,2);};
const verifyLine=(v:any,context:string)=>{
 const one=line(v),date=new Date();
 eq(context+": single marker",qq(v,".ag2-nowline").length,1);
 eq(context+": child of original spanning wrapper",one?.parentElement===q(v,".ag2-grid-body > .ag2-grid-cols"),true);
 eq(context+": second-precision position",Math.abs(parseFloat(one?.style.top)-(date.getHours()*3600+date.getMinutes()*60+date.getSeconds())/86400*100)<1e-9,true);
};
try {
 clock("23:59:50");const v=await open(),ref=await open();await nav(v,2);await nav(ref,2);
 const own=[...workers.values()][0], panel=q(v,".ag2-grid-body"), overdue=line(v);
 eq("single interval per panel",periods,[30000,30000]);eq("initial Monday",num(v,"ag2-strip-num","is-today"),["7"]);
 eq("initial minute geometry retained",Math.abs(parseFloat(overdue.style.top)-(23*60+59)/1440*100)<1e-9,true);
 const search=input(v,"Lab");timers();await tick();search.focus();search.setSelectionRange(0,2);
 const cls=[".ag2-largetitle",".ag2-datestrip",".ag2-strip-num.is-selected",".ag2-grid-body",".ag2-grid-colhead",
 ".ag2-grid-col",".ag2-grid-block",".ag2-chip",".ag2-searchinput",".ag2-nowline"];
 const nodes=cls.map(s=>q(v,s));assert.ok(nodes.every(Boolean));q(v,".ag2-grid-body").scrollTop=137;
 const initialBlocks=blocks(v),initialDots=dots(v);eq("query filters the visible week",initialBlocks,["Lab","Next Lab"]);
 const beforeReads=reads;clock("2026-12-08T00:00:10");own();
 eq("strip moves to Tuesday",num(v,"ag2-strip-num","is-today"),["8"]);
 eq("Tuesday column alone now marked",qq(v,".ag2-grid-colhead.is-today").map(n=>qq(v,".ag2-grid-colhead").indexOf(n)),[1]);
 eq("selected anchor remains Monday",num(v,"ag2-strip-num","is-selected"),["7"]);
 for(let i=0;i<cls.length;i++)eq("preserved DOM "+cls[i],q(v,cls[i])===nodes[i],true);
 eq("no reload on midnight",reads,beforeReads);eq("focused input selection and value retained",[doc.activeElement===search,search.selectionStart,search.selectionEnd,search.value],[true,0,2,"Lab"]);
 eq("scroll remained in grid",q(v,".ag2-grid-body").scrollTop,137);eq("event dots undisturbed",dots(v),initialDots);eq("filtered blocks unchanged",blocks(v),initialBlocks);
 verifyLine(v,"midnight within selected week");await fresh(ref);eq("matches fresh same-anchor visual markers",marks(v),marks(ref));
 // Includes jumping completely outside the week in either direction, back into it and
 // to the same month/day in a different year. At most one spanning red line at all times.
 for(const [instant,n] of [["2026-12-13T23:59:55","13"],["2026-12-14T00:00:12",""],["2026-12-15T16:00:37",""],["2026-12-06T23:59:58",""],
   ["2026-12-07T00:00:32","7"],["2026-12-07T14:12:43","7"],["2027-12-07T14:13:44",""]] as const){
   const r=reads,l=line(v);clock(instant);own();
   eq(instant+" unchanged selected date",num(v,"ag2-strip-num","is-selected"),["7"]);
   eq(instant+" strip today",num(v,"ag2-strip-num","is-today"),n?[n]:[]);
   eq(instant+" grid header count",qq(v,".ag2-grid-colhead.is-today").length,n?1:0);
   if(n){verifyLine(v,instant);if(l)eq(instant+" reuse active line",line(v)===l,true);}
   else eq(instant+" outside week; no marker",line(v),null);
   eq(instant+" no load",reads,r);await fresh(ref);eq(instant+" fresh render oracle",marks(v),marks(ref));
 }
 // Non-navigational timer also works when the user explicitly selected a future week.
 clock("2026-12-13T23:59:55");await arrow(v,1);await arrow(ref,1);eq("future week no now marker",line(v),null);
 clock("2026-12-14T00:00:10");own();await fresh(ref);eq("future week becomes current",marks(v),marks(ref));verifyLine(v,"enter selected future week");
 // User-configured Sunday start: Saturday -> Sunday leaves the original week; year edge may instead stay inside it.
 const originalStart=p.settings.weekStart;p.settings.weekStart=0;
 for(const [a,b,inWeek] of [["2026-12-12T23:59:50","2026-12-13T00:00:05",false],["2026-12-31T23:59:50","2027-01-01T00:00:05",true]] as const){
   clock(a);await click(q(v,".ag2-navtoday-btn"));await click(q(ref,".ag2-navtoday-btn"));
   const anchor=num(v,"ag2-strip-num","is-selected"),range=title(v);clock(b);own();await fresh(ref);
   eq(b+" anchor same",num(v,"ag2-strip-num","is-selected"),anchor);eq(b+" week title same",title(v),range);
   eq(b+" Sunday's week vs independent fresh",marks(v),marks(ref));eq(b+" marker present",!!line(v),inWeek);
 }
 p.settings.weekStart=originalStart;
 // An in-flight results read creates no old grid or date strips on a tick. Late data
 // may not replace the new filtered week or resurrect stale markers.
 clock("2026-12-07T23:59:56");await click(q(v,".ag2-navtoday-btn"));
 const gates:Function[]=[];v.ctx.loadEvents=()=>new Promise(resolve=>{reads++;gates.push(resolve);});v.rerender();const older=gates.shift()!;
 input(v,"Lab");timers();const latest=gates.shift()!;clock("2026-12-08T00:00:06");own();
 eq("no geometry synthesized while waiting",q(v,".ag2-grid-body"),null);latest(fixtures);await tick();older([]);await tick();const stable=q(v,".ag2-grid-body");own();
 eq("latest result week and current day",[num(v,"ag2-strip-num","is-selected"),num(v,"ag2-strip-num","is-today")],[["7"],["8"]]);
 eq("late result keeps filtered events",blocks(v),initialBlocks);eq("timer did not rebuild settled body",q(v,".ag2-grid-body")===stable,true);
 v.ctx.loadEvents=load;const attachedParent=v.contentEl.parentElement;v.contentEl.remove();const detached=marks(v);clock("2026-12-14T04:10:20");own();
 eq("detached panel not mutated",marks(v),detached);attachedParent.append(v.contentEl);own();eq("reattached week catches up; no red line",line(v),null);
 // A callback captured before close must not mutate a reopened view.
 const held=marks(v);await v.onClose();clock("2026-12-07T02:00:20");own();eq("closed callback does nothing",marks(v),held);
 await v.onOpen();await tick();const re=marks(v);clock("2026-12-08T00:00:10");own();eq("retired timer ignored after reopening",marks(v),re);
 [...workers.values()].at(-1)!();eq("new timer moves highlight",num(v,"ag2-strip-num","is-today"),["8"]);
 await v.onClose();await ref.onClose();eq("all intervals removed",workers.size,0);eq("no sync, settings, notice, or storage change",snapshot(),before);
 console.log(checks+" registered Week rollover indicator checks passed (actual timer, fresh-render oracle, two week starts, retained DOM, RAM only).");
} finally {globalThis.Date=RealDate;dom.window.close();}
