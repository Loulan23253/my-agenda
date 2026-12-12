// Registered Day/Week timed block gestures, synthetic geometry, real in-memory VaultFileIO/MonthlyNoteStore.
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
let writes=0, syncs=0;
const vault={on:noop,getAbstractFileByPath:()=>undefined,createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,s:string)=>{assert.ok(!files.has(k));files.set(k,s);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>files.get(k)??null,
 list:async()=>({files:[...files.keys()]}),process:async(k:string,f:Function)=>{files.set(k,f(files.get(k)!));writes++;}}};
let factory:Function;
const p=new m.exports.default();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},
 loadData:async()=>({lang:"en",folder:"Fixture"}),loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,
 registerView:(id:string,f:Function)=>{assert.equal(id,"myagenda-v2-panel");factory=f;},
 addRibbonIcon:noop,addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,
 recordMonthActivity:noop,syncNow:()=>{syncs++;}});
await p.onload();
hp.removeClass=function(...c:string[]){this.classList.remove(...c);};
Object.assign(p,{refreshPanels:noop,refreshTodayInjection:noop});
const tick=()=>new Promise<void>(r=>setImmediate(r));
const TZ=process.env.TZ;
let checks=0;
const eq=(name:string,actual:unknown,want:unknown)=>{assert.deepEqual(actual,want,name);checks++;};
function rect(n:any,top:number,height:number,left:number,width:number){
 n.getBoundingClientRect=()=>({top,height,bottom:top+height,left,width,right:left+width});
}
function minute(t:string){const [h,m]=t.split(":").map(Number);return h*60+m;}
function fire(b:any,type:string,x:number,y:number) {
 const e=new w.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,button:0});
 Object.defineProperties(e,{pointerId:{value:1},isPrimary:{value:true}}); b.dispatchEvent(e);
}
type Case={label:string; day:string; tab?:"day"|"week"; targetCol?:number; zone?:string; src?:[string,string];
 start?:string; end?:string; dropMinute:number; resize?:boolean; reject?:boolean; cancel?:boolean};
