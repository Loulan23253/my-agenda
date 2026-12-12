// R28: exercise registered controls against saved synthetic monthly Markdown, never a real vault.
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
let writes=0, syncs=0, reads=0;
const vault={on:noop,getAbstractFileByPath:()=>undefined,createFolder:async(k:string)=>{dirs.add(k);},
 create:async(k:string,s:string)=>{assert.ok(!files.has(k));files.set(k,s);writes++;},
 adapter:{exists:async(k:string)=>dirs.has(k)||files.has(k),read:async(k:string)=>{reads++;return files.get(k)??null;},
 list:async()=>({files:[...files.keys()]}),process:async(k:string,f:Function)=>{files.set(k,f(files.get(k)!));writes++;}}};
let factory:Function;
const p=new m.exports.default();Object.assign(p,{app:{vault,workspace:{onLayoutReady:noop}},
 loadData:async()=>({lang:"en",folder:"Fixture"}),loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,
 registerView:(id:string,f:Function)=>{assert.equal(id,"myagenda-v2-panel");factory=f;},
 addRibbonIcon:noop,addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop,
 recordMonthActivity:noop,syncNow:()=>{syncs++;}});
await p.onload();
const key="2027-01-", title="Piano Lesson", renamed="Violin Lesson", nonrepeat="Book return";
const core={id:"lesson",title,startsAt:key+"04T14:00:00",endsAt:key+"04T15:00:00",isAllDay:false,
 place:"North Studio",notes:"Parent notes",category:"Music",repeats:{rule:"FREQ=DAILY;COUNT=5"},skippedDates:[key+"07"]};
const ex=(origin:string,actual:string,name:string,more:any={})=>({
 id:core.id,recurrenceId:origin+"T14:00:00",title:name,startsAt:actual+"T16:00:00",endsAt:actual+"T17:00:00",isAllDay:false,...more});
const items=[{...core,recurrenceOverrides:[
 ex(key+"05",key+"06",renamed,{notes:"Special rosin",place:"South Hall",category:"Ensemble"}),
 ex(key+"08","2027-05-05","Outdoor concert",{place:"Park"})]},
 {id:"ordinary",title:nonrepeat,startsAt:key+"05T09:00:00",endsAt:key+"05T10:00:00",isAllDay:false,category:"Personal"}];
await p.notes.saveChanges(items,await p.notes.loadAll());
const saved=[...files], wrote=writes,settings=JSON.stringify(p.settings);
let settingWrites=0;p.saveData=async()=>{settingWrites++;};
const v=factory!({});v.anchor=new Date(2027,0,4,12);v.ctx.today=()=>new Date(2027,0,6,15,30);
doc.body.append(v.contentEl);
const all=(s:string)=>[...v.contentEl.querySelectorAll(s)],one=(s:string)=>v.contentEl.querySelector(s);
const tick=()=>new Promise<void>(r=>setImmediate(r));
let count=0,loads=0;const load=v.ctx.loadEvents;v.ctx.loadEvents=()=>{loads++;return load();};
const eq=(desc:string,got:unknown,expected:unknown)=>{assert.deepEqual(got,expected,desc);count++;};
const titles=()=>all(".ag2-event-title").map(n=>n.textContent);
const counts=()=>all(".ag2-daycount").map(n=>n.textContent);
const dots=()=>all(".ag2-strip-dot").map(n=>n.parentElement.querySelector(".ag2-strip-num").textContent);
const mini=()=>all(".ag2-minical-dot").map(n=>n.parentElement.querySelector(".ag2-minical-num").textContent);
const block=()=>all(".ag2-block-title").map(n=>n.textContent);
const pills=()=>all(".ag2-monthpill").map(n=>[n.closest(".ag2-monthcell").querySelector(".ag2-monthday").textContent,n.title]);
const press=async(n:any)=>{assert.ok(n);n.click();await tick();};
const nav=async(i:number)=>press(all(".ag2-navitem")[i]);
const chip=async(s:string)=>press(all(".ag2-chip").find(n=>n.textContent===s));
const date=async(s:string)=>press(all(".ag2-stripcell").find(n=>n.querySelector(".ag2-strip-num").textContent===s));
async function search(s:string){const prev=loads,el=one(".ag2-searchinput");el.value=s;el.dispatchEvent(new w.Event("input"));
 await new Promise<void>(r=>setTimeout(r,225));await tick();eq("one data snapshot per search: "+s,loads-prev,1);}
