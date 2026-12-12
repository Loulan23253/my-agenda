// Registered panel navigation + live search / category changes. All fixture data is in memory.
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url), { JSDOM } = req("jsdom");
const dom = new JSDOM("<html><body></body></html>", { pretendToBeVisual: true });
const w = dom.window, d = w.document, noop = () => {};
Object.assign(globalThis, { window: w, document: d });
function element(tag: string, o: any = {}) {
  const el = d.createElement(tag); el.className = o.cls ?? ""; el.textContent = o.text ?? "";
  for (const k of ["type", "value", "placeholder"]) if (k in o) el[k] = o[k];
  return el;
}
const hp = w.HTMLElement.prototype;
hp.createEl = function(tag: string, o: any) { const n = element(tag, o); this.append(n); return n; };
hp.createDiv = function(o: any) { return this.createEl("div", o); };
hp.createSpan = function(o: any) { return this.createEl("span", o); };
hp.addClass = function(...s: string[]) { this.classList.add(...s); };
hp.toggleClass = function(s: string, b: boolean) { this.classList.toggle(s, b); };
hp.setText = function(s: string) { this.textContent = s; };
hp.setAttr = function(k: string, v: string) { this.setAttribute(k, v); };
hp.empty = function() { this.replaceChildren(); };
Object.assign(globalThis, { createDiv: (o: any) => element("div", o), createSpan: (o: any) => element("span", o) });
const notices: string[] = [];
const obs = { ...req("./obsidian-cjs-stub.cjs"), Notice: class { constructor(s: string) { notices.push(s); } },
  ItemView: class { contentEl = element("div"); async onClose() {} } };
const runtime = process.env.MYAGENDA_TEST_RUNTIME ? req("node:fs").readFileSync(process.env.MYAGENDA_TEST_RUNTIME, "utf8")
  : (await esbuild.build({stdin: {contents: 'export {default} from "./src/main";', resolveDir: path.resolve(import.meta.dirname, "..")},
      bundle: true, platform: "node", format: "cjs", external: ["obsidian"], write: false, logLevel: "silent"})).outputFiles[0].text;
const m = {exports: {} as any};
new Function("module","exports","require",runtime)(m,m.exports,(id: string) => id === "obsidian" ? obs : req(id));
const zh = process.env.MYAGENDA_TEST_LANG === "zh", setting = {lang: zh ? "zh" : "en", folder: "Fixture"};
let factory: Function, writes = 0, syncs = 0;
const p = new m.exports.default();
Object.assign(p, {app: {vault: {on: noop, adapter: {}}, workspace: {onLayoutReady: noop}},
  loadData: async () => ({...setting}), saveData: async () => { writes++; }, saveEventsList: async () => { writes++; },
  loadJournal: noop, addSettingTab: noop, registerInjectionControls: noop, addRibbonIcon: noop, addCommand: noop,
  registerEvent: noop, register: noop, restartAutoSync: noop, recordMonthActivity: noop, syncNow: () => { syncs++; },
  registerView: (id: string, f: Function) => { assert.equal(id,"myagenda-v2-panel"); factory = f; }});
await p.onload();
const day = "2026-12-07";
function event(i: number, allDay: boolean, recurring: boolean) {
  return {id: "id"+i, title: i === 0 ? "Workshop" : "Office", category: i === 0 ? "Special" : "Regular", isAllDay: allDay,
    startsAt: day+(allDay ? "" : "T13:00:00"), endsAt: allDay ? "2026-12-08" : day+"T14:00:00",
    ...(recurring ? { repeats: {rule: "FREQ=DAILY;COUNT=1"} } : {})};
}
const fixtures = Array.from({length:40}, (_,i) => event(i,i === 0,i === 0));
let records = fixtures;
p.loadEvents = async () => records; p.pendingLocalCount = () => 0;
const original = JSON.stringify([fixtures,p.settings]);
const tick = () => new Promise<void>(r => setImmediate(r));
let serial = 0; const timers = new Map<number,Function>();
w.setTimeout = (f: Function) => { timers.set(++serial,f); return serial; };
w.clearTimeout = (id: number) => timers.delete(id);
w.requestAnimationFrame = () => 1;
const labels = zh ? ["全天","定时","重复","单次"] : ["All-day","Timed","Recurring","One-time"];
const titles = zh ? ["本月总览","分类分布","时间形态","最忙的日子"] : ["Month overview","Categories","Time shape","Busiest days"];
let checks = 0;
const eq = (name: string, actual: unknown, expected: unknown) => { assert.deepEqual(actual, expected, name); checks++; };
const v = factory!({}); v.anchor = new Date(day+"T12:00:00"); v.ctx.today = () => new Date(day+"T12:00:00"); d.body.append(v.contentEl);
const rows = (card: any) => [...card.querySelectorAll(".ag2-bar")];
const text = (n: any, sel: string) => n.querySelector(sel).textContent;
async function search(s: string) {
  const box = v.contentEl.querySelector(".ag2-searchinput"); box.value = s;
  box.dispatchEvent(new w.Event("input", {bubbles:true}));
  for (const [id, f] of timers) { timers.delete(id); f(); }
  await tick();
}
async function toggle(category: string) {
  const chip = [...v.contentEl.querySelectorAll(".ag2-chip")].find((n: any) => n.textContent === category);
  assert.ok(chip); chip.click(); await tick();
}
function chart(name: string, counts: number[], widths: string[]) {
  const cards = [...v.contentEl.querySelectorAll(".ag2-stat-card")], shape = rows(cards[2]);
  const total = counts[0]+counts[1];
  eq(name+" card order",cards.map(n => text(n,".ag2-stat-title")),titles.slice(0,total ? 4 : 3));
  eq(name+" total",text(cards[0],".ag2-hero-num"),String(total));
  eq(name+" row order and labels",shape.map(n => text(n,".ag2-bar-label")),labels);
  eq(name+" numeric counts",shape.map(n => text(n,".ag2-bar-num")),counts.map(String));
  eq(name+" widths",shape.map(n => n.querySelector(".ag2-bar-track > .ag2-bar-fill").style.width),widths);
}
try {
  await v.onOpen(); await tick(); v.contentEl.querySelectorAll(".ag2-navitem")[4].click(); await tick();
  chart("1 of 40 is positive below 3%", [1,39,1,39],["3%","97.5%","3%","97.5%"]);
  await search("office");
  chart("timed one-off only",[0,39,0,39],["0%","100%","0%","100%"]);
  await search("workshop");
  chart("all-day series only",[1,0,1,0],["100%","0%","100%","0%"]);
  await search("no such meeting");
  chart("nonempty source, no search results",[0,0,0,0],Array(4).fill("0%"));
  await search(""); await toggle("Regular"); await toggle("Special");
  chart("all categories hidden",[0,0,0,0],Array(4).fill("0%"));
  await toggle("Regular");
  chart("partially restored",[0,39,0,39],["0%","100%","0%","100%"]);
  await toggle("Special"); records = fixtures.slice(0,2); await search("");
  chart("ordinary positive ratios",[1,1,1,1],Array(4).fill("50%"));
  records = []; await search("");
  chart("empty month",[0,0,0,0],Array(4).fill("0%"));
  eq("read-only fixture and settings",JSON.stringify([fixtures,p.settings]),original);
  eq("no saves, sync or notices",[writes,syncs,notices],[0,0,[]]);
  console.log(checks+" registered Stats time-shape width checks passed");
} finally { await v.onClose(); dom.window.close(); }