async function run(c:Case){
 process.env.TZ=c.zone??TZ??"UTC";files.clear();dirs.clear();p.invalidate();notices.length=0;
 const [sh,eh]=c.src??["12:00","13:00"],seed={id:"one",title:"Meeting",category:"Work",notes:"unchanged text",
   startsAt:c.day+"T"+sh+":00",endsAt:c.day+"T"+eh+":00",isAllDay:false};
 await p.notes.saveChanges([seed],await p.notes.loadAll());
 const old=[...files],before=writes,oldSyncs=syncs;
 const v=factory!({}); v.tab=c.tab??"day";v.anchor=new Date(c.day+"T12:00:00");v.ctx.today=()=>new Date(v.anchor);
 await v.buildResults(v.contentEl.createDiv());
 const b=v.contentEl.querySelector(".ag2-grid-block");assert.ok(b,c.label+" registered an event block");
 const col=b.parentElement,wrap=col.parentElement,body=wrap.parentElement,cols=[...wrap.querySelectorAll(".ag2-grid-col")];
 const home=cols.indexOf(col);assert.notEqual(home,-1);
 rect(body,0,1440,0,100*cols.length);rect(wrap,0,1440,0,100*cols.length);cols.forEach((n,i)=>rect(n,0,1440,i*100,100));
 const sm=minute(sh),em=minute(eh),initial:capture=state(b);rect(b,sm,em-sm,home*100,100);
 const x=(c.targetCol??home)*100+50,down=c.resize?em-2:sm+7,up=c.resize?down+(c.dropMinute-em):c.dropMinute;
 fire(b,"pointerdown",home*100+50,down);fire(b,"pointermove",x,up);fire(b,c.cancel?"pointercancel":"pointerup",x,up);
 await tick();await tick();
 const result=(await p.notes.loadAll()).events,raw=[...files.values()].join("\n");
 eq(c.label+": right event identity",result.map((e:any)=>[e.id,e.title,e.category]),[["one","Meeting","Work"]]);
 eq(c.label+": no leftover ghost/source",(!wrap.querySelector(".ag2-drag-ghost")&&!b.classList.contains("is-drag-source")),true);
 if(c.reject||c.cancel){
  eq(c.label+": old view restored",state(b),initial);eq(c.label+": exact bytes unchanged",[...files],old);
  eq(c.label+": no write/sync",[writes,syncs],[before,oldSyncs]);
  eq(c.label+": truthful localized feedback",notices.length=== (c.reject?1:0) && (!c.reject||/nothing was changed/i.test(notices[0])),true);
 }else{
  eq(c.label+": stored start/end",[result[0].startsAt,result[0].endsAt],[c.start,c.end]);
  eq(c.label+": markdown as saved",raw.includes("- starts:: "+c.start+"\n")&&raw.includes("- ends:: "+c.end+"\n"),true);
  eq(c.label+": expected monthly writes/no rejection",[writes-before,notices.length],[c.start?.slice(0,7)===c.day.slice(0,7)?1:2,0]);
 }
 v.contentEl.remove();
}
type capture=[string,string,string|null];
function state(b:any):capture{return [b.style.top,b.style.height,b.textContent];}
try{
 await run({label:"ordinary local move",day:"2026-03-06",dropMinute:840,start:"2026-03-06T14:00:00",end:"2026-03-06T15:00:00"});
 await run({label:"spring afternoon local move",day:"2026-03-08",dropMinute:840,start:"2026-03-08T14:00:00",end:"2026-03-08T15:00:00"});
 await run({label:"autumn afternoon local move",day:"2026-11-01",dropMinute:840,start:"2026-11-01T14:00:00",end:"2026-11-01T15:00:00"});
 await run({label:"spring day resize",day:"2026-03-08",resize:true,dropMinute:825,start:"2026-03-08T12:00:00",end:"2026-03-08T13:45:00"});
 await run({label:"fall day resize",day:"2026-11-01",resize:true,dropMinute:825,start:"2026-11-01T12:00:00",end:"2026-11-01T13:45:00"});
 await run({label:"week cross-column to spring Sunday",day:"2026-03-07",tab:"week",targetCol:6,dropMinute:840,start:"2026-03-08T14:00:00",end:"2026-03-08T15:00:00"});
 await run({label:"week cross-column away from fall Sunday",day:"2026-11-01",tab:"week",targetCol:5,dropMinute:840,start:"2026-10-31T14:00:00",end:"2026-10-31T15:00:00"});
 await run({label:"spring 24:00 endpoint",day:"2026-03-08",dropMinute:1380,start:"2026-03-08T23:00:00",end:"2026-03-09T00:00:00"});
 await run({label:"fall 24:00 endpoint",day:"2026-11-01",resize:true,dropMinute:1440,start:"2026-11-01T12:00:00",end:"2026-11-02T00:00:00"});
 await run({label:"year boundary",day:"2026-12-31",dropMinute:1380,start:"2026-12-31T23:00:00",end:"2027-01-01T00:00:00"});
 await run({label:"abort",day:"2026-03-08",dropMinute:840,cancel:true});
 // These fixtures intentionally use named zones, so even the default Shanghai npm run exercises skipped wall times.
 await run({label:"New York nonexistent start",zone:"America/New_York",day:"2026-03-08",dropMinute:150,reject:true});
 await run({label:"New York nonexistent end",zone:"America/New_York",day:"2026-03-08",dropMinute:90,reject:true});
 await run({label:"New York gap resize",zone:"America/New_York",day:"2026-03-08",src:["00:30","01:30"],resize:true,dropMinute:135,reject:true});
 await run({label:"New York both endpoints exist across gap",zone:"America/New_York",day:"2026-03-08",src:["12:00","14:00"],dropMinute:90,start:"2026-03-08T01:30:00",end:"2026-03-08T03:30:00"});
 await run({label:"NY fold floating wall value",zone:"America/New_York",day:"2026-11-01",dropMinute:90,start:"2026-11-01T01:30:00",end:"2026-11-01T02:30:00"});
 await run({label:"Lord Howe half-hour gap",zone:"Australia/Lord_Howe",day:"2026-10-04",src:["01:00","01:30"],resize:true,dropMinute:135,reject:true});
 await run({label:"Lord Howe valid post-gap",zone:"Australia/Lord_Howe",day:"2026-10-04",dropMinute:840,start:"2026-10-04T14:00:00",end:"2026-10-04T15:00:00"});
 await run({label:"Sao Paulo missing next midnight",zone:"America/Sao_Paulo",day:"2018-11-03",dropMinute:1380,reject:true});
 await run({label:"Apia skipped next day",zone:"Pacific/Apia",day:"2011-12-29",dropMinute:1380,reject:true});
 console.log(checks+" registered grid wall-clock checks passed");
}finally{if(TZ===undefined) delete process.env.TZ;else process.env.TZ=TZ;dom.window.close();}
