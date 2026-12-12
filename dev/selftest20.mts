// All-day instance identity: registered calendar panel, rendered bars and the instance editor dispatch.
// Synthetic host, in-memory events, no Obsidian desktop or calendar service.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";
import { createRequire } from "node:module";
const req=createRequire(import.meta.url);
const dom=new (req("jsdom").JSDOM)("<body></body>",{pretendToBeVisual:true});
const win=dom.window,doc=win.document;
Object.assign(globalThis,{window:win,document:doc});
const h=win.HTMLElement.prototype;
function make(tag:string,o:any={}) {const e=doc.createElement(tag);e.className=o.cls??"";e.textContent=o.text??"";return e;}
h.createEl=function(tag:string,o:any){const e=make(tag,o);this.append(e);return e;};
h.createDiv=function(o:any){return this.createEl("div",o);};h.createSpan=function(o:any){return this.createEl("span",o);};
h.empty=function(){this.replaceChildren();};h.setText=function(s:string){this.textContent=s;};
h.setAttr=function(k:string,v:string){this.setAttribute(k,v);};h.addClass=function(...k:string[]){this.classList.add(...k);};
h.toggleClass=function(k:string,on:boolean){this.classList.toggle(k,on);};
Object.assign(globalThis,{createDiv:(o:any)=>make("div",o),createSpan:(o:any)=>make("span",o)});
const host={...req("./obsidian-cjs-stub.cjs"),ItemView:class{contentEl=make("div");}};
host.Modal.choiceIndex=1; // use the real choice handler for "only this occurrence"
const code=process.env.MYAGENDA_TEST_RUNTIME
  ? fs.readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8")
  : (await esbuild.build({entryPoints:[path.resolve(import.meta.dirname,"../src/main.ts")],bundle:true,platform:"node",format:"cjs",write:false,external:["obsidian"],logLevel:"silent"})).outputFiles[0].text;
const module:any={exports:{}};new Function("module","exports","require",code)(module,module.exports,(id:string)=>id==="obsidian"?host:req(id));
const p=new module.exports.default();const noop=()=>{};let factory:Function,fixtures:any[]=[];
Object.assign(p,{app:{vault:{on:noop},workspace:{onLayoutReady:noop}},loadData:async()=>({lang:"en"}),loadJournal:noop,
  addSettingTab:noop,registerInjectionControls:noop,registerView:(_v:string,f:Function)=>{factory=f;},addRibbonIcon:noop,
  addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,pendingLocalCount:()=>0,loadEvents:async()=>fixtures});
