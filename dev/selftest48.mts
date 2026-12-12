// Registered Quick Add → actual plugin save → monthly Markdown in a RAM adapter.
// Advance only the model's civil clock; inspect both the visible preview and reread.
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
  at("2027-01-31T23:59:58");await plugin.onload();const settings=JSON.stringify(plugin.settings);
  const samples=[
    ["today across year","2027-12-31","2028-01-01","今天 09:00 考试","2027-12-31","09:00","10:00","考试"],
    ["implicit day across month","2027-01-31","2027-02-01","09:00 Lab","2027-01-31","09:00","10:00","Lab"],
    ["tomorrow across leap day","2028-02-28","2028-02-29","明天 12:00 专题","2028-02-29","12:00","13:00","专题"],
    ["all day","2027-01-31","2027-02-01","今天 全天 外出","2027-01-31","","","外出"],
    ["English explicit relative and range","2027-01-31","2027-02-01","tomorrow 09:00-12:00 Workshop","2027-02-01","09:00","12:00","Workshop"],
    ["fixed date","2027-01-31","2027-02-01","2027-03-07 16:00 Call","2027-03-07","16:00","17:00","Call"],
  ];
  for(const [label,before,after,raw,key,start,end,title] of samples)for(const how of ["enter","click"] as const){
    reset();at(before+"T23:59:58");const f=open(), counts=[writes,syncs];f.text(raw);
    eq(label+" preview "+how, f.preview().split(" · ").slice(0,2),[key,start||(zh?"全天":"All day")]);
    at(after+"T00:00:04");eq(label+" no writes on preview/rollover "+how,[writes,syncs],counts);
    await f[how]();const events=await reread();
    eq(label+" closes once "+how,[f.alive(),writes-counts[0],syncs-counts[1]],[false,1,1]);
    eq(label+" file "+how,[...files.keys()],["Fixture/"+key.slice(0,7)+".md"]);
    eq(label+" monthly reread "+how,events.map((e:any)=>[e.title,...interval(e)]),
       [[title,start?key+"T"+start+":00":key,end?key+"T"+end+":00":null,!start]]);
  }
  reset();at("2027-03-12T11:00:00");let f=open();f.text("tomorrow 11:00 Lunch");
  at("2027-03-12T12:40:00");await f.click();
  eq("same-day first submit",interval((await reread())[0]),["2027-03-13T11:00:00","2027-03-13T12:00:00",false]);
  reset();at("2028-02-28T23:59:58");f=open();const raw="明天 10:00 见面";f.text(raw);
  at("2028-02-29T00:00:04");f.text("明天 11:00 见面");f.text(raw);
  eq("genuine edits away/back before first attempt show new interpretation",f.preview().split(" · ")[0],"2028-03-01");
  await f.enter();eq("edited then restored draft follows latest preview",(await reread())[0].startsAt,"2028-03-01T10:00:00");
  reset();at("2028-02-28T23:59:58");f=open();f.text(raw);
  at("2028-02-29T00:00:04");f.i.value="今天 08:00 New";await f.click();
  eq("unnotified different field value cannot reuse stale preview",(await reread()).map((e:any)=>[e.title,e.startsAt]),[["New","2028-02-29T08:00:00"]]);
  reset();at("2027-12-31T23:59:58");f=open();f.text("今天 全天 Out");f.cancel();
  at("2028-01-01T00:00:04");f=open();eq("new session starts blank with no inherited interpretation",[f.i.value,f.b.disabled],["",true]);
  f.text("今天 全天 Out");await f.click();eq("new session parses today afresh",(await reread())[0].startsAt,"2028-01-01");
  reset();at("2028-02-28T23:59:58");f=open();f.text("2027-02-29 10:00 Wrong");
  at("2028-02-29T00:00:04");const beforeInvalid=[writes,syncs];await f.enter();await f.click();
  eq("invalid date remains blocked across midnight",[f.alive(),f.b.disabled,writes,syncs,files.size],[true,true,...beforeInvalid,0]);
  f.text("今天 10:00 Fixed");await f.click();eq("invalid corrected now", (await reread())[0].startsAt,"2028-02-29T10:00:00");
  for(const edit of [false,true]){
    reset();at("2027-12-30T23:59:58");f=open();f.text("明天 09:00 Run");at("2027-12-31T00:00:04");
    refreshFails=true;await f.enter();const first=(await reread())[0];eq("post-write failure retains preview and draft "+edit,
      [first.startsAt,f.alive(),f.b.disabled,f.preview().split(" · ")[0]],["2027-12-31T09:00:00",true,false,"2027-12-31"]);
    at("2028-01-01T00:00:04");if(edit){f.text("今天 10:00 Changed");eq("edited retry re-previews new date",f.preview().split(" · ")[0],"2028-01-01");}
    refreshFails=false;await f.click();const events=await reread();
    eq("post-write retry preserves ID and saves chosen date "+edit, events.map((e:any)=>[e.id,e.title,e.startsAt]),
        [[first.id,edit?"Changed":"Run",edit?"2028-01-01T10:00:00":"2027-12-31T09:00:00"]]);eq("retry confirmed "+edit,f.alive(),false);
  }
  eq("no settings changes or saves",[JSON.stringify(plugin.settings),settingSaves],[settings,0]);
  console.log(checks+" registered Quick Add preview-to-save checks passed");
} finally {(globalThis as any).Date=Real;dom.window.close();}
