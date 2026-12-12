// R32: registered Month → single occurrence editor → Stats. All fixtures use RAM.
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const {JSDOM} = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {pretendToBeVisual:true});
const w=dom.window, doc=w.document;
Object.assign(globalThis, {window:w, document:doc});
function element(tag:string, opts:any={}) {
  const n=doc.createElement(tag); n.className=opts.cls??""; n.textContent=opts.text??"";
  for(const k of ["type","value","placeholder"]) if(k in opts)n[k]=opts[k];
  return n;
}
const hp=w.HTMLElement.prototype;
hp.createEl=function(tag:string,opts:any){const n=element(tag,opts);this.append(n);return n;};
hp.createDiv=function(o:any){return this.createEl("div",o);};hp.createSpan=function(o:any){return this.createEl("span",o);};
hp.addClass=function(...x:string[]){this.classList.add(...x);};hp.toggleClass=function(x:string,t:boolean){this.classList.toggle(x,t);};
hp.setAttr=function(k:string,v:string){this.setAttribute(k,v);}; hp.setText=function(s:string){this.textContent=s;};
hp.empty=function(){this.replaceChildren();};
Object.assign(globalThis,{createDiv:(o:any)=>element("div",o),createSpan:(o:any)=>element("span",o)});
let modal:any, factory:Function;
class Modal {
  modalEl=element("div");contentEl=this.modalEl.createDiv();setTitle(_s:string){}
  onClose?:()=>void; closed=0;open(){doc.body.append(this.modalEl);modal=this;}close(){this.closed++;this.modalEl.remove();this.onClose?.();}
}
Object.defineProperty(hp,"innerText",{configurable:true,get(){return this.textContent;},set(value){this.textContent=value;}});
const notices:string[]=[];
const noop=()=>{}, stub={...require("./obsidian-cjs-stub.cjs"), Notice:class{constructor(msg:string){notices.push(msg);}},Modal, ItemView:class{contentEl=element("div");}};
const bundle=process.env.MYAGENDA_TEST_RUNTIME?undefined:await esbuild.build({stdin:{contents:'export {default as Plugin} from "./src/main";', resolveDir:path.resolve(import.meta.dirname,"..")},
  bundle:true,platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"});
const module:any={exports:{}};if(bundle)new Function("require","module","exports",bundle.outputFiles[0].text)((id:string)=>id==="obsidian"?stub:require(id),module,module.exports);
let Plugin=module.exports.Plugin;
if(process.env.MYAGENDA_TEST_RUNTIME){const m={exports:{} as any};new Function("module","exports","require",require("node:fs").readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"))(m,m.exports,(id:string)=>id==="obsidian"?stub:require(id));Plugin=m.exports.default;}
let writes=0, syncs=0, settingWrites=0, saveCalls=0;
const lang=process.env.MYAGENDA_TEST_LANG==="zh"?"zh":"en";
const files=new Map<string,string>(), dirs=new Set<string>();
const vault={on:noop,getAbstractFileByPath:()=>undefined,
 createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,v:string)=>{if(files.has(k))throw new Error("exists");files.set(k,v);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,list:async()=>({files:[...files.keys()]}),
 process:async(k:string,edit:(v:string)=>string)=>{const next=edit(files.get(k)!);files.set(k,next);writes++;}}};
const p=new Plugin();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},loadData:async()=>({lang,folder:"Fixture"}),
 saveData:async()=>{settingWrites++;},loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(id:string,f:Function)=>{assert.equal(id,"myagenda-v2-panel");factory=f;},addRibbonIcon:noop,
 addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,recordMonthActivity:noop});
await p.onload();
const store=p.notes; const delegate=p.saveEventsList.bind(p);p.saveEventsList=(xs:any[])=>{saveCalls++;return delegate(xs);};
Object.assign(p,{loadEvents:async()=>(await store.loadAll()).events,pendingLocalCount:()=>0,invalidate:noop,refreshPanels:noop,
 refreshTodayInjection:noop,syncNow:()=>{syncs++;}});
