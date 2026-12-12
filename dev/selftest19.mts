// Registered panel -> day/week grid -> pointer selection -> editor -> actual in-memory monthly note.
// DOM geometry is synthetic; this is not a native-device or desktop UI test.
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const {JSDOM} = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {pretendToBeVisual:true});
const w=dom.window, doc=w.document;
Object.assign(globalThis, {window:w, document:doc});
function element(tag:string, opts:any={}) {
  const n=doc.createElement(tag); n.className=opts.cls??""; n.textContent=opts.text??"";
  for(const k of ["type","value","placeholder"]) if(k in opts)n[k]=opts[k];
  return n;
}
const hp=w.HTMLElement.prototype;
hp.createEl=function(tag:string,opts:any){const n=element(tag,opts);this.append(n);return n;};
hp.createDiv=function(o:any){return this.createEl("div",o);};hp.createSpan=function(o:any){return this.createEl("span",o);};
hp.addClass=function(...x:string[]){this.classList.add(...x);};hp.toggleClass=function(x:string,t:boolean){this.classList.toggle(x,t);};
hp.setAttr=function(k:string,v:string){this.setAttribute(k,v);}; hp.setText=function(s:string){this.textContent=s;};
hp.empty=function(){this.replaceChildren();};
Object.assign(globalThis,{createDiv:(o:any)=>element("div",o),createSpan:(o:any)=>element("span",o)});
let modal:any, factory:Function;
class Modal {
  modalEl=element("div");contentEl=this.modalEl.createDiv();setTitle(_s:string){}
  open(){doc.body.append(this.modalEl);modal=this;}close(){this.modalEl.remove();}
}
const noop=()=>{}, stub={...require("./obsidian-cjs-stub.cjs"), Modal, ItemView:class{contentEl=element("div");}};
const bundle=await esbuild.build({stdin:{contents:'export {default as Plugin} from "./src/main";export {MonthlyNoteStore} from "./src/data/note-store";', resolveDir:path.resolve(import.meta.dirname,"..")},
  bundle:true,platform:"node",format:"cjs",external:["obsidian"],write:false,logLevel:"silent"});
const module:any={exports:{}};new Function("require","module","exports",bundle.outputFiles[0].text)((id:string)=>id==="obsidian"?stub:require(id),module,module.exports);
const {Plugin,MonthlyNoteStore}=module.exports, p=new Plugin();
Object.assign(p,{app:{vault:{on:noop},workspace:{onLayoutReady:noop}},loadData:async()=>({lang:"en"}),
  loadJournal:noop,addSettingTab:noop,registerInjectionControls:noop,registerView:(_id:string,f:Function)=>{factory=f;},addRibbonIcon:noop,
  addCommand:noop,registerEvent:noop,register:noop,restartAutoSync:noop});
await p.onload();
const files=new Map<string,string>(), store=new MonthlyNoteStore({listFiles:async()=>[...files.keys()],
  readText:async(k:string)=>files.get(k)??null,ensureDir:noop,writeText:async(k:string,v:string)=>{files.set(k,v);}},"Fixture");
