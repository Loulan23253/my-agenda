// Registered grid → pointer move → monthly Markdown → reload. Synthetic local notes, no network.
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
let modal:any=null;
let modalOpens=0;
class Modal {
 modalEl=element("div");contentEl=this.modalEl.createDiv();setTitle(_s:string){}
 open(){doc.body.append(this.modalEl);modal=this;modalOpens++;}
 close(){this.modalEl.remove();}
}
const language=process.env.MYAGENDA_SLICE_TEST_LANG==="zh"?"zh":"en";
const stub={...require("./obsidian-cjs-stub.cjs"),Modal,Notice:class{constructor(msg:string){notices.push(msg);}},ItemView:class{contentEl=element("div");async onClose(){}}};
const requireId=(s:string)=>s==="obsidian"?stub:require(s);
const code=process.env.MYAGENDA_TEST_RUNTIME?fs.readFileSync(process.env.MYAGENDA_TEST_RUNTIME,"utf8"):
 (await esbuild.build({stdin:{contents:'export {default} from "./src/main";',resolveDir:path.resolve(import.meta.dirname,"..")},bundle:true,
 platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"})).outputFiles[0].text;
const m={exports:{} as any};new Function("module","exports","require",code)(m,m.exports,requireId);
const files = new Map<string,string>(), dirs = new Set<string>();
let writes=0, syncs=0;
const vault={on:noop,getAbstractFileByPath:()=>undefined,createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,s:string)=>{assert.ok(!files.has(k));files.set(k,s);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,
 list:async()=>({files:[...files.keys()]}),process:async(k:string,f:Function)=>{files.set(k,f(files.get(k)!));writes++;}}};
let factory:Function;
const p=new m.exports.default();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},
 loadData:async()=>({lang:language,folder:"Fixture"}),loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,
 registerView:(id:string,f:Function)=>{assert.equal(id,"myagenda-v2-panel");factory=f;},
 addRibbonIcon:noop,addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,
 recordMonthActivity:noop,syncNow:()=>{syncs++;}});
await p.onload();
hp.removeClass=function(...c:string[]){this.classList.remove(...c);};
Object.assign(p,{refreshPanels:noop,refreshTodayInjection:noop});
const tick=()=>new Promise<void>(r=>setImmediate(r));
let checks=0;
const eq=(name:string,actual:unknown,want:unknown)=>{assert.deepEqual(actual,want,name);checks++;};
function rect(n:any,top:number,height:number,left:number,width:number){
 n.getBoundingClientRect=()=>({top,height,bottom:top+height,left,width,right:left+width});
}
function fire(b:any,type:string,x:number,y:number) {
 const e=new w.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,button:0});
 Object.defineProperties(e,{pointerId:{value:1},isPrimary:{value:true}}); b.dispatchEvent(e);
}

