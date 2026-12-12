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
const fixtures=[ev("Lab","10:00:00","11:00:00"),ev("Shop","12:00:00","12:30:00","Home"),
 {...ev("Next Lab","10:00:00"),startsAt:"2026-12-08T10:00:00",endsAt:"2026-12-08T11:00:00"}];
await p.notes.saveChanges(fixtures,await p.notes.loadAll());
let reads=0;const load=async()=>{reads++;return (await p.notes.loadAll()).events;};p.loadEvents=load;p.pendingLocalCount=()=>0;
const snapshot=()=>JSON.stringify([[...files],[...dirs],writes,settingWrites,syncs,notices,p.settings]);const before=snapshot();
const open=async()=>{const v=factory!({});doc.body.append(v.contentEl);await v.onOpen();await tick();return v;};
const q=(v:any,s:string)=>v.contentEl.querySelector(s),qq=(v:any,s:string)=>[...v.contentEl.querySelectorAll(s)];
const click=async(n:any)=>{assert.ok(n);n.click();await tick();};const nav=(v:any,i:number)=>click(qq(v,".ag2-navitem")[i]);
const arrow=(v:any,i:number)=>click(qq(v,".ag2-tb-arrow")[i]);const label=(v:any)=>q(v,".ag2-todayprogress-label");
let checks=0;const eq=(name:string,a:any,b:any)=>{assert.deepEqual(a,b,name);checks++;};
const input=(v:any,query:string)=>{const i=q(v,".ag2-searchinput");i.value=query;i.focus();i.dispatchEvent(new w.Event("input",{bubbles:true}));return i;};
const title=(v:any)=>q(v,".ag2-largetitle")?.textContent;
const num=(v:any,c:string,k:string)=>qq(v,"."+c+"."+k).map(n=>n.textContent);
const blocks=(v:any)=>qq(v,".ag2-block-title").map(n=>n.textContent);
const dots=(v:any)=>qq(v,".ag2-strip-dot,.ag2-minical-dot").map(n=>n.parentElement.textContent);
const line=(v:any)=>q(v,".ag2-nowline");
const state=(v:any)=>[title(v),num(v,"ag2-strip-num","is-today"),num(v,"ag2-strip-num","is-selected"),
 num(v,"ag2-minical-num","is-today"),num(v,"ag2-minical-num","is-selected"),
 qq(v,".ag2-grid-colhead.is-today").map(n=>n.textContent),Boolean(line(v))];