await p.onload();
let checks=0;function eq(label:string,a:unknown,b:unknown){assert.deepEqual(a,b,label);checks++;}
function ev(title:string,startsAt:string,endsAt?:string,rule?:string){return {id:title+"@test",title,startsAt,endsAt,isAllDay:true,...(rule?{repeats:{rule}}:{})};}
async function panel(es:any[],anchor="2026-12-09",tab="week",weekStart=1) {
  fixtures=es;p.settings.weekStart=weekStart;
  const v=factory({});v.tab=tab;v.anchor=new Date(anchor+"T12:00:00");
  const opens:any[]=[];v.ctx.openEditor=(e:any)=>opens.push(e);
  await v.buildResults(v.contentEl.createDiv());
  const bars=[...v.contentEl.querySelectorAll(".ag2-allday-pill")];
  return {v,bars,cols:bars.map((b:any)=>b.style.gridColumn), opens};
}
async function clickEach(o:any) {
  const keys:any[]=[];
  for(const b of o.bars){const count=o.opens.length;b.click();await new Promise(r=>setImmediate(r));
    eq("one editor opened per click",o.opens.length,count+1);
    const e=o.opens.at(-1);keys.push([e.id,e.title,e.recurrenceId,e.startsAt,e.endsAt]);}
  return keys;
}
try {
  const mwf=ev("MWF","2026-12-07","2026-12-08","FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6");
  const m=await panel([mwf]);
  eq("Mon, Wed, Fri all stay visible",m.cols,["2 / 3","4 / 5","6 / 7"]);
  eq("each goes to its own editable occurrence",await clickEach(m),[7,9,11].map(d=>{
    const day=(n:number)=>"2026-12-"+String(n).padStart(2,"0");
    return [mwf.id,mwf.title,day(d),day(d),day(d+1)];}));
  const sunStart=await panel([mwf],"2026-12-09","week",0);
  eq("Sunday-first week retains absolute days",sunStart.cols,["3 / 4","5 / 6","7 / 8"]);
  const noWed=await panel([{...mwf,skippedDates:["2026-12-09"]}]);
  eq("excluded occurrence leaves gap",noWed.cols,["2 / 3","6 / 7"]);
  const adjacent=ev("Adjacent","2026-12-07","2026-12-08","FREQ=DAILY;COUNT=3");
  const adj=await panel([adjacent]);
  eq("three adjacent instances are distinct",adj.cols,["2 / 3","3 / 4","4 / 5"]);
  eq("adjacent bars share row without merging",adj.bars.map((b:any)=>b.style.gridRow),["1","1","1"]);
  eq("adjacent occurrence editor identities",(await clickEach(adj)).map(k=>k[2]),["2026-12-07","2026-12-08","2026-12-09"]);
  const spill=ev("Overlaps week edges","2026-12-05","2026-12-09","FREQ=WEEKLY;COUNT=2");
  const spans=await panel([spill]);eq("draw clipped multiday instances once each",spans.cols,["2 / 4","7 / 9"]);
  eq("clipping leaves complete instance available to editor",(await clickEach(spans)).map(k=>k.slice(2)),[
    ["2026-12-05","2026-12-05","2026-12-09"],["2026-12-12","2026-12-12","2026-12-16"]]);
  const justDay=await panel([spill],"2026-12-08","day");
  eq("day inside multiday shows one clipped bar",justDay.cols,["2 / 3"]);
  eq("inside multiday click uses its true origin and exclusive end",(await clickEach(justDay))[0].slice(2),["2026-12-05","2026-12-05","2026-12-09"]);
  eq("exclusive end not painted",(await panel([spill],"2026-12-09","day")).cols,[]);
  const overlap=ev("Overlapping instances","2026-12-07","2026-12-10","FREQ=DAILY;COUNT=3");
  const ov=await panel([overlap]);eq("overlap retains each full duration",ov.cols,["2 / 5","3 / 6","4 / 7"]);
  eq("overlap gets distinct rows",new Set(ov.bars.map((b:any)=>b.style.gridRow)).size,3);
  eq("overlap binds correct start+end",(await clickEach(ov)).map(k=>k.slice(3)),[
    ["2026-12-07","2026-12-10"],["2026-12-08","2026-12-11"],["2026-12-09","2026-12-12"]]);
  const moved={...ev("Moved Wednesday","2026-12-11","2026-12-12"),id:mwf.id,recurrenceId:"2026-12-09"};
  const collide=await panel([{...mwf,recurrenceOverrides:[moved]}]);
  eq("exception on another occurrence's date keeps both",collide.cols,["2 / 3","6 / 7","6 / 7"]);
  eq("colliding exception occupies its own row",new Set(collide.bars.slice(1).map((b:any)=>b.style.gridRow)).size,2);
  eq("moved override and original Friday edit different recurrence IDs",(await clickEach(collide)).map(k=>k.slice(1,4)).sort(),[
    [mwf.title,"2026-12-07","2026-12-07"],[mwf.title,"2026-12-11","2026-12-11"],[moved.title,"2026-12-09","2026-12-11"]].sort());
  const mixed=await panel([ev("No end","2026-12-09"),ev("Zero","2026-12-10","2026-12-10"),ev("Clipped","2026-12-01","2026-12-20"),
    {...ev("Timed","2026-12-07T23:30:00","2026-12-08T01:00:00"),isAllDay:false}]);
  eq("optional end, zero-length date and clipped non-recurring",mixed.cols,["2 / 9","4 / 5","5 / 6"]);
  eq("existing timed block still splits across two days",mixed.v.contentEl.querySelectorAll(".ag2-grid-block").length,2);
  eq("do not invent a bar for a reversed stored all-day range",(await panel([ev("Bad interval","2026-12-10","2026-12-07")])).cols,[]);
  const busy=await panel(Array.from({length:34},(_,i)=>ev("busy "+i,"2026-12-10")));
  eq("all 34 simultaneous items retained",busy.bars.length,34);
  eq("all 34 simultaneous items have separate rows",new Set(busy.bars.map((b:any)=>b.style.gridRow)).size,34);
  console.log("All-day calendar bars: "+checks+" checks passed (registered panel and click targets)");
}finally{dom.window.close();}
