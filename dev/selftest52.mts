// Registered Quick Add → actual plugin save → monthly Markdown in a RAM adapter.
// A spaced meridiem belongs to the opening single clock, not to its event title.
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
  const day="2028-02-28",leap="2028-02-29";
  // Generated hour table uses the independent 12h identity, not the plugin parser.
  for(let hour=1;hour<=12;hour++)for(const marker of ["aM","Pm"]){
    reset();const pm=marker==="Pm",p=(n:number)=>String(n).padStart(2,"0");
    const h=hour===12?(pm?12:0):(pm?hour+12:hour);
    const raw=hour+":17 "+marker+" Sample",expected=p(h)+":17",f=open();f.text(raw);
    eq(raw+" preview",f.preview(),day+" · "+expected);
    if(pm)await f.enter();else await f.click();
    eq(raw+" stored title and 1h interval",(await reread()).map((e:any)=>[e.title,...interval(e)]),
      [["Sample",day+"T"+expected+":00",(h===23?leap:day)+"T"+p((h+1)%24)+":17:00",false]]);
  }
  const cases=[
    ["明天 12:15 AM 航班",leap,"00:15",leap+"T01:15","航班"],
    ["tomorrow 11:41   PM 旅程",leap,"23:41","2028-03-01T00:41","旅程"],
    ["2028-03-03 03:00\tpm 集合","2028-03-03","15:00","2028-03-03T16:00","集合"],
    ["下周三 04:29　pM 讨论","2028-03-08","16:29","2028-03-08T17:29","讨论"],
    ["3:49 pm 30min 于谦访谈 @Room #Team",day,"15:49",day+"T16:19","于谦访谈"],
    ["3:49 am 半小时 午饭",day,"03:49",day+"T04:19","午饭"],
    ["3:49 pm (A)  看《活着》!",day,"15:49",day+"T16:49","(A)  看《活着》!"],
    ["3:30 pm 到门口",day,"15:30",day+"T16:30","到门口"],
    ["3:30 pm 到几点",day,"15:30",day+"T16:30","到几点"],
    ["3:30 pm 《去》",day,"15:30",day+"T16:30","《去》"],
    ["3:30 pm 到机场",day,"15:30",day+"T16:30","到机场"],
    ["明天 12:15 AM 到站",leap,"00:15",leap+"T01:15","到站"],
    ["03:12 Pm 至善讲堂",day,"15:12",day+"T16:12","至善讲堂"],
    ["3:30 pm 到三楼见面",day,"15:30",day+"T16:30","到三楼见面"],
    ["3:30 pm 到 3号门",day,"15:30",day+"T16:30","到 3号门"],
    ["3:30 pm 至今未结事项",day,"15:30",day+"T16:30","至今未结事项"],
    ["3:30 pm 到 5pm 赶路",day,"15:30",day+"T17:00","赶路"],
    ["3:30 pm 到 5点 赶路",day,"03:30",day+"T04:30","pm 到 5点 赶路"],
    ["3:30 pm 至 25:90 赶路",day,"03:30",day+"T04:30","pm 至 25:90 赶路"],
    ["3:30 pm 到 5pm 到 6pm 赶路",day,"03:30",day+"T04:30","pm 到 5pm 到 6pm 赶路"],
    ["3:49 am 在水一方",day,"03:49",day+"T04:49","在水一方"],
    ["3:49 PM PM review",day,"15:49",day+"T16:49","PM review"],
    ["3:49 PM Plan 4:30 pm later",day,"15:49",day+"T16:49","Plan 4:30 pm later"],
    ["03:19 pm 全天 会议",day,"","","会议"],
    // Out-of-scope lookalikes and accepted controls retain their old behavior.
    ["2:39pm Compact",day,"14:39",day+"T15:39","Compact"],
    ["2 PM Whole hour",day,"14:00",day+"T15:00","Whole hour"],
    ["18:17 School",day,"18:17",day+"T19:17","School"],
    ["2:39 pm - 4:01 PM Range",day,"14:39",day+"T16:01","Range"],
    ["3:49 PMO Brief",day,"03:49",day+"T04:49","PMO Brief"],
    ["3:49 PM, Brief",day,"03:49",day+"T04:49","PM, Brief"],
    ["3:49 pm_foo",day,"03:49",day+"T04:49","pm_foo"],
    ["Agenda 3:49 PM Brief",day,"03:49",day+"T04:49","Agenda PM Brief"],
    ["今天 全天 3:49 pm 会议",day,"","","pm 会议"],
    ["15:49 pm Legacy",day,"15:49",day+"T16:49","pm Legacy"],
    ["0:49 pm Legacy",day,"00:49",day+"T01:49","pm Legacy"],
    ["03：49 pm Legacy",day,"03:49",day+"T04:49","pm Legacy"],
    ["3:49 PM - later",day,"03:49",day+"T04:49","PM - later"],
  ];
  for(const [raw,date,hhmm,end,title] of cases) for(const how of ["click","enter"] as const){
    reset();const f=open(),b=[writes,syncs];f.text(raw);
    eq(raw+" preview "+how,f.preview().split(" · ").slice(0,2),[date,hhmm||(zh?"全天":"All day")]);
    eq(raw+" before submit",[writes,syncs],b);
    await f[how]();
    eq(raw+" closed and wrote once",[f.alive(),writes-b[0],syncs-b[1]],[false,1,1]);
    eq(raw+" correct monthly file",[...files.keys()],["Fixture/"+date.slice(0,7)+".md"]);
    const items=await reread();
    eq(raw+" read actual stored title and endpoints",items.map((e:any)=>[e.title,...interval(e)]),
      [[title,hhmm?date+"T"+hhmm+":00":date,end?end+":00":null,!hhmm]]);
    if(raw.includes("#Team"))eq("metadata preserved",[items[0].place,items[0].category],["Room","Team"]);
  }
  for(const raw of ["3:30 pm","tomorrow 3:30 PM","4:29 aM @Room #Team","12:03 pm (!!!)","3:30 pm 去","明天 12:10 am 于 @Room","2:00 PM 安排 #Work","2027-02-29 3:30 pm Invalid"]){
    reset();const f=open(),b=[writes,syncs];f.text(raw);await f.enter();await f.click();
    eq(raw+" no event or sync",[f.alive(),f.b.disabled,f.i.value,files.size,writes,syncs],[true,true,raw,0,...b]);f.cancel();
  }
  if(Intl.DateTimeFormat().resolvedOptions().timeZone==="America/New_York"){
    for(const raw of ["2026-03-08 2:15 AM Missing start","2026-03-08 1:15 AM Missing default end"]){
      reset();const f=open(),b=[writes,syncs];f.text(raw);await f.enter();await f.click();
      eq("NY gap "+raw,[f.alive(),f.b.disabled,f.i.value,files.size,writes,syncs],[true,true,raw,0,...b]);f.cancel();
    }
  }else{
    for(const [raw,start] of [["2026-03-08 2:15 AM Real start","02:15"],["2026-03-08 1:15 AM Real default end","01:15"]]){
      reset();const f=open();f.text(raw);await f.enter();eq("local March 8 "+raw,(await reread()).map((e:any)=>e.startsAt),["2026-03-08T"+start+":00"]);
    }
  }
  reset();at("2028-02-28T23:59:56");const f=open();f.text("明天 3:30 pm 讲座");
  at("2028-02-29T00:00:05");refreshFails=true;await f.click();const first=(await reread())[0];
  eq("unconfirmed actual write keeps originally previewed date and time",[f.alive(),first.startsAt,first.title],[true,leap+"T15:30:00","讲座"]);
  refreshFails=false;await f.enter();
  eq("retry retains UID; no duplicate",(await reread()).map((e:any)=>[e.id,e.title,...interval(e)]),[[first.id,"讲座",leap+"T15:30:00",leap+"T16:30:00",false]]);
  eq("settings not changed",[settingSaves,JSON.stringify(plugin.settings)],[0,settings]);
  console.log(checks+" registered single spaced-meridiem checks passed");
} finally {globalThis.Date=Real;dom.window.close();}
