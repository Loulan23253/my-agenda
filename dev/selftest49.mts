// Registered Quick Add → actual plugin save → monthly Markdown in a RAM adapter.
// Guard scheduling dates against a spurious month-day inside the opening clock pair.
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";
import {createRequire} from "node:module";
const req = createRequire(import.meta.url), {JSDOM} = req("jsdom");
const dom = new JSDOM("<html><body></body></html>"), w=dom.window, d=w.document;
Object.assign(globalThis,{window:w,document:d});
const hp=w.HTMLElement.prototype;
hp.createEl=function(tag:string,o:any={}){const n=d.createElement(tag);n.className=o.cls??"";n.textContent=o.text??"";this.append(n);return n;};
hp.createDiv=function(o:any){return this.createEl("div",o);};hp.setText=function(t:string){this.textContent=t;};
hp.empty=function(){this.replaceChildren();};hp.addClass=function(...c:string[]){this.classList.add(...c);};
let modal:any,command:Function;
const noop=()=>{}, obs={...req("./obsidian-cjs-stub.cjs"),Notice:class{},
  Modal:class{modalEl=d.createElement("div");contentEl=this.modalEl.createDiv();onOpen?:()=>void;onClose?:()=>void;
    open(){d.body.append(this.modalEl);modal=this;this.onOpen?.();}close(){this.onClose?.();this.modalEl.remove();}}};
