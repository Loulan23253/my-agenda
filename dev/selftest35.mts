// R26: registered category/search intersection, synthetic monthly Markdown in RAM.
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
const ev=(day:string,title:string,cat="Work",at="09:00:00",end="10:00:00")=>({
 id:title,title,startsAt:day+"T"+at,endsAt:day+"T"+end,isAllDay:false,category:cat});

// Controls are exercised through their registered DOM listeners, including search's debounce.
const events=[
  ev("2027-01-05","Dentist","Personal","08:00:00","08:30:00"),
  ev("2027-01-05","Deadline","Work","09:00:00","09:30:00"),
  ev("2027-01-05","Reminder","","10:00:00","10:30:00"),
];
await p.notes.saveChanges(events,await p.notes.loadAll());
const original=[...files], wrote=writes, settingsBefore=JSON.stringify(p.settings);
let settingSaves=0; p.saveData=async()=>{settingSaves++;};
const v=factory!({});v.ctx.today=()=>new Date(2027,0,5,12);v.anchor=v.ctx.today();
doc.body.append(v.contentEl);
const tick=()=>new Promise<void>(r=>setImmediate(r)), q=(s:string)=>v.contentEl.querySelector(s);
const nodes=(s:string)=>[...v.contentEl.querySelectorAll(s)], chips=()=>nodes(".ag2-chip");
const rows=()=>nodes(".ag2-event-title").map(n=>n.textContent);
const chip=async(name:string)=>{const c=chips().find(n=>n.textContent===name);assert.ok(c,name);c.click();await tick();};
const search=async(s:string)=>{const n=q(".ag2-searchinput");n.value=s;n.dispatchEvent(new w.Event("input"));
 await new Promise<void>(r=>setTimeout(r,230));await tick();};
let count=0;
const eq=(why:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,why);count++;};
function state(label:string,visible:string[],labels:string[],off:string[]){
 eq(label+" rows",rows(),visible);
 eq(label+" category controls",chips().map(n=>n.textContent),labels);
 eq(label+" off categories",chips().filter(n=>n.textContent!=="All"&&n.classList.contains("off")).map(n=>n.textContent),off);
 const groups=nodes(".ag2-daygroup");
 eq(label+" per-day counts",groups.map(n=>n.querySelector(".ag2-daycount").textContent),
   groups.map(n=>String(n.querySelectorAll(".ag2-event-row").length)));
 eq(label+" empty hint",!!q(".ag2-empty"),visible.length===0);
}
const all=["All","Personal","Work"], both=["Dentist","Deadline","Reminder"];
try{
 await v.onOpen();await tick();state("no text filter",both,all,[]);
 await chip("Personal");state("manual hide",["Deadline","Reminder"],all,["Personal"]);
 await search("dentist");state("hidden-only text result",[],all,["Personal"]);
 await chip("Personal");state("explicitly reveal even while searching",["Dentist"],all,[]);
 eq("matched visible text is highlighted",q(".ag2-mark").textContent,"Dentist");
 await chip("Personal");await search("deadline");state("visible-only text result",["Deadline"],all,["Personal"]);
 await search("no matching keyword");state("no text matches",[],all,["Personal"]);
 await search("");state("clear retains manual choice",["Deadline","Reminder"],all,["Personal"]);
 await chip("Work");state("both categorized rows off",["Reminder"],all,["Personal","Work"]);
 await search("reminder");state("uncategorized match",["Reminder"],all,["Personal","Work"]);
 await search("dentist");await chip("All");state("All explicitly resets while searching",["Dentist"],all,[]);
 await search("");state("restored unfiltered",both,all,[]);
 eq("UI preserved fixture content",[...files],original);eq("no UI note writes",writes,wrote);
 eq("no settings mutation",JSON.stringify(p.settings),settingsBefore);eq("no settings save",settingSaves,0);
 // A genuine external change to this RAM fixture (not a search) may retire an absent category.
 await chip("Personal");
 const pathKey=original[0][0];const previousText=files.get(pathKey)!;
 const blocks=previousText.split(/(?=^##[ \t])/m);
 const keep=blocks.filter(block=>!block.includes("Dentist"));assert.equal(keep.length,blocks.length-1);
 files.set(pathKey,keep.join(""));
 p.invalidate();v.rerender();await tick();state("only one actual category",["Deadline","Reminder"],[],[]);
 files.set(pathKey,previousText);p.invalidate();v.rerender();await tick();state("returning actual category",both,all,[]);
 // Configured categories are a separate, ordered source of truth. Do not union with inferred labels.
 p.settings.calendars=[{enabled:true,category:" Work "},{enabled:false,category:"Disabled"},
   {enabled:true,category:"Empty calendar"},{enabled:true,category:"Work"}];
 const configured=JSON.stringify(p.settings.calendars), cfg=["All","Work","Empty calendar"];
 v.rerender();await tick();state("configured categories keep their order",both,cfg,[]);
 await chip("Work");await search("deadline");state("configured category remains hidden",[],cfg,["Work"]);
 await search("dentist");state("unconfigured category remains visible",["Dentist"],cfg,["Work"]);
 eq("configured choices unchanged",JSON.stringify(p.settings.calendars),configured);
 eq("exact fixture restored",[...files],original);eq("no additional UI writes",writes,wrote);
 eq("no settings save after further interactions",settingSaves,0);eq("no sync",syncs,0);eq("no notices",notices,[]);
 console.log(count+" registered category/search checks passed");
}finally{await v.onClose();dom.window.close();}
