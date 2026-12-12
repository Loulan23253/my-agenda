// Incremental updates, navigation and lifecycle on the registered panel.
import assert from "node:assert/strict";
import { panel, window } from "./panel-fixture.mjs";
let n = 0;
const eq = (name: string, a: unknown, b: unknown) => { assert.deepStrictEqual(a, b, name); n++; };
const tick = () => new Promise(r => setImmediate(r));
const item = (id: string, category = "A") => ({
  id, title: id, startsAt: "2026-12-07T09:00:00", endsAt: "2026-12-07T10:00:00", category, isAllDay: false,
});
let events = [item("one"), item("two", "B"), item("three"), item("four"), item("five")];
const view = await panel(process.env.MYAGENDA_TEST_RUNTIME, events);
const root = view.contentEl;
const q = (selector: string) => root.querySelector(selector);
const all = (selector: string) => Array.from(root.querySelectorAll(selector)) as HTMLElement[];
const day = (s: string) => q('[data-ag2-month-date="' + s + '"]');
const payload = new Map<string, string>();
const drag = (node: HTMLElement, type: string) => {
  const e = new window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", {
    value: {
      get types() { return [...payload.keys()]; },
      setData: (k: string, v: string) => payload.set(k, v), getData: (k: string) => payload.get(k) ?? ""
    }
  });
  node.dispatchEvent(e);
};
const update = async () => { await view.render(); await tick(); };
try {
  const editor: any[] = [], moves: any[] = [];
  view.ctx.loadEvents = () => events;
  view.ctx.openEditor = (...args: any[]) => editor.push(args);
  view.ctx.onMoveToDay = (...args: any[]) => moves.push(args);
  const head = q(".ag2-head"), grid = q(".ag2-monthgrid"), cell = day("2026-12-07");
  const pill = q(".ag2-monthpill"), more = q(".ag2-monthmore"), input = q(".ag2-searchinput"), chips = q(".ag2-filter");
  eq("overflow count", more.textContent, "+2");
  more.click();
  input.focus();
  for (let i = 0; i < 10; i++) await update();
  for (const [selector, old] of [[".ag2-monthgrid", grid], [".ag2-head", head], [".ag2-searchinput", input],
  [".ag2-monthpill", pill], [".ag2-monthmore", more], [".ag2-filter", chips]]) {
    eq("retained " + selector, q(selector) === old, true);
  }
  eq("focus retained", window.document.activeElement === input, true);
  eq("open day retained", cell.classList.contains("ag2-month-open"), true);
  events[0] = { ...item("other"), title: "one", notes: "latest" };
  await update();
  pill.click();
  eq("exactly one current click listener", editor.length, 1);
  eq("metadata-only edits retarget old pill", [editor[0][0].id, editor[0][0].notes], ["other", "latest"]);
  events[0].title = "updated";
  events[0].category = "B";
  await update();
  eq("in-place title", [pill.title, pill.textContent], ["updated", "updated"]);
  eq("in-place category", pill.style.getPropertyValue("--pill-c"), all(".ag2-monthpill")[1].style.getPropertyValue("--pill-c"));
  drag(pill, "dragstart");
  drag(day("2026-12-08"), "dragover"); drag(day("2026-12-08"), "drop"); drag(pill, "dragend");
  eq("one drag targets latest record", moves.map(m => [m[0].event.id, m[1].getDate()]), [["other", 8]]);
  const inner = pill.createSpan({ text: "fixture" });
  inner.click();
  eq("nested pill opens latest event once", editor.length, 2);
  eq("nested click resolves current identity", editor.at(-1)[0].id, "other");
  drag(pill, "dragstart");
  const target = day("2026-12-09").querySelector(".ag2-monthday");
  drag(target, "dragover");
  eq("drop marker on actual owning day", day("2026-12-09").classList.contains("ag2-month-drop"), true);
  drag(target, "drop"); drag(pill, "dragend");
  eq("drop on date label", moves.at(-1)[1].getDate(), 9);
  target.click();
  eq("date label creates safely", editor.at(-1).slice(0,2), [null, "2026-12-09"]);
  inner.remove();
  events = events.slice(0, 2); await update();
  eq("collapse after deletions", [!!q(".ag2-monthmore"), !!q(".ag2-month-open"), !!q(".ag2-month-overflow")], [false, false, false]);
  events.push(item("6"), item("7")); await update();
  eq("more returns", q(".ag2-monthmore").textContent, "+1");
  events.push(item("8")); await update();
  eq("more follows new pills", cell.lastElementChild.classList.contains("ag2-monthmore"), true);
  eq("updated count", cell.lastElementChild.textContent, "+2");
  q(".ag2-monthmore").click();
  const clickChip = (label: string) => all(".ag2-chip").find(n => n.textContent === label)!.click();
  clickChip("B"); await tick();
  eq("hidden category filters", all(".ag2-monthpill").map(n => n.title), ["6", "7", "8"]);
  clickChip("B"); await tick();
  eq("restored category", all(".ag2-monthpill").length, 5);
  view.ctx.syncStatus = () => "busy"; await update();
  eq("sync progress updates without rebuilding header", !!q(".ag2-syncbtn.is-busy"), true);
  view.ctx.syncStatus = () => "ok"; await update();
  eq("sync completion updates", !!q(".ag2-syncbtn.is-busy"), false);
  view.ctx.settings().weekStart = 0;
  await update();
  eq("Sunday start", all(".ag2-monthcell")[0].dataset.ag2MonthDate, "2026-11-29");
  view.ctx.settings().weekStart = 1;
  await update();
  eq("Monday start", all(".ag2-monthcell")[0].dataset.ag2MonthDate, "2026-11-30");
  all(".ag2-tb-arrow")[1].click(); await tick();
  eq("navigate into next year", q(".ag2-month-year").textContent, "2027");
  eq("no stale event or open class", [!!q(".ag2-monthpill"), !!q(".ag2-month-open")], [false, false]);
  day("2027-01-15").click();
  eq("recycled cell creates on displayed date", editor.at(-1).slice(0, 2), [null, "2027-01-15"]);
  all(".ag2-tb-arrow")[0].click(); await tick();
  eq("event returns", q(".ag2-monthpill").title, "updated");
  eq("no duplicate cells after navigation", all(".ag2-monthcell").length, 42);
  let resolve: any;
  view.ctx.loadEvents = () => new Promise(done => { resolve = done; });
  view.rerender();
  eq("pending disk read hides stale cells", q(".ag2-monthcell"), null);
  view.ctx.loadEvents = () => events; await update();
  resolve([]); await tick();
  eq("obsolete load ignored", q(".ag2-monthpill").title, "updated");
  view.ctx.loadEvents = async () => { throw Error("storage unavailable") };
  await update();
  eq("read error shown once", all(".ag2-empty").map(x => x.textContent), ["Error: storage unavailable"]);
  view.ctx.loadEvents = async () => events; await update();
  eq("retry restores live results", [!!q(".ag2-empty"), all(".ag2-monthpill").length], [false, 5]);
  view.rerender(); await view.onClose(); await tick();
  eq("closed view releases month state", view.month, undefined);
  await view.onOpen(); await tick();
  eq("reopen does not duplicate results", all(".ag2-monthgrid").length, 1);
  console.log(n + " checks passed for incremental month rendering and view lifecycle");
} finally { await view.onClose(); window.close(); }