Object.assign(p,{notes:store,loadEvents:async()=>[],pendingLocalCount:()=>0,invalidate:noop,refreshPanels:noop,refreshTodayInjection:noop,syncNow:noop});
let checks=0, idx=0; const eq=(name:string,a:unknown,b:unknown)=>{assert.deepEqual(a,b,name);checks++;};
async function select(tab:"day"|"week", anchor:string, idx:number, from:number, to?:number){
  const panel:any=factory({});panel.tab=tab;panel.anchor=new Date(anchor+"T12:00:00");const root=panel.contentEl;
  doc.body.append(root);await panel.buildResults(root.createDiv({cls:"ag2-results"}));
  const cols=root.querySelectorAll(".ag2-grid-col");assert.equal(cols.length,tab==="week"?7:1,root.textContent);
  const col=cols[idx];col.getBoundingClientRect=()=>({top:0,height:1440});
  function fire(kind:string,y:number) {
    const e=new w.MouseEvent(kind,{clientY:y,bubbles:true,button:0});
    Object.defineProperties(e,{pointerId:{value:1},isPrimary:{value:true}});col.dispatchEvent(e);
  }
  modal=undefined;
  if(to===undefined){fire("click",from);}else{
    fire("pointerdown",from);fire("pointermove",to);fire("pointerup",to);
    fire("click",to); // the browser's post-drag click must not open another dialog
  }
  assert.ok(modal,"registered editor opened");root.remove();return modal;
}
async function verify(tab:"day"|"week",date:string,col:number,from:number,to:number|undefined,start:string,end:string,amend?:string) {
  const m=await select(tab,date,col,from,to), inputs=m.contentEl.querySelectorAll('input[type="datetime-local"]');
  const label=tab+" "+date+" "+from+"→"+to, title="fixture "+(++idx);
  eq(label+" editor",[inputs[0].value,inputs[1].value],[start,end]);
  m.contentEl.querySelector(".ag2-f-title").value=title;if(amend)inputs[1].value=amend;
  m.contentEl.querySelector(".ag2-btn-primary").click();await new Promise(r=>setImmediate(r));
  const written=(await store.loadAll()).events.filter((ev:any)=>ev.title===title);
  eq(label+" one RAM entry",written.length,1);eq(label+" note",[written[0].startsAt,written[0].endsAt],[start+":00",(amend??end)+":00"]);
}
try {
  await verify("day","2026-12-10",0,540,690,"2026-12-10T09:00","2026-12-10T11:30");
  await verify("week","2026-12-10",3,870,855,"2026-12-10T14:15","2026-12-10T14:30");
  await verify("day","2026-12-31",0,1410,1440,"2026-12-31T23:30","2027-01-01T00:00");
  await verify("week","2028-02-29",1,1440,1365,"2028-02-29T22:45","2028-03-01T00:00");
  await verify("day","2026-11-01",0,0,1440,"2026-11-01T00:00","2026-11-02T00:00");
  await verify("day","2026-12-31",0,1420,undefined,"2026-12-31T23:30","2027-01-01T00:30");
  await verify("day","2026-12-10",0,587,undefined,"2026-12-10T09:30","2026-12-10T10:30");
  await verify("week","2026-12-10",6,600,630,"2026-12-13T10:00","2026-12-13T10:30","2026-12-13T10:45");
  const originalZone = process.env.TZ;
  try {
    process.env.TZ="America/New_York";
    for(const [from,to,bad,fixed] of [[150,195,0,"2028-03-12T03:05"], [90,135,1,"2028-03-12T03:15"]] as const) {
      const m=await select("day","2028-03-12",0,from,to), inputs=m.contentEl.querySelectorAll('input[type="datetime-local"]');
      const save=m.contentEl.querySelector(".ag2-btn-primary"), title=m.contentEl.querySelector(".ag2-f-title");
      title.value="DST "+bad;
      const snapshot=[inputs[0].value,inputs[1].value,title.value], before=[...files];
      save.click();await new Promise(r=>setImmediate(r));
      eq("missing local clock: no physical change",[...files],before);
      eq("missing local clock: dialog and draft intact",[m.modalEl.isConnected,inputs[0].value,inputs[1].value,title.value],[true,...snapshot]);
      const err=m.contentEl.querySelector('[role="alert"]');
      eq("missing local clock: action feedback",!err.hidden&&err.textContent.includes("local time zone"),true);
      eq("missing local clock: indicated field and focus",[inputs[bad].getAttribute("aria-invalid"),inputs[bad].getAttribute("aria-describedby"),doc.activeElement===inputs[bad]],["true",err.id,true]);
      inputs[bad].value=fixed;inputs[bad].dispatchEvent(new w.Event("input"));
      eq("correcting: obsolete alert cleared",[err.hidden,inputs[bad].hasAttribute("aria-invalid")],[true,false]);
      const corrected=[inputs[0].value+":00",inputs[1].value+":00"];
      save.click();await new Promise(r=>setImmediate(r));
      eq("corrected: exact persisted clocks and dialog closed",[(await store.loadAll()).events.filter((e:any)=>e.title===title.value).map((e:any)=>[e.startsAt,e.endsAt]),m.modalEl.isConnected],[[corrected],false]);
    }
    await verify("day","2028-03-12",0,90,195,"2028-03-12T01:30","2028-03-12T03:15");
    await verify("day","2028-11-05",0,90,135,"2028-11-05T01:30","2028-11-05T02:15"); // ambiguous hour may be entered; offsets unspecified.
    for (const zone of ["UTC", "Asia/Shanghai"]) {
      process.env.TZ=zone;
      await verify("day","2028-03-12",0,150,195,"2028-03-12T02:30","2028-03-12T03:15");
    }
  } finally {
    if(originalZone===undefined)delete process.env.TZ; else process.env.TZ=originalZone;
  }
  console.log("Grid-selected intervals: "+checks+" checks passed (registered view, pointer DOM, RAM note)");
} finally {dom.window.close();}
