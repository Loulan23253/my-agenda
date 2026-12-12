// Cancelled blank-slot selection in actual registered Day and Week panels.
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
let reads=0;
p.loadEvents=async()=>{reads++;return (await p.notes.loadAll()).events;};p.pendingLocalCount=()=>0;
const snap=()=>JSON.stringify([[...files],[...dirs],writes,settingWrites,syncs,p.settings,notices,reads]);
let checks=0;
const eq=(name:string,a:any,b:any)=>{assert.deepEqual(a,b,name);checks++;};
clock("2026-12-07T09:00:00");
await p.notes.saveChanges([{id:"boundary",title:"Existing appointment",startsAt:"2026-12-07T08:00:00",endsAt:"2026-12-07T08:45:00"}],await p.notes.loadAll());
try{
 for(const nav of [1,2]){
  const v=factory!({});doc.body.append(v.contentEl);await v.onOpen();v.contentEl.querySelectorAll(".ag2-navitem")[nav].click();await later();
  const all=Array.from(v.contentEl.querySelectorAll(".ag2-grid-col")) as HTMLElement[];
  eq("day/week columns",all.length,nav===1?1:7);
  const col=all[nav===1?0:2], day=nav===1?"2026-12-07":"2026-12-09";
  col.getBoundingClientRect=()=>({x:0,y:0,top:0,left:0,right:100,bottom:1440,width:100,height:1440,toJSON(){return {};}});
  const calls:any[]=[];v.ctx.openEditor=(...args:any[])=>{calls.push(args);};
  const snapshot=snap(), timerCount=ticks.size;
  let device="mouse";
  const fire=(type:string,y:number,id=1,primary=true,button=0)=>{
   const e=new w.MouseEvent(type,{bubbles:true,cancelable:true,button,clientX:50,clientY:y});
   Object.defineProperties(e,{isPrimary:{value:primary},pointerId:{value:id},pointerType:{value:device}});col.dispatchEvent(e);};
  const active=()=>col.querySelectorAll(".ag2-create-drag").length;
  const tap=(y:number,id=2)=>{fire("pointerdown",y,id);fire("pointerup",y,id);fire("click",y,id);};
  const args=(a:string,b?:string)=>[null,day,a,b];
  for(const [a,b,kind] of [[600,660,"mouse"],[720,570,"pen"],[630,645,"touch"]] as const){
   device=kind;calls.length=0;
   fire("pointerdown",a);fire("pointermove",b);
   eq("selection preview exists before cancellation",active(),1);
   fire("pointercancel",b);eq("cancelled drag does not request editor",calls,[]);
   eq("selection preview removed",active(),0);
   fire("pointermove",840);fire("pointerup",840);fire("pointercancel",840);
   eq("stale trailing events do not reopen or revive preview",[active(),calls.length],[0,0]);
   tap(755);eq("next independent tap opens correct start once",calls,[args("12:30")]);
   tap(785);eq("second tap remains normal",calls,[args("12:30"),args("13:00")]);
  }
  calls.length=0;device="touch";
  fire("pointerdown",600);fire("pointermove",611);eq("preactivation no preview",active(),0);
  fire("pointercancel",1180);eq("preactivation cancel no open",calls,[]);
  tap(600);eq("tap after preactivation cancel",calls,[args("10:00")]);
  for(const [a,b,hs,he] of [[600,660,"10:00","11:00"],[720,650,"10:45","12:00"]] as const){
   calls.length=0;device="mouse";fire("pointerdown",a);fire("pointermove",b);fire("pointerup",b);
   eq("successful drag opens exact snapped interval",calls,[args(hs,he)]);
   eq("successful drag removes preview",active(),0);fire("click",b);
   eq("normal post-drag click doesn't duplicate",calls.length,1);
   tap(755);eq("later legitimate tap after drag",calls,[args(hs,he),args("12:30")]);
  }
  calls.length=0;
  // Threshold crossed but both coordinates round to the same quarter hour.
  fire("pointerdown",594);fire("pointermove",606);fire("pointerup",606);
  eq("successful zero snap keeps normal start only",calls,[args("10:00")]);
  fire("click",606);eq("successful zero snap echo suppressed",calls.length,1);
  calls.length=0;fire("pointerdown",600,3,false);fire("pointermove",720,3,false);
  eq("non-primary pointer ignored",active(),0);fire("pointercancel",720,3,false);
  fire("pointerdown",600,4,true,2);fire("pointermove",720,4,true,2);fire("pointerup",720,4,true,2);
  eq("not primary/secondary button cannot start editor",calls,[]);
  eq("no reads, note/settings writes, sync or notice during gestures",snap(),snapshot);
  eq("no additional timer",ticks.size,timerCount);
  await v.onClose();v.contentEl.remove();eq("original timer cleaned up",ticks.size,0);
 }
 console.log(checks+" registered Day/Week blank selection cancel checks passed (editor arguments, fresh taps, normal releases, read-only).");
} finally {globalThis.Date=RealDate;dom.window.close();}