let checks=0; const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
const series={id:"lesson",title:"Piano",startsAt:"2026-12-07T09:00:00",endsAt:"2026-12-07T10:00:00",isAllDay:false,category:"Music",repeats:{rule:"FREQ=DAILY;COUNT=3"}};
const peer={id:"return",title:"Book return",startsAt:"2026-12-09T16:00:00",endsAt:"2026-12-09T17:00:00",isAllDay:false,category:"Library"};
const stamp=(day:number,time:string)=>"2026-12-"+String(day).padStart(2,"0")+time;
const ex=(day:number,extra:any={})=>({id:series.id,title:"Tutorial",startsAt:stamp(day,"T09:00:00"),endsAt:stamp(day,"T10:00:00"),
  recurrenceId:stamp(day,"T09:00:00"),isAllDay:false,category:"Studio",...extra});
async function seed(...items:any[]){files.clear();dirs.clear();await store.saveChanges(items,await store.loadAll());}
async function result(tab:string,query="",anchor="2026-12-08",hide?:string,raw?:any[]){
  const v=factory({});v.tab=tab;v.anchor=new Date(anchor+"T12:00:00");v.ctx.today=()=>new Date(anchor+"T12:00:00");
  v.searchQuery=query; if(hide)v.hiddenCats.add(hide);v.ctx.pendingLocal=()=>2;
  if(raw)v.ctx.loadEvents=async()=>raw;
  await v.buildResults(v.contentEl.createDiv());return v.contentEl;
}
const labels=lang==="zh"?["全天","定时","重复","单次"]:["All-day","Timed","Recurring","One-time"];
async function stats(query="",anchor="2026-12-08",hide?:string,raw?:any[]){
  const el=await result("stats",query,anchor,hide,raw);
  const cards=el.querySelectorAll(".ag2-stat-card"),rows=(card:any)=>[...(card?.querySelectorAll(".ag2-bar")??[])].map((row:any)=>
    [row.querySelector(".ag2-bar-label").textContent,Number(row.querySelector(".ag2-bar-num").textContent)]);
  return {total:Number(el.querySelector(".ag2-hero-num").textContent),hero:el.querySelector(".ag2-hero-sub").textContent,
    shape:rows(cards[2]),cats:rows(cards[1]),busy:rows(cards[3]),banner:el.querySelector(".ag2-stat-warnbanner")?.textContent};
}
async function editOnly(day:number){
  const el=await result("month");
  const cell=[...el.querySelectorAll(".ag2-monthcell:not(.is-other)")].find((n:any)=>n.querySelector(".ag2-monthday").textContent===String(day));
  const pill=[...cell.querySelectorAll(".ag2-monthpill")].find((n:any)=>n.title===series.title) as HTMLElement;
  assert.ok(pill);pill.click();await tick();modal.contentEl.querySelectorAll(".ag2-choice")[1].click();await tick();
  modal.contentEl.querySelector(".ag2-f-title").value="Tutorial";modal.contentEl.querySelector(".ag2-btn-primary").click();await tick();
}
function checkShape(name:string,out:any,allDay:number,timed:number,recurring:number,once:number){
  eq(name+" total",out.total,allDay+timed);
  eq(name+" overview",out.hero,labels[0]+" "+allDay+" · "+labels[1]+" "+timed+" · "+labels[2]+" "+recurring);
  eq(name+" shape",out.shape,labels.map((l,i)=>[l,[allDay,timed,recurring,once][i]]));
}
const snapshot=()=>({notes:[...files],writes,saveCalls,syncs,settingWrites,settings:JSON.stringify(p.settings)});
try {
  // The real 'only this occurrence' editor writes the exception; rendering Stats must not write.
  for(const day of [7,8,9]){
    await seed(series,peer);const before=await stats();checkShape("before edit "+day,before,0,2,1,1);
    await editOnly(day);const saved=(await store.loadAll()).events.find((e:any)=>e.id===series.id);
    eq("original rule / persisted exception "+day,[saved.repeats.rule,saved.recurrenceOverrides.length,saved.recurrenceOverrides[0].recurrenceId],
      [series.repeats.rule,1,stamp(day,"T09:00:00")]);
    const beforeRead=snapshot(),after=await stats(),match=await stats("tutorial");
    checkShape("after actual edit "+day,after,0,2,1,1);
    checkShape("only exception matches "+day,match,0,1,1,0);
    checkShape("only unaffected masters match "+day,await stats("piano"),0,1,1,0);
    checkShape("only ordinary matches "+day,await stats("book"),0,1,0,1);
    eq("busy days / category / banner insensitive to title edit "+day,[after.busy,after.cats,after.banner],[before.busy,before.cats,before.banner]);
    eq("exception-only search still one day and pending banner "+day,[match.busy.map((r:any)=>r[1]),match.banner],[[1],lang==="zh"?"有 2 条本地改动待同步":"2 local change(s) pending sync"]);
    eq("read-only stats "+day,snapshot(),beforeRead);
  }
  // Old representative behavior is intentional outside the recurring-vs-once statistic:
  // the final all-day exception supplies its own category and time shape, not the master's.
  const allday=ex(9,{isAllDay:true,startsAt:"2026-12-09",endsAt:"2026-12-10"});
  await seed({...series,recurrenceOverrides:[allday]},peer);const after=await stats(),only=await stats("studio");
  checkShape("all-day final exception + timed ordinary",after,1,1,1,1);
  eq("category chart keeps effective categories",after.cats.map((r:any)=>r[0]).sort(),["Library","Studio"]);
  checkShape("effective category search",only,1,0,1,0);
  checkShape("manually hiding master category applies to exception",await stats("studio","2026-12-08","Music"),0,0,0,0);
  checkShape("cat hide retains unrelated ordinary",await stats("","2026-12-08","Music"),0,1,0,1);
  const moved=ex(9,{startsAt:"2027-01-06T17:00:00",endsAt:"2027-01-06T18:00:00"});
  await seed({...series,recurrenceOverrides:[moved],skippedDates:["2026-12-08"]},peer);
  checkShape("moved exception only in its own month",await stats("tutorial","2027-01-06"),0,1,1,0);
  checkShape("moved exception absent at original date",await stats("tutorial"),0,0,0,0);
  checkShape("unmatched out-of-month master",await stats("piano","2027-01-06"),0,0,0,0);
  const allRules={...series,recurrenceOverrides:[ex(9),ex(7),ex(8)]};
  await seed(allRules,peer);const all=await stats("tutorial");checkShape("all slots replaced, still one actual series",all,0,1,1,0);
  eq("each of three visible dates remains in busiest days",all.busy.map((row:any)=>row[1]),[1,1,1]);
  await seed({...series,skippedDates:["2026-12-07","2026-12-08","2026-12-09"]},peer);
  checkShape("totally skipped series contributes no phantom recurring UID",await stats(),0,1,0,1);
  const orphan={...series,repeats:undefined,recurrenceId:ex(7).recurrenceId,recurrenceOverrides:[ex(7),ex(8)]};
  await seed(orphan);checkShape("exception-only container without master RRULE",await stats("tutorial"),0,1,0,1);
  await seed({...peer,recurrenceId:peer.startsAt});checkShape("standalone recurrence-id is not proof of series",await stats("book"),0,1,0,1);
  await seed({...series,repeats:{rule:"FREQ=NEVER"},recurrenceOverrides:[ex(9)]},peer);
  checkShape("unusable stored RRULE with a visible exception stays one-time",await stats("tutorial"),0,1,0,1);
  // Direct in-memory edge: two top-level records sharing an ID would not both survive note loading.
  // A matching UID alone must not promote a distinct ordinary row to this series.
  const sameId={...peer,id:series.id,startsAt:stamp(18,"T16:00:00"),endsAt:stamp(18,"T17:00:00")};
  checkShape("unrelated in-memory record of same UID is not the master's override",
    await stats("","2026-12-08",undefined,[{...series,recurrenceOverrides:[ex(9)]},sameId]),0,1,0,1);
  eq("no fake sync / setting writes from stats",[syncs,settingWrites],[3,0]);eq("no warning notices",notices,[]);
  console.log(checks+" registered Stats recurring-series checks passed");
}finally{dom.window.close();}