const plain=[title,nonrepeat,title,renamed];
try{
 await v.onOpen();await tick();const firstRead=reads;
 eq("fixture renders moved override once, ordinary + unchanged masters; EXDATE excluded",titles(),plain);
 eq("no duplicate or vacated date",counts(),["1","1","2"]);
 eq("unfiltered strip dates",dots(),["4","5","6"]);
 await search("  vIoLiN ");eq("only effective override title",titles(),[renamed]);eq("effective day, not original slot",dots(),["6"]);
 eq("effective title highlighted",one(".ag2-event-title .ag2-mark").textContent,"Violin");
 for(const query of ["south hall","rosin","ensemble"]){await search(query);eq(query+" lookup",titles(),[renamed]);eq(query+" only moved date",dots(),["6"]);}
 eq("configured fallback chips stay master-derived",all(".ag2-chip").map(n=>n.textContent),["All","Music","Personal"]);
 await chip("Music");eq("manual family hidden",titles(),[]);eq("strip ignores manual hide",dots(),["6"]);
 eq("hidden choice remains",one(".ag2-chip.off").textContent,"Music");await chip("Music");
 for(const query of ["piano","north studio","parent notes","music"]){await search(query);
 eq(query+" master only (no resurrection)",titles(),[title,title]);eq(query+" day counts",counts(),["1","1"]);eq(query+" strip",dots(),["4","6"]);}
 await search("lesson");eq("common phrase includes all and only matching members",titles(),[title,title,renamed]);eq("two simultaneous-day records",counts(),["1","2"]);
 await search("outdoor concert");eq("moved well beyond existing 60-day agenda horizon not pulled in",titles(),[]);eq("distant exception not pulled into strip",dots(),[]);
 await search("not found");eq("ordinary empty placeholder",!!one(".ag2-empty"),true);
 await search(" ");eq("whitespace unfiltered",titles(),plain);
 await search("violin");await nav(2);eq("week block with effective title",block(),[renamed]);eq("week block has moved time",one(".ag2-grid-block").title,renamed+" · 16:00–17:00");
 await search("piano");eq("week omits replaced and EXDATE",block(),[title,title]);
 await nav(3);eq("month pills show only actual master days",pills(),[["4",title],["6",title]]);
 await search("south hall");eq("month includes only moved exception",pills(),[["6",renamed]]);
 await search("outdoor concert");eq("month does not expand past its grid",pills(),[]);
 await nav(4);eq("stats outside bound",one(".ag2-hero-num").textContent,"0");
 await search("lesson");eq("stats UID count, not occurrence count",one(".ag2-hero-num").textContent,"1");
 await search("violin");eq("stats includes matching exception, preserving UID dedup",one(".ag2-hero-num").textContent,"1");
 eq("busiest day contains one effective day",all(".ag2-stat-card").at(-1).querySelectorAll(".ag2-bar").length,1);
 await nav(0);await date("6");await nav(1);eq("day shows only violin",block(),[renamed]);eq("day mini calendar by matching effective date",mini(),["6"]);
 eq("today progress is from all events, not the query",one(".ag2-todayprogress-label").textContent,"1/2");
 await chip("Music");eq("day manual hides body",block(),[]);eq("day manual hides mini dots",mini(),[]);
 eq("strip ignores manual category",dots(),["6"]);eq("hidden does not change today's progress",one(".ag2-todayprogress-label").textContent,"1/2");
 await chip("Music");await search("north studio");eq("day retains only matching original",block(),[title]);eq("mini has both master days",mini(),["4","6"]);
 await date("5");eq("original override date is vacated",block(),[]);
 await search("book");eq("plain one-off lookup",block(),[nonrepeat]);eq("plain one-off dots",dots(),["5"]);
 await search("violin");await date("7");eq("no day match outside moved date",block(),[]);
 await search("piano");eq("EXDATE never restored by master search",block(),[]);
 await nav(3);await search("outdoor concert");for(let i=0;i<4;i++)await press(all(".ag2-tb-arrow")[1]);
 eq("moved beyond series END appears in own month only",pills(),[["5","Outdoor concert"]]);
 await search("piano");eq("no reappearance of former May slot or master",pills(),[]);
 eq("test never mutated fixture Markdown",[...files],saved);eq("no writes on search",writes,wrote);
 eq("no redundant note reads after first view",reads,firstRead);eq("no settings changes",JSON.stringify(p.settings),settings);
 eq("no settings persistence",settingWrites,0);eq("no sync calls",syncs,0);eq("no notices",notices,[]);
 console.log(count+" registered effective-occurrence search checks passed");
}finally{await v.onClose();dom.window.close();}
