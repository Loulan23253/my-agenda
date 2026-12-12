// Exercise the real registered Quick Add command + RAM note store, never a vault or network.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Modal } from "obsidian";
import Plugin from "../src/main";
import {MonthlyNoteStore} from "../src/data/note-store";
const {JSDOM} = createRequire(import.meta.url)("jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>");
const doc = dom.window.document, hp = dom.window.HTMLElement.prototype;
hp.createEl = function(tag:string,o:any={}) {
  const el=doc.createElement(tag); el.className=o.cls||""; el.textContent=o.text||"";
  this.appendChild(el); return el;
};
hp.createDiv=function(o:any){return this.createEl("div",o);};
hp.setText=function(t:string){this.textContent=t;};
hp.empty=function(){this.replaceChildren();};
hp.addClass=function(...c:string[]){this.classList.add(...c);};
let modal:any, checks=0;
Modal.prototype.open=function(){this.modalEl=doc.createElement("div");this.contentEl=this.modalEl.createDiv();doc.body.append(this.modalEl);modal=this;this.onOpen();};
Modal.prototype.close=function(){this.onClose();this.modalEl.remove();};
const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
const noop=()=>{}, tick=()=>new Promise<void>(r=>setImmediate(r));
let command:Function;
const plugin:any=new (Plugin as any)();
Object.assign(plugin,{app:{vault:{on:noop},workspace:{onLayoutReady:noop}},loadData:async()=>({lang:"en"}),
  loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:noop,addRibbonIcon:noop,
  addCommand:(c:any)=>{if(c.id==="quick-add")command=c.callback;},registerEvent:noop,register:noop,restartAutoSync:noop});
await plugin.onload();
const files=new Map<string,string>(), submits:any[]=[];
let gate:Promise<void>|undefined, succeed!:()=>void, fail!:(e:Error)=>void;
const hold=()=>{gate=new Promise<void>((r,j)=>{succeed=r;fail=j;});};
const store=new MonthlyNoteStore({listFiles:async()=>[...files.keys()],readText:async(k:string)=>files.get(k)??null,
  ensureDir:async()=>{},writeText:async(k:string,s:string)=>{if(gate)await gate;files.set(k,s);}}, "Fixture");
let refreshError=false,sync=0;
Object.assign(plugin,{notes:store,invalidate:noop,refreshPanels:noop,
  refreshTodayInjection:async()=>{if(refreshError)throw Error("synthetic post-write refresh");},syncNow:async()=>{sync++;}});
