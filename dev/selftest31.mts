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
const ev=(id:string,title:string,day:string,start:string,end:string,category:string)=>({id,title,startsAt:day+"T"+start+":00",endsAt:day+"T"+end+":00",isAllDay:false,category});
const seed=[ev("a","Ended","2026-12-31","00:01","00:15","A"),ev("b","Later","2026-12-31","18:00","19:00","B"),
 ev("c","Yesterday","2026-12-30","09:00","11:00","A"),ev("d","Saturday","2027-01-02","13:00","14:00","B")];
await p.notes.saveChanges(seed,await p.notes.loadAll());
const original=[...files.entries()],saved=writes;
const v=factory!({});doc.body.append(v.contentEl);
let now=new Date(2026,11,31,0,15);v.ctx.today=()=>new Date(now);
const tick=()=>new Promise<void>(r=>setImmediate(r));
const q=(s:string)=>v.contentEl.querySelector(s), els=(s:string)=>[...v.contentEl.querySelectorAll(s)];
const click=async(n:any)=>{assert.ok(n);n.click();await tick();};
const nav=async(i:number)=>click(els(".ag2-navitem")[i]);
const jump=async()=>click(q(".ag2-navtoday-btn")),arrow=async(i:number)=>click(els(".ag2-tb-arrow")[i]);
const select=async(d:string)=>click(els(".ag2-stripcell").find(n=>n.querySelector(".ag2-strip-num").textContent===d));
const read=()=>({selected:q(".ag2-strip-num.is-selected")?.textContent,
  labels:els(".ag2-todayprogress-label").map(n=>n.textContent),widths:els(".ag2-todayprogress-fill").map(n=>n.style.width),
  blocks:els(".ag2-block-title").map(n=>n.textContent).sort()});
const characterize=process.env.MYAGENDA_CHARACTERIZE==="1";let checks=0;
function eq(s:string,a:any,b:any){assert.deepEqual(a,b,s);checks++;}
async function expectDay(s:string,day:string,events:string[],label?:string,width?:string){
 const r=read();if(characterize){console.log(s,JSON.stringify(r));return;}
 eq(s+" day",r.selected,day);eq(s+" timed items",r.blocks,events);
 eq(s+" progress label(s)",r.labels,label?[label]:[]);eq(s+" fill(s)",r.widths,width?[width]:[]);
}
try{
 await v.onOpen();await tick();await jump();await nav(1);
 await expectDay("today at exact event end","31",["Ended","Later"],"1/2","50%");
 await arrow(1);await expectDay("next arrow crosses year into empty January 1","1",[]);
 await arrow(1);await expectDay("next arrow shows January 2's own booking","2",["Saturday"]);
 await select("30");await expectDay("strip goes to earlier date","30",["Yesterday"]);
 await jump();await expectDay("Today restores strip","31",["Ended","Later"],"1/2","50%");
 await click(els(".ag2-chip").find(n=>n.textContent==="A"));
 await expectDay("hidden category affects grid, not all-day-total progress","31",["Later"],"1/2","50%");
 await arrow(0);await expectDay("past day while filter active","30",[]);
 await jump();await click(els(".ag2-chip")[0]);
 now=new Date(2026,11,31,23,50);await jump();
 await expectDay("same local day after last event","31",["Ended","Later"],"2/2","100%");
 now=new Date(2027,0,1,0,5);await jump();await expectDay("today with no events","1",[]);
 await arrow(0);await expectDay("yesterday while today empty","31",["Ended","Later"]);
 now=new Date(2026,11,31,0,14,59);await jump();
 await expectDay("one second before first end","31",["Ended","Later"],"0/2","0%");
 for(const i of [0,2,3,4]){await nav(i);if(!characterize)eq("no Today progress in other view "+i,els(".ag2-todayprogress").length,0);}
 if(!characterize){eq("synthetic monthly note paths",original.map(x=>x[0]).sort(),["Fixture/2026-12.md","Fixture/2027-01.md"]);
 eq("synthetic note bytes unchanged",[...files.entries()],original);eq("no writes during browsing",writes,saved);
 eq("no sync",syncs,0);eq("no notices",notices,[]);console.log(checks+" registered day progress checks passed");}
}finally{await v.onClose();dom.window.close();}
