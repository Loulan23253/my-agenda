// Standalone timing of the production Month view. In-memory events, no disk or server access.
import fs from "node:fs";
import assert from "node:assert/strict";
import { panel, window } from "./panel-fixture.mjs";
const events = process.argv.includes("--timing-stdin") ? JSON.parse(fs.readFileSync(0, "utf8")) :
  Array.from({ length: 100 }, (_, i) => ({
    id: String(i), title: "Fixture", startsAt: "2024-12-02T10:30:00",
    endsAt: "2024-12-02T12:00:00", isAllDay: false, repeats: i < 10 ? { rule: "FREQ=WEEKLY" } : undefined
  }));
const classes = el => [...el.classList].sort();
const snapshot = view => Array.from(view.contentEl.querySelectorAll("[data-ag2-month-date]"), day => [
  day.dataset.ag2MonthDate, day.textContent,
  Array.from(day.querySelectorAll(".ag2-monthpill"), pill => [pill.title, classes(pill), pill.style.cssText]),
  classes(day), classes(day.querySelector(".ag2-monthday")),
]);
const views = await Promise.all([panel(process.argv[2], events), panel("main.js", events)]);
const base = new Date(2026, 11, 7, 12);
const extra = { id: "changed", title: "A", startsAt: "2026-12-07T10:00:00", endsAt: "2026-12-07T11:00:00", isAllDay: false };
try {
  const ref = snapshot(views[0]);
  assert.equal(ref.length, 42);
  const pills = ref.flatMap(row => row[2]).length;
  assert.ok(pills > 0);
  for (const mode of ["reload", "unchanged", "cached", "flip", "edit", "open"]) {
    const raw = [[], []];
    const next = async (v, i) => {
      v.anchor = mode === "flip" && i % 2 ? new Date(2027, 0, 7, 12) : base;
      if (mode === "open") {
        // Clear the old panel, as when leaving the view. Do not time another tab.
        await v.onClose();
        v.contentEl.empty();
        const start = performance.now();
        await v.onOpen();
        return performance.now() - start;
      }
      v.ctx.loadEvents = mode === "edit" ? async () => [...events, { ...extra, title: i % 2 ? "A" : "B" }] :
        mode === "cached" || mode === "flip" ? () => events :
          mode === "reload" ? async () => events.slice() : async () => events;
      const start = performance.now();
      await v.render();
      return performance.now() - start;
    };
    for (const v of views) v.ctx.loadEvents = async () => events.slice();
    for (let i = 0; i < 3; i++) {
      for (const v of views) await next(v, i);
      assert.deepStrictEqual(snapshot(views[1]), snapshot(views[0]), mode);
    }
    for (let round = 0; round < 9; round++) {
      for (const index of [round % 2, 1 - round % 2]) {
        let elapsed = 0;
        for (let i = 0; i < 6; i++) elapsed += await next(views[index], i);
        raw[index].push(elapsed / 6);
      }
      assert.deepStrictEqual(snapshot(views[1]), snapshot(views[0]), mode);
      assert.equal(snapshot(views[1]).length, 42);
    }
    const [baseMs, newMs] = raw.map(r => [...r].sort((a, b) => a - b)[4]);
    console.log(JSON.stringify({ mode, count: events.length, pills, baseMs, newMs, speedup: baseMs / newMs, raw }));
  }
} finally {
  for (const v of views) await v.onClose();
  window.close();
}
