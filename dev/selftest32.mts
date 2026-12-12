// Registered panel + synthetic monthly Markdown. No real vault, sync or network.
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
const seed=[
 ev("2026-12-30","Yesterday"),ev("2026-12-31","Meeting now","Home"),ev("2027-01-01","Meeting next"),
 ev("2027-02-27","End A"),ev("2027-02-28","End B","Home","23:58:00","23:59:59"),
 ev("2027-03-01","End C","Work","00:00:00","00:01:00"),ev("2027-03-02","Beyond","Home","00:00:00","00:01:00"),
 ev("2027-01-07","Late"),ev("2027-01-07","Early","Home","07:00:00","07:30:00"),
 ev("2026-03-07","Spring start"),ev("2026-05-05","Spring +59","Work","23:58:00","23:59:59"),ev("2026-05-06","Spring +60","Work","00:00:00","00:01:00"),
 ev("2026-10-31","Fall start"),ev("2026-12-29","Fall +59","Work","23:58:00","23:59:59"),
 ev("2028-02-29","Leap"),{id:"overnight",title:"Overnight",startsAt:"2028-02-28T23:00:00",endsAt:"2028-02-29T01:00:00",isAllDay:false},
 {id:"all",title:"All day",startsAt:"2028-02-29",endsAt:"2028-03-01",isAllDay:true},
 {id:"r",title:"Daily",startsAt:"2028-02-28T14:00:00",endsAt:"2028-02-28T15:00:00",isAllDay:false,repeats:{rule:"FREQ=DAILY;COUNT=3"}}];
await p.notes.saveChanges(seed,await p.notes.loadAll());const original=[...files],saved=writes;
const v=factory!({});doc.body.append(v.contentEl);let now=new Date(2026,11,31,23,59);v.ctx.today=()=>new Date(now);
const tick=()=>new Promise<void>(r=>setImmediate(r)),q=(s:string)=>v.contentEl.querySelector(s),els=(s:string)=>[...v.contentEl.querySelectorAll(s)];
const click=async(n:any)=>{assert.ok(n);n.click();await tick();},jump=()=>click(q(".ag2-navtoday-btn")),arrow=(i:number)=>click(els(".ag2-tb-arrow")[i]);
const select=(d:number)=>click(els(".ag2-stripcell").find(n=>n.querySelector(".ag2-strip-num").textContent===String(d)));
const actual=()=>els(".ag2-event-title").map(n=>n.textContent),label=(name:string)=>els(".ag2-daygroup").find(g=>[...g.querySelectorAll(".ag2-event-title")].some((n:any)=>n.textContent===name))?.querySelector(".ag2-daylabel").textContent;
const search=async(s:string)=>{const box=q(".ag2-searchinput");box.value=s;box.dispatchEvent(new w.Event("input"));await new Promise<void>(r=>setTimeout(r,240));await tick();};
let checks=0;const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
const check=(name:string,day:number,rows:string[])=>{eq(name+" selected",q(".ag2-strip-num.is-selected").textContent,String(day));eq(name+" exact rows",actual(),rows);};
try {
 await v.onOpen();await tick();await jump();
 const jan=["Early","Late"],today=["Meeting now","Meeting next",...jan,"End A","End B"];
 check("Today anchor",31,today);eq("Today header",q(".ag2-largetitle").textContent,"Today");eq("Today group",label("Meeting now"),"Today");eq("Tomorrow group",label("Meeting next"),"Tomorrow");
 await arrow(0);check("browse yesterday",30,["Yesterday","Meeting now","Meeting next",...jan,"End A"]);eq("past group not Today",label("Yesterday"),"Wed, Dec 30");eq("true today",label("Meeting now"),"Today");eq("true tomorrow",label("Meeting next"),"Tomorrow");
 await select(1);check("date strip across year",1,["Meeting next",...jan,"End A","End B","End C"]);eq("actual Jan 1 is tomorrow",label("Meeting next"),"Tomorrow");eq("browsing boundary includes midnight exactly on day 59",label("End C"),"Mon, Mar 1");
 await arrow(1);check("next arrow",2,[...jan,"End A","End B","End C","Beyond"]);eq("unrelated day not labelled Tomorrow",label("Beyond"),"Tue, Mar 2");
 await arrow(0);await search("meeting");check("search only selected window",1,["Meeting next"]);eq("search Highlight survives",q(".ag2-mark").textContent,"Meeting");
 await click(els(".ag2-chip").find(n=>n.textContent==="Work"));check("hide category while search active",1,[]);eq("empty hint",!!q(".ag2-empty"),true);
 await click(els(".ag2-chip")[0]);check("clear hidden categories",1,["Meeting next"]);await jump();check("Today with query",31,["Meeting now","Meeting next"]);await search("");check("cleared query",31,today);
 now=new Date(2026,2,8,12);await jump();await arrow(0);check("60 civil dates across spring transition",7,["Spring start","Spring +59"]);eq("spring selected not today",label("Spring start"),"Sat, Mar 7");
 await arrow(1);check("spring boundary slides",8,["Spring +59","Spring +60"]);
 now=new Date(2026,10,1,12);await jump();await arrow(0);check("60 civil dates across autumn transition",31,["Fall start","Fall +59"]);await arrow(1);check("fall boundary slides",1,["Fall +59","Yesterday"]);
 now=new Date(2028,1,28,12);await jump();await arrow(1);
 const leap=actual();eq("selected leap day",q(".ag2-strip-num.is-selected").textContent,"29");eq("no previous day occurrence",leap.filter(n=>n==="Daily").length,2);
 for(const n of ["Overnight","All day","Leap"])eq(n+" present on leap day",leap.includes(n),true);
 eq("leap day still Tomorrow",label("Leap"),"Tomorrow");
 const grouped=els(".ag2-daygroup");eq("group count per group",grouped.map(g=>g.querySelector(".ag2-daycount").textContent),grouped.map(g=>String(g.querySelectorAll(".ag2-event-row").length)));
 await arrow(1);check("March 1 recurring only",1,["Daily"]);await arrow(1);check("truly empty result",2,[]);eq("empty stays in Agenda",q(".ag2-empty")!==null,true);
 eq("exact RAM monthly notes unchanged",[...files],original);eq("no vault writes",writes,saved);eq("no sync",syncs,0);eq("no error notices",notices,[]);
 console.log(checks+" registered Agenda window checks passed");
}finally{await v.onClose();dom.window.close();}