try{
 clock("23:59:50");const v=await open(),ref=await open();await nav(v,1);await nav(ref,1);
 const today=title(v);eq("selected current day has Today caption",today,q(v,".ag2-navtoday-btn").textContent);
 eq("both registered interval durations",periods,[30000,30000]);
 eq("selected/current strip at open",[num(v,"ag2-strip-num","is-selected"),num(v,"ag2-strip-num","is-today")],[["7"],["7"]]);
 eq("one current header/line initially",[qq(v,".ag2-grid-colhead.is-today").length,qq(v,".ag2-nowline").length],[1,1]);
 input(v,"Lab");timers();await tick();const search=q(v,"input[type=search]");search.focus();search.setSelectionRange(1,3);
 const cls=[".ag2-largetitle",".ag2-strip-num.is-selected",".ag2-minical-num.is-selected",".ag2-grid-body",".ag2-grid-col",".ag2-grid-block",".ag2-chip",".ag2-searchinput"];
 const original=cls.map(c=>q(v,c));assert.ok(original.every(Boolean));const originalDots=dots(v);const body=q(v,".ag2-grid-body");body.scrollTop=33;
 const own=[...workers.values()][0],r=reads;clock("2026-12-08T00:00:10");own();
 eq("local midnight removes relative Today label",title(v)!==today,true);
 eq("anchor not advanced",num(v,"ag2-strip-num","is-selected"),["7"]);
 eq("strip highlights new local day",num(v,"ag2-strip-num","is-today"),["8"]);
 eq("sidebar still selects old date, outlines new", [num(v,"ag2-minical-num","is-selected"),num(v,"ag2-minical-num","is-today")],[["7"],["8"]]);
 eq("current header cleared",qq(v,".ag2-grid-colhead.is-today").length,0);eq("old column has no red line",line(v),null);
 eq("R33 progress for old day removed",label(v),null);eq("filtered old day's events remain",blocks(v),["Lab"]);
 eq("original event dots",dots(v),originalDots);eq("no data reload on tick",reads,r);
 for(let i=0;i<cls.length;i++)eq("keep node "+cls[i],q(v,cls[i])===original[i],true);
 eq("keep user focus, selection, and search",[doc.activeElement===search,search.selectionStart,search.selectionEnd,search.value],[true,1,3,"Lab"]);
 eq("preserve scroll position",body.scrollTop,33);eq("no second timer allocated",workers.size,2);
 await nav(ref,2);await nav(ref,1);eq("matches fresh render of same day across all clock indicators",state(v),state(ref));
 // Clock jumps forwards/backwards; a formerly future selected day can become today without navigating.
 for(const [instant,match] of [["2026-12-08T12:00:00",false],["2026-12-30T13:00:00",false],["2027-01-01T00:03:00",false],["2026-12-07T00:00:30",true],["2026-12-07T14:30:30",true],["2026-12-06T23:59:50",false]] as const){
  clock(instant);const n=reads;own();eq("no data read at "+instant,reads,n);
  eq("one or no red line at "+instant,qq(v,".ag2-nowline").length,match?1:0);
  eq("correct current column at "+instant,qq(v,".ag2-grid-colhead.is-today").length,match?1:0);
  eq("constant selection at "+instant,num(v,"ag2-strip-num","is-selected"),["7"]);
  if(match){const d=new Date();const top=(d.getHours()*3600+d.getMinutes()*60+d.getSeconds())/86400*100;
    eq("red marker follows seconds",Math.abs(parseFloat(line(v).style.top)-top)<1e-10,true);}
  await nav(ref,2);await nav(ref,1);eq("same current markers as fresh "+instant,state(v),state(ref));
 }
 eq("no progress invented by clock jump",label(v),null);
 // Calendar year edge (including same day-of-month in different years).
 clock("2026-12-31T23:59:50");await click(q(v,".ag2-navtoday-btn"));await click(q(ref,".ag2-navtoday-btn"));
 eq("year end selected",num(v,"ag2-strip-num","is-selected"),["31"]);const yearNodes=qq(v,".ag2-minical-num");const rd=reads;
 clock("2027-01-01T00:00:10");own();eq("year edge no read",reads,rd);eq("Jan 1 highlighted in visible strip",num(v,"ag2-strip-num","is-today"),["1"]);
 eq("selected Dec remains after NY",num(v,"ag2-strip-num","is-selected"),["31"]);eq("same mini calendar nodes",qq(v,".ag2-minical-num").every((n,i)=>n===yearNodes[i]),true);
 await nav(ref,2);await nav(ref,1);eq("Jan 1 emphasis no false Dec 1",state(v),state(ref));
 clock("2027-12-31T12:00:00");own();eq("same month/day other year never today",Boolean(line(v)),false);eq("year outside both minis",num(v,"ag2-minical-num","is-today"),[]);
 // Rerender starts before midnight; latest async result arrives after it. No retired result may repaint a new grid.
 clock("2026-12-07T23:59:50");await click(q(v,".ag2-navtoday-btn"));let gates:any[]=[];
 v.ctx.loadEvents=()=>new Promise(resolve=>{reads++;gates.push(resolve);});v.rerender();const stale=gates.shift();input(v,"Lab");timers();const latest=gates.shift();
 clock("2026-12-08T00:00:10");own();eq("pending view has no stale Today header",title(v)!==today,true);eq("no grid created while loading",q(v,".ag2-grid-body"),null);
 latest(fixtures);await tick();stale([]);await tick();const currentGrid=q(v,".ag2-grid-body");own();
 eq("latest body has correct anchor",num(v,"ag2-strip-num","is-selected"),["7"]);eq("latest strip correct after race",num(v,"ag2-strip-num","is-today"),["8"]);
 eq("late old response cannot empty grid",blocks(v),["Lab"]);eq("latest body not replaced after tick",q(v,".ag2-grid-body")===currentGrid,true);
 v.ctx.loadEvents=load;const held=state(v);await v.onClose();clock("2026-12-07T12:00:00");own();eq("retired timer cannot repaint closed view",state(v),held);
 await v.onOpen();await tick();const reopened=state(v);clock("2026-12-08T00:00:00");own();eq("retired timer cannot repaint reopened view",state(v),reopened);
 [...workers.values()].at(-1)!();eq("current timer refreshes reopened panel",num(v,"ag2-strip-num","is-today"),["8"]);
 await v.onClose();await ref.onClose();eq("all timers cleared",workers.size,0);eq("no notes/settings/sync changes",snapshot(),before);
 console.log(checks+" registered Day rollover indicator checks passed (actual timer, RAM notes, civil calendar, retained DOM and stale callbacks).");
} finally {globalThis.Date=RealDate;dom.window.close();}