const code=process.env.MYAGENDA_TEST_RUNTIME?req("node:fs").readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"):
 (await esbuild.build({stdin:{contents:'export {default} from "./src/main";',resolveDir:path.resolve(import.meta.dirname,"..")},
    bundle:true,platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"})).outputFiles[0].text;
const m={exports:{} as any};
new Function("module","exports","require",code)(m,m.exports,(s:string)=>s==="obsidian"?obs:req(s));
const Real=Date;let now=0;
(globalThis as any).Date=class extends Real{constructor(...a:any[]){if(a.length)super(...a as [any]);else super(now);}static now(){return now;}};
const at=(s:string)=>{now=new Real(s).getTime();assert.ok(Number.isFinite(now));};
const tick=()=>new Promise<void>(r=>setImmediate(r)),files=new Map<string,string>(),dirs=new Set<string>();
let writes=0,settingSaves=0,syncs=0,refreshFails=false;
const vault={on:noop,getAbstractFileByPath:()=>undefined,createFolder:async(k:string)=>{dirs.add(k);},
  create:async(k:string,s:string)=>{assert.ok(!files.has(k));files.set(k,s);writes++;},
  adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,
    list:async()=>({files:[...files.keys()]}),process:async(k:string,e:Function)=>{files.set(k,e(files.get(k)!));writes++;}}};
const plugin=new m.exports.default(), zh=process.env.MYAGENDA_TEST_LANG==="zh";
Object.assign(plugin,{app:{vault,workspace:{onLayoutReady:noop}},loadData:async()=>({lang:zh?"zh":"en",folder:"Fixture"}),
  loadJournal:noop,saveData:async()=>{settingSaves++;},addSettingTab:noop,registerInjectionControls:noop,registerView:noop,
  addRibbonIcon:noop,addCommand:(c:any)=>{if(c.id==="quick-add")command=c.callback;},registerEvent:noop,register:noop,
  restartAutoSync:noop,recordMonthActivity:noop,invalidate:noop,refreshPanels:noop,
  refreshTodayInjection:async()=>{if(refreshFails)throw Error("synthetic failure after persisted save");},syncNow:()=>{syncs++;}});
let checks=0;
const eq=(tag:string,x:unknown,y:unknown)=>{assert.deepEqual(x,y,tag);checks++;};
const reread=async()=>(await plugin.notes.loadAll()).events;
function open(){command();const m=modal,el=m.contentEl,i=el.querySelector("input"),b=el.querySelector(".ag2-btn-primary");
  return {i,b,alive:()=>m.modalEl.isConnected,preview:()=>el.querySelector(".ag2-quick-preview").textContent,
    text:(v:string)=>{i.value=v;i.dispatchEvent(new w.Event("input",{bubbles:true}));},
    click:async()=>{b.click();await tick();},enter:async()=>{i.dispatchEvent(new w.KeyboardEvent("keydown",{key:"Enter",bubbles:true}));await tick();},
    cancel:()=>el.querySelector(".ag2-btn-ghost").click()};}
const reset=()=>{files.clear();dirs.clear();};
const interval=(e:any)=>[e.startsAt,e.endsAt??null,e.isAllDay];
try {
  at("2028-02-28T08:00:00");await plugin.onload();const settings=JSON.stringify(plugin.settings);
  // Explicit endpoints below are independent expectations, including local civil-day rollover.
  const cases = [
    ["09:11-12:03 讨论","讨论","2028-02-28","09:11","2028-02-28T12:03"],
    ["明天 09:05-10:00 研讨","研讨","2028-02-29","09:05","2028-02-29T10:00"],
    ["tomorrow 23:07-1:02 Late","Late","2028-02-29","23:07","2028-03-01T01:02"],
    ["下周三 9：05-10：01 研讨","研讨","2028-03-08","09:05","2028-03-08T10:01"],
    ["2月28日 09:05-10:00 演出","演出","2028-02-28","09:05","2028-02-28T10:00"],
    ["03-05 09:05-10:00 提醒","提醒","2028-03-05","09:05","2028-03-05T10:00"],
    ["09:05-10:00 03-05 提醒","提醒","2028-03-05","09:05","2028-03-05T10:00"],
    ["09:05-10:00 提醒 03-05","提醒","2028-03-05","09:05","2028-03-05T10:00"],
    ["09:12-09:12 周期","周期","2028-02-28","09:12","2028-02-29T09:12"],
    ["全天 09:05-10:00 演出","演出","2028-02-28","",""],
    ["明天 全天 09:05-10:00 演出","演出","2028-02-29","",""],
    ["09:05-10:10 复习 @教室 #课程","复习","2028-02-28","09:05","2028-02-28T10:10"],
    ["09:11–12:03 讨论","讨论","2028-02-28","09:11","2028-02-28T12:03"],
    ["09:11-12:03pm 讨论","讨论","2028-02-28","09:11","2028-02-28T12:03"],
    ["2028-03-22 09:11-12:03 讨论","讨论","2028-03-22","09:11","2028-03-22T12:03"],
    ["今天 09:00-10:00 整点","整点","2028-02-28","09:00","2028-02-28T10:00"],
    ["11-12 单独行程","单独行程","2028-11-12","",""],
  ];
  for(const [raw,title,day,start,end] of cases) for(const how of ["click","enter"] as const){
    reset();const f=open(),prev=[writes,syncs];f.text(raw);
    eq(raw+" preview date/time "+how,f.preview().split(" · ").slice(0,2),[day,start||(zh?"全天":"All day")]);
    eq(raw+" preview no write "+how,[writes,syncs],prev);await f[how]();
    eq(raw+" closes after one save "+how,[f.alive(),writes-prev[0],syncs-prev[1]],[false,1,1]);
    const out=await reread();eq(raw+" only expected synthetic monthly note "+how,[...files.keys()],["Fixture/"+day.slice(0,7)+".md"]);
    eq(raw+" parsed back, including title "+how,out.map((e:any)=>[e.title,...interval(e)]),[[title,start?day+"T"+start+":00":day,end?end+":00":null,!start]]);
    if(raw.includes("@教室"))eq("tags stay on the same event",[out[0].place,out[0].category],["教室","课程"]);
  }
  for(const raw of ["09:05-10:00","2028-02-30 09:05-10:00 Invalid"]){
    reset();const f=open(),prev=[writes,syncs];f.text(raw);await f.click();await f.enter();
    eq(raw+" stays in place and writes nothing",[f.alive(),f.b.disabled,f.i.value,writes,syncs,files.size],[true,true,raw,...prev,0]);f.cancel();
  }
  reset();at("2028-02-28T23:59:57");const f=open();f.text("明天 09:05-10:00 研讨");at("2028-02-29T00:00:04");
  refreshFails=true;await f.enter();const first=(await reread())[0];eq("unconfirmed save keeps exact previewed leap date",[first.startsAt,f.alive()],["2028-02-29T09:05:00",true]);
  refreshFails=false;await f.click();eq("retry uses original identity, interval, no duplicate",(await reread()).map((e:any)=>[e.id,e.title,...interval(e)]),[[first.id,"研讨","2028-02-29T09:05:00","2028-02-29T10:00:00",false]]);
  eq("no settings writes or changes",[settingSaves,JSON.stringify(plugin.settings)],[0,settings]);
  console.log(checks+" registered ordinary clock range checks passed");
} finally {(globalThis as any).Date=Real;dom.window.close();}