const actualSave=plugin.saveEventsList.bind(plugin);
plugin.saveEventsList=(evs:any[])=>{submits.push(structuredClone(evs[0]));return actualSave(evs);};
function dialog() {
  command(); const m=modal, el=m.contentEl, input=el.querySelector("input"), btn=el.querySelector(".ag2-btn-primary");
  return {m,input,btn,alive:()=>m.modalEl.isConnected,msg:()=>el.querySelector("[role=status]")?.textContent||"",
    preview:()=>el.querySelector(".ag2-quick-preview").textContent,
    text:(s:string)=>{input.value=s;input.dispatchEvent(new dom.window.Event("input"));},
    enter:(opts={})=>input.dispatchEvent(new dom.window.KeyboardEvent("keydown",{key:"Enter",...opts}))};
}
const RealDate=Date; let now=new RealDate(2026,11,31,23,59,59).getTime();
(globalThis as any).Date=class extends RealDate {constructor(...args:any[]){if(args.length)super(...args as [any]);else super(now);}static now(){return now;}};
try {
  const a=dialog();
  eq("initial blank",a.btn.disabled,true);a.text("明天 09:00 exam");a.enter({isComposing:true});a.enter({repeat:true});
  eq("IME and held enter ignored",submits.length,0);hold();a.enter();a.enter();a.btn.click();
  a.btn.dispatchEvent(new dom.window.Event("click"));a.input.dispatchEvent(new dom.window.Event("input"));await tick();
  eq("one in flight",submits.length,1);eq("no writes yet",files.size,0);eq("no premature dismissal",a.alive(),true);
  eq("busy input and button",[a.input.readOnly,a.btn.disabled],[true,true]);eq("pending status",a.msg(),"Saving…");
  now+=61000;fail(Error("simulated write failure"));gate=undefined;await tick();
  eq("failed draft retained",[a.alive(),a.input.value],[true,"明天 09:00 exam"]);
  eq("editable retry",[a.input.readOnly,a.btn.disabled],[false,false]);
  eq("non-rollback wording",a.msg().includes("could not be confirmed"),true);
  eq("same preview after midnight",a.preview().includes("2027-01-01"),true);
  refreshError=true;a.btn.click();await tick();eq("snapshot retried",submits[1],submits[0]);
  eq("post-write rejection did not erase event",(await store.loadAll()).events.length,1);
  eq("post-write failure is not success",[a.alive(),a.msg().includes("could not be confirmed"),sync],[true,true,0]);
  refreshError=false;a.text("2027-02-02 10:00 amended");a.btn.click();await tick();
  const local=await store.loadAll();
  eq("edited retry preserves UID",submits[2].id,submits[0].id);eq("one physical block",[local.events.length,local.duplicates],[1,0]);
  eq("corrected date + title",[local.events[0].startsAt,local.events[0].title],["2027-02-02T10:00:00","amended"]);
  eq("confirmed save closes once + sync dispatch",[a.alive(),sync],[false,1]);
  a.btn.dispatchEvent(new dom.window.Event("click"));eq("stale submit blocked",submits.length,3);
  const b=dialog();b.text("Other");hold();b.btn.click();await tick();b.m.close();const c=dialog();c.text("Unrelated");
  succeed();gate=undefined;await tick();eq("new dialog distinct UID",submits[3].id!==submits[0].id,true);
  eq("late settlement cannot dismiss another draft",[c.alive(),c.input.value],[true,"Unrelated"]); c.m.close();
  const oldZone=process.env.TZ;
  try {
    for(const [zone,raw,which] of [
      ["America/New_York","2026-03-08 02:30-04:00 gap","Start"],
      ["America/New_York","2026-03-08 01:00-02:00 gap","End"],
      ["America/New_York","2026-03-08 01:30 gap","End"],
      ["America/New_York","2026-03-08 01:30 45min gap","End"],
      ["America/New_York","2026-03-07 23:30-02:15 gap","End"],
      ["Australia/Lord_Howe","2026-10-04 02:15-03:00 gap","Start"],
      ["Australia/Lord_Howe","2026-10-04 01:15 gap","End"],
      ["Pacific/Apia","2011-12-29 23:30-00:30 skipped day","End"],
    ]) {
      process.env.TZ=zone;
      const x=dialog(), before=[...files], count=submits.length, sent=sync;
      x.text(raw);eq(raw+" invalid draft",[x.alive(),x.input.value,x.btn.disabled,x.input.getAttribute("aria-invalid")],[true,raw,true,"true"]);
      const msg=x.msg();eq(raw+" names endpoint and correction",msg.toLowerCase().includes(which.toLowerCase())&&/duration/.test(msg),true);
      eq(raw+" accessible status",x.input.getAttribute("aria-describedby"),x.m.contentEl.querySelector("[role=status]").id);
      x.enter();x.btn.click();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(raw+" no save attempt/write or sync",[submits.length,[...files],sync],[count,before,sent]);
      eq(raw+" cannot dismiss on invalid",[x.alive(),x.input.value,x.input.readOnly],[true,raw,false]);
      x.text("2026-03-08 04:00-05:00 corrected");
      eq(raw+" correction clears error",[x.btn.disabled,x.input.hasAttribute("aria-invalid"),x.msg()],[false,false,""]);
      x.enter();await tick();eq(raw+" one confirmed correction",[x.alive(),submits.length,sync],[false,count+1,sent+1]);
      const event=(await store.loadAll()).events.find(e=>e.id===submits.at(-1).id);
      eq(raw+" read corrected persisted endpoints",[event?.startsAt,event?.endsAt],["2026-03-08T04:00:00","2026-03-08T05:00:00"]);
    }
    for(const [zone,raw,start,end] of [
      ["UTC","2026-03-08 02:30 normal","2026-03-08T02:30:00","2026-03-08T03:30:00"],
      ["Asia/Shanghai","2026-03-08 01:15-02:15 normal","2026-03-08T01:15:00","2026-03-08T02:15:00"],
      ["America/New_York","2026-03-08 01:50-03:10 valid across gap","2026-03-08T01:50:00","2026-03-08T03:10:00"],
      ["America/New_York","2026-03-08 01:30 2h wall clock","2026-03-08T01:30:00","2026-03-08T03:30:00"],
      ["America/New_York","2026-03-08 02:30 全天 rest","2026-03-08",undefined],
      ["America/New_York","2026-11-01 01:15-01:55 repeated clock","2026-11-01T01:15:00","2026-11-01T01:55:00"],
      ["Australia/Lord_Howe","2026-10-04 02:30 boundary","2026-10-04T02:30:00","2026-10-04T03:30:00"],
      ["UTC","2026-12-31 23:30-00:00 overnight","2026-12-31T23:30:00","2027-01-01T00:00:00"],
    ] as const) {
      process.env.TZ=zone;const x=dialog(),count=submits.length;x.text(raw);
      eq(raw+" allowed",[x.btn.disabled,x.input.hasAttribute("aria-invalid"),x.msg()],[false,false,""]);
      x.btn.click();await tick();eq(raw+" saved once",[x.alive(),submits.length],[false,count+1]);
      const ev=(await store.loadAll()).events.find(e=>e.id===submits.at(-1).id);
      eq(raw+" readback",[ev?.startsAt,ev?.endsAt],[start,end]);
    }
  } finally {if(oldZone===undefined)delete process.env.TZ;else process.env.TZ=oldZone;}
  // Half-hour entry: exercise registered command, preview, save, monthly reread.
  const savedZone=process.env.TZ;
  try {
    process.env.TZ="Asia/Shanghai";
    const cases=[
      ["00:30 半小时 练琴","练琴","00:30","01:00"],
      ["00:30 半个小时 2组","2组","00:30","01:00"],
      ["00:30　半小时　晨练","晨练","00:30","01:00"],
      ["晨练 00:30 半个小时","晨练","00:30","01:00"],
      ["下午三点 半小时 练琴","练琴","15:00","15:30"],
      ["下午三点 半个小时 练琴","练琴","15:00","15:30"],
      ["下午三点半 练琴","练琴","15:30","16:30"],
      ["下午三点 半 练琴","练琴","15:30","16:30"],
      ["00:30 半小时漫画","半小时漫画","00:30","01:30"],
      ["00:30 半小时经济圈","半小时经济圈","00:30","01:30"],
      ["00:30 半小时后出发","半小时后出发","00:30","01:30"],
      ["00:30 半小时，出发","半小时，出发","00:30","01:30"],
      ["00:30 半小时","半小时","00:30","01:30"],
      ["00:30 半个小时 #专栏","半个小时","00:30","01:30"],
      ["00:30 30分钟 练琴","练琴","00:30","01:00"],
      ["00:30 练琴 半小时","练琴","00:30","01:00"],
      ["00:30-04:00 半小时 讲座","半小时 讲座","00:30","04:00"],
      ["00:30 半小时 讲座 2h","半小时 讲座","00:30","02:30"],
      ["直播《00:30 半小时 第二节》","直播《 半小时 第二节","00:30","01:30"],
      ['Watch "00:30 半小时 Documentary"','Watch " 半小时 Documentary',"00:30","01:30"],
      ["00:30 半小时 @馆 #音乐 2组","2组","00:30","01:00"],
      ["23:45 半小时 夜读","夜读","23:45","+00:15"],
    ];
    for (const [raw,title,start,end] of cases) {
      const x=dialog(), n=submits.length;x.text("2026-03-08 "+raw);
      eq(raw+" preview and saveable",[x.btn.disabled,x.preview().includes(start),x.msg()],[false,true,""]);
      x.enter();await tick();eq(raw+" saved and closed",[submits.length,x.alive()],[n+1,false]);
      const e=(await store.loadAll()).events.find(event=>event.id===submits[n].id);
      const expectedEnd=(end.startsWith("+")?"2026-03-09T":"2026-03-08T")+end.replace("+","")+":00";
      eq(raw+" read title and range",[e?.title,e?.startsAt,e?.endsAt],[title,"2026-03-08T"+start+":00",expectedEnd]);
      if(raw.includes("@馆"))eq("location and category unchanged",[e?.place,e?.category],["馆","音乐"]);
    }
    process.env.TZ="America/New_York";
    const x=dialog(),n=submits.length,prior=[...files];x.text("2026-03-08 01:45 半小时 排练");
    x.enter();await tick();eq("correct half hour ends in gap: no write",[x.alive(),x.btn.disabled,submits.length,[...files],x.msg().includes("End")],[true,true,n,prior,true]);
    x.text("2026-03-08 03:15 半小时 排练");x.enter();await tick();const e=(await store.loadAll()).events.find(event=>event.id===submits[n].id);
    eq("corrected in same modal",[x.alive(),submits.length,e?.title,e?.startsAt,e?.endsAt],[false,n+1,"排练","2026-03-08T03:15:00","2026-03-08T03:45:00"]);
  } finally {if(savedZone===undefined)delete process.env.TZ;else process.env.TZ=savedZone;}
  // Newly exposed title edges are data, not generic cleanup opportunities.
  const literalZone=process.env.TZ;
  try {
    process.env.TZ="Asia/Shanghai";
    for(const [raw,title,end] of [
      ["00:30 半小时 于谦访谈","于谦访谈","01:00"],
      ["00:30 半个小时 在水一方","在水一方","01:00"],
      ["00:30 半小时 去散步","去散步","01:00"],
      ["读《活着》 00:30 半小时","读《活着》","01:00"],
      ["00:30 半小时 读《活着》","读《活着》","01:00"],
      ["00:30 半小时 (A) 接见","(A) 接见","01:00"],
      ["00:30 半小时 《活着》 @书房 #阅读","《活着》","01:00"],
      ["00:30 半小时 “于”","“于”","01:00"],
      ["00:30 半小时 琴","琴","01:00"],
      ["00:30 半小时 组A  第二场","组A  第二场","01:00"],
      ["在水一方 00:30 半小时 读《活着》","在水一方 读《活着》","01:00"],
      ["00:30 半小时 于","半小时","01:30"],
      ["00:30 半小时 在","半小时","01:30"],
      ["00:30 半小时 去","半小时","01:30"],
      ["00:30 半小时 （）","半小时","01:30"],
    ]) {
      const x=dialog(),n=submits.length;x.text("2026-03-08 "+raw);
      eq(raw+" ready",[x.btn.disabled,x.msg()],[false,""]);
      x.enter();await tick();eq(raw+" one confirmed save",[submits.length,x.alive()],[n+1,false]);
      const e=(await store.loadAll()).events.find(event=>event.id===submits[n].id);
      eq(raw+" literal title reread",[e?.title,e?.startsAt,e?.endsAt],[title,"2026-03-08T00:30:00","2026-03-08T"+end+":00"]);
    }
  } finally {if(literalZone===undefined)delete process.env.TZ;else process.env.TZ=literalZone;}
  // The date slot must not silently become text and redirect a write to today.
  const dateZone=process.env.TZ;
  try {
    for(const [zone, raw, date] of [
      ["Asia/Shanghai","2027-02-29 09:30 复诊","2027-02-29"],
      ["UTC","  2026-04-31　08:15 锻炼","2026-04-31"],
      ["UTC","2028-13-01 23:30-00:15 夜读","2028-13-01"],
      ["UTC","1900-02-29 3:15pm Appointment","1900-02-29"],
      ["America/New_York","2027-00-01 下午三点 半小时 练琴","2027-00-01"],
      ["Asia/Shanghai","2028-02-30 全天 聚会","2028-02-30"],
      ["Asia/Shanghai","2026-05-00 早上九点 纪念明天","2026-05-00"],
      ["UTC","2026-02-31 09:00 核对 2026-03-02 的预约","2026-02-31"],
      ["Pacific/Apia","2011-12-30 12:00 会面","2011-12-30"],
      ["UTC","2027-02-29 2pm arrive; 16:00 depart","2027-02-29"],
      ["Asia/Shanghai","2027-02-29 2 PM 明天 16:00 出发","2027-02-29"],
      ["UTC","2027-02-29 10:30am meeting @Room-16:00","2027-02-29"],
      ["UTC","2027-02-29 2pm-16:00 meeting","2027-02-29"],
      ["Asia/Shanghai","2027-02-29 下午三点 报到; 16:00 离开","2027-02-29"],
      ["Asia/Shanghai","2027-02-29 下午三点 半小时 提示 45min","2027-02-29"],
      ["Pacific/Apia","2011-12-30 全天 会面","2011-12-30"],
    ]) {
      process.env.TZ=zone;const x=dialog(),n=submits.length,prior=[...files],sent=sync;
      x.text(raw);
      eq(raw+" date diagnostic, not fallback preview",[x.btn.disabled,x.preview(),x.input.getAttribute("aria-invalid")],[true,date,"true"]);
      eq(raw+" actionable local error",x.msg().includes(date)&&/correct.+date/i.test(x.msg()),true);
      eq(raw+" accessible diagnostic",x.input.getAttribute("aria-describedby"),x.m.contentEl.querySelector("[role=status]").id);
      x.enter();x.btn.click();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(raw+" no onSave/file change or sync",[submits.length,[...files],sync],[n,prior,sent]);
      eq(raw+" keeps editable draft",[x.alive(),x.input.value,x.input.readOnly],[true,raw,false]);
      x.text("2028-02-29 23:45 半小时 排练");
      eq(raw+" correction cleared",[x.btn.disabled,x.input.hasAttribute("aria-invalid"),x.msg()],[false,false,""]);
      x.enter();await tick();
      const e=(await store.loadAll()).events.find(event=>event.id===submits[n].id);
      eq(raw+" corrected once and reloaded",[x.alive(),submits.length,sync,e?.title,e?.startsAt,e?.endsAt],[false,n+1,sent+1,"排练","2028-02-29T23:45:00","2028-03-01T00:15:00"]);
    }
    for(const [zone,raw,start,end,title] of [
      ["Asia/Shanghai","2011-12-30 12:00 会面","2011-12-30T12:00:00","2011-12-30T13:00:00","会面"],
      ["Pacific/Apia","2011-12-29 10:00 before","2011-12-29T10:00:00","2011-12-29T11:00:00","before"],
      ["Pacific/Apia","2011-12-31 全天 after","2011-12-31",undefined,"after"],
      ["America/Sao_Paulo","2018-11-04 12:00 daytime","2018-11-04T12:00:00","2018-11-04T13:00:00","daytime"],
      ["UTC","2028-02-29 2pm arrive; 16:00 depart","2028-02-29T16:00:00","2028-02-29T17:00:00","2pm arrive; depart"],
      ["UTC","2000-02-29 3pm leap","2000-02-29T15:00:00","2000-02-29T16:00:00","leap"],
      ["Asia/Shanghai","2028-02-29 09:15 讨论 2027-02-29","2028-02-29T09:15:00","2028-02-29T10:15:00","讨论 2027-02-29"],
    ] as const) {
      process.env.TZ=zone;const x=dialog(),n=submits.length;x.text(raw);eq(raw+" no false diagnostic",[x.btn.disabled,x.msg()],[false,""]);
      x.enter();await tick();const e=(await store.loadAll()).events.find(event=>event.id===submits[n].id);
      eq(raw+" persisted valid civil date",[x.alive(),submits.length,e?.startsAt,e?.endsAt,e?.title],[false,n+1,start,end,title]);
    }
    process.env.TZ="Asia/Shanghai";
    for(const raw of ["2027-02-29 档案编号","引用 2027-02-29 09:30 开会","《2027-02-29 09:30 档案》",
      "2027-02-29 三点意见","2027-02-29 全天候服务","2027-02-29v2 09:30 历史版本","0099-01-05 08:00 档案",
      "2027-02-29 2pmX marker 16:00","2027-02-29 09:00ish marker 16:00","2027-02-29 三点意见 16:00",
      "2027-02-29 2pm-version marker 16:00","2027-02-29 09:00-10:00ish literal"]) {
      const x=dialog();x.text(raw);eq(raw+" not classified as impossible schedule date",[x.msg(),x.input.hasAttribute("aria-invalid")],["",false]);x.m.close();
    }
    const direct=dialog(),n=submits.length,before=[...files],sent=sync;
    direct.text("2028-02-29 09:00 Valid");direct.input.value="2027-02-29 09:00 Wrong";
    direct.btn.dispatchEvent(new dom.window.Event("click"));await tick();
    eq("invalid date at submit even without input event",[direct.alive(),direct.preview(),direct.input.value,direct.btn.disabled,submits.length,[...files],sync],[true,"2027-02-29","2027-02-29 09:00 Wrong",true,n,before,sent]);direct.m.close();
  } finally {if(dateZone===undefined)delete process.env.TZ;else process.env.TZ=dateZone;}
  // R18: submit via the registered command; check the actual monthly note reread.
  const zone18=process.env.TZ;
  try {
    process.env.TZ="Asia/Shanghai";
    for(const [raw,title,from,to] of [
      ["9am–5pm 工作","工作","09:00","17:00"], ["9:00am-5:00pm Work","Work","09:00","17:00"],
      ["09:15 AM — 05:47 pm 于谦访谈","于谦访谈","09:15","17:47"], ["12am至12pm 读《活着》","读《活着》","00:00","12:00"],
      ["12pm 到 12am (A)  演出!","(A)  演出!","12:00","+00:00"], ["11:55pm~1:07am 夜读","夜读","23:55","+01:07"],
      ["12:01aM ～ 12:01 AM 相同","相同","00:01","+00:01"], ["9am-5pm 半小时 讲座","半小时 讲座","09:00","17:00"],
      ["9am–5pm 全天候服务","全天候服务","09:00","17:00"], ["9am–5pm 《@你》","《@你》","09:00","17:00"],
      ["9am–5pm 看《9:30am–10:30am》","看《9:30am–10:30am》","09:00","17:00"],
      ["9am–5pm 读《全天 工作》 @书房 #阅读","读《全天 工作》","09:00","17:00"],
      ["9am–5pm 对照 a@b.cn 与 C#","对照 a@b.cn 与 C#","09:00","17:00"],
      ["全天 9am–5pm 工作","工作","all",""], ["9:10am-5:05pm 全天 工作","工作","all",""],
      // R19 intentionally supersedes exactly these two R18 compatibility controls.
      // dev/replay-mixed-range.mjs replays BOTH historical and candidate expectations on their respective binaries.
      ["9am-17:00 old","old","09:00","17:00"], ["9:00-5pm old","old","09:00","17:00"],
      ["13am-5pm old","5pm old","13:00","14:00"], ["9am-5pmX old","5pmX old","09:00","10:00"],
      ["9am-5pm - 6pm old","5pm - 6pm old","09:00","10:00"], ["8:00 later 9am-5pm","later 9am-5pm","08:00","09:00"],
      ["08:00-09:15 9am-5pm","9am-5pm","08:00","09:15"], ["08:15-08:15 Control","Control","08:15","+08:15"],
      ['"9am-5pm" show','5pm" show',"09:00","10:00"],
    ]) {
      const x=dialog(),n=submits.length,sent=sync;x.text("2028-02-29 "+raw);
      eq(raw+" ready",[x.btn.disabled,x.msg(),x.preview().includes(from==="all"?"All day":from)],[false,"",true]);
      if(raw==="9am–5pm 工作")eq("range duration preview",x.preview(),"2028-02-29 · 09:00 · 8h");
      x.enter();x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(raw+" saved once",[submits.length,sync,x.alive()],[n+1,sent+1,false]);
      const loaded=await store.loadAll(),e=loaded.events.find(event=>event.id===submits[n].id);
      eq(raw+" title and endpoints reread",[e?.title,e?.startsAt,e?.endsAt,e?.isAllDay,loaded.duplicates],
        [title,from==="all"?"2028-02-29":"2028-02-29T"+from+":00",!to?undefined:(to.startsWith("+")?"2028-03-01T":"2028-02-29T")+to.replace("+","")+":00",from==="all",0]);
      if(raw.includes("@书房"))eq(raw+" metadata",[e?.place,e?.category],["书房","阅读"]);
    }
    for(const raw of ["9am–5pm","9am–5pm @Room #Work","9am–5pm !!!"]) {
      const x=dialog(),n=submits.length,sent=sync,before=[...files];x.text("2028-02-29 "+raw);x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(raw+" no manufactured title",[x.alive(),x.btn.disabled,submits.length,sync,[...files]],[true,true,n,sent,before]);x.m.close();
    }
    for(const [zone,raw,needle] of [
      ["America/New_York","2026-03-08 2:10am–4am gap","Start"],["America/New_York","2026-03-08 1am–2:10am gap","End"],
      ["America/New_York","2026-03-07 11pm-2:10am gap","End"],["Pacific/Apia","2011-12-29 11pm–1am gap","End"],
      ["Asia/Shanghai","2027-02-29 9:15am-5:05pm Work","2027-02-29"],
    ]) {
      process.env.TZ=zone;const x=dialog(),n=submits.length,sent=sync,before=[...files];x.text(raw);x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(raw+" protected",[x.alive(),x.btn.disabled,x.msg().includes(needle),x.input.value,submits.length,sync,[...files]],[true,true,true,raw,n,sent,before]);
      x.text("2026-03-08 3:10am-4:10am Corrected");x.enter();await tick();const e=(await store.loadAll()).events.find(event=>event.id===submits[n].id);
      eq(raw+" correction saved",[x.alive(),submits.length,sync,e?.title,e?.startsAt,e?.endsAt],[false,n+1,sent+1,"Corrected","2026-03-08T03:10:00","2026-03-08T04:10:00"]);
    }
    process.env.TZ="Asia/Shanghai";
    for(const [raw,title,day] of [["9am–5pm Work","Work","2027-01-01"],["明天 9am-5pm 第二天","第二天","2027-01-02"],
      ["明天 9am–5pm 对照《2031-11-21》","对照《2031-11-21》","2027-01-02"],["today 9am–5pm 查 2028-11-10 的档案","查 2028-11-10 的档案","2027-01-01"],["9am–5pm 核对《2031-11-21》","核对《2031-11-21》","2027-01-01"],["9am–5pm 演讲 @Room2031-11-21","演讲","2027-01-01"]]) {
      const x=dialog(),n=submits.length;x.text(raw);x.enter();await tick();const e=(await store.loadAll()).events.find(event=>event.id===submits[n].id);
      eq(raw+" leading field",[x.alive(),e?.title,e?.startsAt,e?.endsAt],[false,title,day+"T09:00:00",day+"T17:00:00"]);
    }
  } finally {if(zone18===undefined)delete process.env.TZ;else process.env.TZ=zone18;}
  // R19: exact scheduling slot only. These exercise the real command, modal,
  // local store and subsequent reread. No external calendar is contacted.
  const zone19=process.env.TZ;
  try {
    process.env.TZ="Asia/Shanghai";
    for(const [draft,title,from,to,place,category] of [
      ["2028-02-29 9am-17:00 Work","Work","2028-02-29T09:00","2028-02-29T17:00"],
      ["2028-02-29 09:00-5pm Work","Work","2028-02-29T09:00","2028-02-29T17:00"],
      ["2028-02-29 9:13 aM — 17:45  读《书》 @A #B","读《书》","2028-02-29T09:13","2028-02-29T17:45","A","B"],
      ["2028-02-29 11:57PM　到　0:15 于谦 （A）!","于谦 （A）!","2028-02-29T23:57","2028-03-01T00:15"],
      ["2028-02-29 00:00 ～ 12:00AM 同时","同时","2028-02-29T00:00","2028-03-01T00:00"],
      ["2028-02-29 12:00~12 PM noon","noon","2028-02-29T12:00","2028-03-01T12:00"],
      ["2028-02-29 1pm至14:31 讲座 11:35 #工作","讲座 11:35","2028-02-29T13:00","2028-02-29T14:31",undefined,"工作"],
      ["2028-02-29 12am–24:00 闭馆","闭馆","2028-02-29T00:00","2028-03-01T00:00"],
      ["2028-12-31 11:59pM-24:00 跨年","跨年","2028-12-31T23:59","2029-01-01T00:00"],
      ["2028-02-29 8am–17:01 读《全天 @甲 #乙》 a@b.cn 与 C# @书房 #阅读","读《全天 @甲 #乙》 a@b.cn 与 C#","2028-02-29T08:00","2028-02-29T17:01","书房","阅读"],
      ["2028-02-29 8:50-3:45pm 全天候  半小时 套餐","全天候  半小时 套餐","2028-02-29T08:50","2028-02-29T15:45"],
      ["9:11-12:03pm work","work","2027-01-01T09:11","2027-01-01T12:03"],
      ["9:11-12:03pm tomorrow work","work","2027-01-02T09:11","2027-01-02T12:03"],
      ["9:11-12:03pm 查《2031-11-12》 @Room2031-11-14","查《2031-11-12》","2027-01-01T09:11","2027-01-01T12:03","Room2031-11-14"],
      ["明天 9:11-12:03pm 查 2031-11-12 的文件","查 2031-11-12 的文件","2027-01-02T09:11","2027-01-02T12:03"],
      ["today 9am-17:00 查《2031-11-12》","查《2031-11-12》","2027-01-01T09:00","2027-01-01T17:00"],
      ["明天 9:11-12:03pm 值班 @Room2031-11-14 #组","值班","2027-01-02T09:11","2027-01-02T12:03","Room2031-11-14","组"],
    ] as const) {
      const x=dialog(),n=submits.length,q=sync;x.text(draft);
      eq(draft+" enables correct start",[x.btn.disabled,x.msg(),x.preview().includes(from.slice(11))],[false,"",true]);
      x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(draft+" exactly one local submission + dispatch",[submits.length,sync,x.alive()],[n+1,q+1,false]);
      const loaded=await store.loadAll(),e=loaded.events.find(event=>event.id===submits[n].id);
      eq(draft+" persisted literal and endpoints",[e?.title,e?.startsAt,e?.endsAt,e?.isAllDay,e?.place,loaded.duplicates],[title,from+":00",to+":00",false,place,0]);
      if(category)eq(draft+" category",e?.category,category);
    }
    for(const [draft,day,title] of [
      ["2028-02-29 全天 24:00-5pm 修整","2028-02-29","修整"],
      ["明天 全天 09:11-12:03pm 查《2031-11-12》","2027-01-02","查《2031-11-12》"],
      ["2028-02-29 9am-17:00 全天 修整","2028-02-29","修整"],
    ] as const){
      const x=dialog(),n=submits.length;x.text(draft);x.enter();await tick();
      const e=(await store.loadAll()).events.find(event=>event.id===submits[n]?.id);
      eq(draft+" all-day priority",[x.alive(),e?.title,e?.isAllDay,e?.startsAt,e?.endsAt],[false,title,true,day,undefined]);
    }
    for(const [zone,draft,needle] of [
      ["UTC","2028-02-29 24:00-5pm meeting","next date"],
      ["America/New_York","2026-03-08 2:09am–04:30 gap","Start"],
      ["America/New_York","2026-03-08 02:10–5am gap","Start"],
      ["America/New_York","2026-03-08 1:30am–02:20 gap","End"],
      ["America/New_York","2026-03-07 23:50-2:20am gap","End"],
      ["Pacific/Apia","2011-12-29 10pm–24:00 skipped","End"],
      ["Australia/Lord_Howe","2026-10-04 02:05–4am gap","Start"],
      ["UTC","2027-02-29 9am–17:00 impossible","2027-02-29"],
      ["UTC","2027-02-29 09:15–5pm impossible","2027-02-29"],
      ["UTC","2027-02-29 24:00–5pm invalid date first","2027-02-29"],
    ] as const) {
      process.env.TZ=zone;const x=dialog(),n=submits.length,q=sync,prior=[...files];x.text(draft);
      eq(draft+" actionable write guard",[x.input.getAttribute("aria-invalid"),x.btn.disabled,x.msg().includes(needle)],["true",true,true]);
      x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(draft+" no mutation and draft retained",[x.alive(),x.input.value,x.input.readOnly,submits.length,sync,[...files]],[true,draft,false,n,q,prior]);
      x.text("2028-03-01 00:00–5am corrected");x.enter();await tick();
      const e=(await store.loadAll()).events.find(ev=>ev.id===submits[n]?.id);
      eq(draft+" valid correction reread",[x.alive(),submits.length,sync,e?.title,e?.startsAt,e?.endsAt],[false,n+1,q+1,"corrected","2028-03-01T00:00:00","2028-03-01T05:00:00"]);
    }
    for(const raw of ["9am-17:00","09:00-5pm !!","09:00-5pm @Room #Work"]){
      const x=dialog(),n=submits.length,q=sync,prior=[...files];x.text("2028-02-29 "+raw);x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(raw+" no invented title",[x.alive(),x.btn.disabled,submits.length,sync,[...files]],[true,true,n,q,prior]);x.m.close();
    }
    const direct19=dialog(),n=submits.length,q=sync,prior=[...files];
    direct19.text("2028-02-29 00:00-5pm Test");direct19.input.value="2028-02-29 24:00-5pm Test";direct19.btn.dispatchEvent(new dom.window.Event("click"));await tick();
    eq("mixed-start check on submit without input event",[direct19.alive(),direct19.btn.disabled,direct19.msg().includes("next date"),submits.length,sync,[...files]],[true,true,true,n,q,prior]);direct19.m.close();
  } finally {if(zone19===undefined)delete process.env.TZ;else process.env.TZ=zone19;}
  // R20: exact end-of-day in an explicit pure 24-hour range, not free text.
  const zone20=process.env.TZ;
  try {
    process.env.TZ="Asia/Shanghai";
    for(const [draft,title,start,end,zone,place,category] of [
      ["2028-02-29 09:00-24:00 old","old","2028-02-29T09:00","2028-03-01T00:00"],
      ["2028-02-29 00:00~24:00 full day","full day","2028-02-29T00:00","2028-03-01T00:00"],
      ["2028-12-31 23:59至24:00 跨年","跨年","2028-12-31T23:59","2029-01-01T00:00"],
      ["2026-03-08 00:00 — 24:00 DST short day","DST short day","2026-03-08T00:00","2026-03-09T00:00","America/New_York"],
      ["2026-11-01 00:00–24:00 DST long day","DST long day","2026-11-01T00:00","2026-11-02T00:00","America/New_York"],
      ["2028-04-30 8:01　到　24:00 查《全天 @甲 #乙》  C# @书房 #阅读","查《全天 @甲 #乙》  C#","2028-04-30T08:01","2028-05-01T00:00","Asia/Shanghai","书房","阅读"],
      ["明天 9:11 ～ 24:00 查 2031-11-12 的档案","查 2031-11-12 的档案","2027-01-02T09:11","2027-01-03T00:00"],
      ["9:11-24:00 值班 @Room2031-11-14","值班","2027-01-01T09:11","2027-01-02T00:00","Asia/Shanghai","Room2031-11-14"],
      ["9:11-24:00 tomorrow 闭馆","闭馆","2027-01-02T09:11","2027-01-03T00:00"],
      ["2028-02-29 23:58-24:00 24:00 小剧场","24:00 小剧场","2028-02-29T23:58","2028-03-01T00:00"],
    ] as const){
      process.env.TZ=zone||"Asia/Shanghai";const x=dialog(),n=submits.length,q=sync;x.text(draft);
      eq(draft+" preview",[x.btn.disabled,x.msg(),x.preview().startsWith(start.slice(0,10)+" · "+start.slice(11))],[false,"",true]);
      if(title==="old")eq("end of day duration preview",x.preview(),"2028-02-29 · 09:00 · 15h");
      x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      const loaded=await store.loadAll(),e=loaded.events.find(v=>v.id===submits[n]?.id);
      eq(draft+" single registered action",[x.alive(),submits.length,sync,loaded.duplicates],[false,n+1,q+1,0]);
      eq(draft+" persisted",[e?.title,e?.startsAt,e?.endsAt,e?.isAllDay,e?.place],[title,start+":00",end+":00",false,place]);
      if(category)eq(draft+" category",e?.category,category);
    }
    for(const draft of ["2028-02-29 全天 24:00-09:00 全天字段","2028-02-29 09:00-24:00 全天 全天字段"]){
      const x=dialog(),n=submits.length;x.text(draft);x.enter();await tick();const e=(await store.loadAll()).events.find(v=>v.id===submits[n]?.id);
      eq(draft+" explicit all-day priority",[x.alive(),e?.title,e?.isAllDay,e?.startsAt,e?.endsAt],[false,"全天字段",true,"2028-02-29",undefined]);
    }
    for(const [zone,draft,needle] of [
      ["UTC","2028-02-29 24:00-09:00 Old","next date"],["UTC","2028-02-29 24:00-24:00 Same","next date"],
      ["Asia/Shanghai","2027-02-29 09:00-24:00 nonleap","2027-02-29"],["UTC","2027-02-29 24:00-8:00 nonleap","2027-02-29"],
      ["America/New_York","2026-03-08 02:15-24:00 gap","Start"],["Australia/Lord_Howe","2026-10-04 02:10-24:00 gap","Start"],
      ["America/Sao_Paulo","2018-11-03 19:15-24:00 midnight gap","End"],
      ["Pacific/Apia","2011-12-29 10:15-24:00 skipped end date","End"],
      ["Pacific/Apia","2011-12-30 09:00-24:00 skipped start date","2011-12-30"],
    ] as const){
      process.env.TZ=zone;const x=dialog(),n=submits.length,q=sync,before=[...files];x.text(draft);
      eq(draft+" corrective feedback",[x.input.getAttribute("aria-invalid"),x.btn.disabled,x.msg().includes(needle)],["true",true,true]);
      x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(draft+" no mutation",[x.alive(),x.input.readOnly,x.input.value,submits.length,sync,[...files]],[true,false,draft,n,q,before]);
      x.text("2028-03-01 00:00-24:00 corrected");x.enter();await tick();const e=(await store.loadAll()).events.find(v=>v.id===submits[n]?.id);
      eq(draft+" correction reread",[x.alive(),submits.length,sync,e?.title,e?.startsAt,e?.endsAt],[false,n+1,q+1,"corrected","2028-03-01T00:00:00","2028-03-02T00:00:00"]);
    }
    process.env.TZ="Asia/Shanghai";
    for(const raw of ["09:00-24:00","00:00-24:00 !!!","23:59-24:00 @Room #Work"]){
      const x=dialog(),n=submits.length,q=sync,before=[...files];x.text("2028-02-29 "+raw);x.enter();x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
      eq(raw+" not a title",[x.alive(),x.btn.disabled,submits.length,sync,[...files]],[true,true,n,q,before]);x.m.close();
    }
    const x=dialog(),n=submits.length,q=sync,before=[...files];x.text("2028-02-29 09:00-24:00 valid");x.input.value="2028-02-29 24:00-09:00 correction";x.btn.dispatchEvent(new dom.window.Event("click"));await tick();
    eq("submit revalidates 24:00 starting field",[x.alive(),x.btn.disabled,x.msg().includes("next date"),submits.length,sync,[...files]],[true,true,true,n,q,before]);x.m.close();
  } finally {if(zone20===undefined)delete process.env.TZ;else process.env.TZ=zone20;}
  console.log("Quick Add save lifecycle: "+checks+" checks passed (registered command and RAM month store)");
} finally {(globalThis as any).Date=RealDate;dom.window.close();}