type Tab = "day"|"week";
const baseDay="2026-03-03";
type Case={
 label:string;tab:Tab;src:[string,string?];want?:[string,string];action?:"move"|"resize"|"cancel";
 anchor?:string;target?:number;targetCol?:number;recurrence?:"single"|"series"|"exception";outside?:string;
};
async function run(c:Case, characterize=false) {
 const action=c.action??"move", anchor=c.anchor??baseDay;
 files.clear();dirs.clear();p.invalidate();notices.length=0;modal=null;modalOpens=0;
 const simple:any={id:"short@fixture",title:"Studio check",startsAt:baseDay+"T"+c.src[0],isAllDay:false,notes:"Keep this text",category:"Music"};
 if(c.src[1])simple.endsAt=c.src[1].includes("T")?c.src[1]:baseDay+"T"+c.src[1];
 let fixture:any=simple;
 if(c.recurrence){
  fixture={...simple,repeats:{rule:"FREQ=WEEKLY;COUNT=3"}};
  if(c.recurrence==="exception")fixture.recurrenceOverrides=[{...simple,title:"Rehearsal exception",recurrenceId:"2026-03-10T"+c.src[0],startsAt:"2026-03-10T"+c.src[0],endsAt:"2026-03-10T"+c.src[1]}];
 }
 await p.notes.saveChanges([fixture],await p.notes.loadAll());
 const before=(await p.notes.loadAll()).events[0],counts=[writes,syncs],bytes=[...files.entries()];
 const v=factory!({});v.tab=c.tab;v.anchor=new Date(anchor+"T12:00:00");v.ctx.today=()=>new Date(v.anchor);
 await v.buildResults(v.contentEl.createDiv()); const title=c.recurrence==="exception"?"Rehearsal exception":simple.title;
 const b=[...v.contentEl.querySelectorAll(".ag2-grid-block")].find((el:any)=>el.querySelector(".ag2-block-title")?.textContent===title);
 assert.ok(b,c.label+" registered visible block");const col=b.parentElement,wrap=col.parentElement,cols=[...wrap.querySelectorAll(".ag2-grid-col")],home=cols.indexOf(col);
 rect(wrap.parentElement,0,1440,0,100*cols.length);rect(wrap,0,1440,0,100*cols.length);
 cols.forEach((el,i)=>rect(el,0,1440,100*i,100));
 const top=Math.round(parseFloat(b.style.top)*14.4),height=Math.round(parseFloat(b.style.height)*14.4),bottom=top+height;
 rect(b,top,height,home*100,100);
 const startX=home*100+50,endX=(c.targetCol??home)*100+50;
 const down=action==="resize"?bottom-2:top+Math.min(4,height/4),up=action==="resize"?(c.target??bottom+30)-2:(c.target??1140);
 const state=[b.style.top,b.style.height,b.innerHTML];
 fire(b,"pointerdown",startX,down);fire(b,"pointermove",endX,up);
 assert.ok(b.classList.contains("is-dragging"),c.label+" crossed gesture threshold");
 fire(b,action==="cancel"?"pointercancel":"pointerup",endX,up);
 if(action!=="cancel")b.click();await tick();await tick();
 if(c.recurrence==="series"){
  const choice=modal?.contentEl.querySelectorAll(".ag2-choice");assert.equal(choice?.length,2,c.label+" real scope choice");choice[0].click();await tick();await tick();
 }
 const after=(await p.notes.loadAll()).events;
 let actual=after[0];
 if(c.recurrence==="exception")actual=after[0].recurrenceOverrides[0];
 if(c.recurrence==="single")actual=after.find((e:any)=>e.id!==before.id);
 if(characterize){console.log(JSON.stringify({label:c.label,initial:[before.startsAt,before.endsAt],actual:actual?[actual.startsAt,actual.endsAt]:null,writes:writes-counts[0],notices}));v.contentEl.remove();return;}
 eq(c.label+" cleaned gesture",[wrap.querySelector(".ag2-drag-ghost"),b.classList.contains("is-drag-source"),b.classList.contains("is-dragging")],[null,false,false]);
 eq(c.label+" scope chosen only for series",modalOpens,c.recurrence==="series"?1:0);
 if(action==="cancel"||c.outside){
  eq(c.label+" no original changes",after,[before]);eq(c.label+" Markdown byte stable",[...files.entries()],bytes);
  eq(c.label+" no write or sync",[writes,syncs],counts);eq(c.label+" restored position",[b.style.top,b.style.height,b.innerHTML],state);
  eq(c.label+" notification",notices.length,c.outside?1:0);
 }else{
  const pair=c.want!;eq(c.label+" reloaded endpoints",[actual.startsAt,actual.endsAt],pair);
  const raw=[...files.values()].join("\n");
  // A stored exception's interval is embedded in its parent's JSON field.
  eq(c.label+" both persisted in monthly Markdown",pair.every(x=>raw.includes(x)),true);
  eq(c.label+" metadata preserved",[actual.title,actual.notes,actual.category,actual.isAllDay],[title,"Keep this text","Music",false]);
  eq(c.label+" ordinary persistence",[writes-counts[0],syncs-counts[1],notices.length],[1,1,0]);
  eq(c.label+" correct record count",after.length,c.recurrence==="single"?2:1);
  if(c.recurrence==="single"){eq(c.label+" original stays, one skip",[after[0].startsAt,after[0].skippedDates],[before.startsAt,[anchor]]);}
  if(c.recurrence==="exception"){eq(c.label+" master stays and child keeps identity",[after[0].startsAt,after[0].endsAt,actual.recurrenceId],[before.startsAt,before.endsAt,before.recurrenceOverrides[0].recurrenceId]);}
 }
 v.contentEl.remove();
}
const c=(label:string,src:[string,string?],end:string,opts:Partial<Case>={}):Case=>({label,src,tab:"day",want:[baseDay+"T19:00:00",baseDay+"T"+end],...opts});
const tests:Case[]=[
 c("five-minute day",["09:00:00","09:05:00"],"19:05:00"),
 c("five-minute cross-column week",["09:00:00","09:05:00"],"19:05:00",{tab:"week",targetCol:2,want:["2026-03-04T19:00:00","2026-03-04T19:05:00"]}),
 c("one minute",["09:05:00","09:06:00"],"19:01:00"),
 c("nineteen minutes",["09:00:00","09:19:00"],"19:19:00"),
 c("exactly twenty",["09:00:00","09:20:00"],"19:20:00"),
 c("longer control",["09:03:00","10:13:00"],"20:10:00"),
 c("sub-minute",["09:00:37","09:00:52"],"19:00:15"),
 c("borrow seconds",["09:00:50","09:05:07"],"19:04:17"),
 c("whole minutes with seconds",["09:00:51","09:07:51"],"19:07:00"),
 c("fractional long",["09:00:05","09:50:31"],"19:50:26"),
 c("fully visible ending midnight",["23:45:12","2026-03-04T00:00:00"],"19:14:48"),
 c("bottom clamp to real five minutes",["09:00:00","09:05:00"],"",{target:1440,want:[baseDay+"T23:55:00","2026-03-04T00:00:00"]}),
 c("bottom clamp keeps exact seconds",["09:00:17","09:04:57"],"",{target:1440,want:[baseDay+"T23:55:00",baseDay+"T23:59:40"]}),
 c("top snap to midnight",["09:00:00","09:05:00"],"",{target:4,want:[baseDay+"T00:00:00",baseDay+"T00:05:00"]}),
 c("week cross-column snapping",["09:00:00","09:05:00"],"",{target:1147,tab:"week",targetCol:0,want:["2026-03-02T19:00:00","2026-03-02T19:05:00"]}),
 c("without explicit end retains fallback",["09:00:00"],"20:00:00"),
 c("short visual resize unchanged",["09:00:00","09:05:00"],"",{action:"resize",target:600,want:[baseDay+"T09:00:00",baseDay+"T10:00:00"]}),
 c("cancelled cross-column",["09:00:00","09:05:00"],"",{tab:"week",targetCol:2,action:"cancel"}),
 c("clipped timed guard",["23:58:00","2026-03-04T00:03:00"],"",{outside:"partial",anchor:"2026-03-04"}),
 c("series scope",["09:00:00","09:05:00"],"19:05:00",{recurrence:"series"}),
 c("single later occurrence",["09:00:00","09:05:00"],"",{recurrence:"single",anchor:"2026-03-10",want:["2026-03-10T19:00:00","2026-03-10T19:05:00"]}),
 c("existing exception",["09:00:10","09:05:15"],"",{recurrence:"exception",anchor:"2026-03-10",want:["2026-03-10T19:00:00","2026-03-10T19:05:05"]}),
];
try{
 for(const x of tests)await run(x,process.env.MYAGENDA_CHARACTERIZE==="1");
 if(process.env.MYAGENDA_CHARACTERIZE!=="1")console.log(checks+" registered whole timed move checks passed");
}finally{dom.window.close();}
