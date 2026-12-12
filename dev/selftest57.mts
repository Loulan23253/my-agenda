// A result must remain a private snapshot even when its source text is memoized.
import assert from "node:assert/strict";
import { MonthlyNoteStore } from "../src/data/note-store";
import { expandOccurrences } from "../src/core/occurrences";
import { dueReminders } from "../src/kernel/reminders";
let count = 0;
function check(label: string, value: unknown, expected: unknown) {
  assert.deepStrictEqual(value, expected, label);
  count++;
}
const file = "Fixture/2026-03.md";
const exception = { title: "Override", startsAt: "2026-03-03", recurrenceId: "2026-03-02", reminderMinutes: [10], extra: { nested: ["ok"] } };
const text = [
  "## Alpha", "- uid:: old", "- start:: 2026-03-01", "- end:: 2026-03-02", "- location:: Here",
  "- reminder:: 1,2", "- reminders:: 7", "- attendees:: A,B", "- rrule:: FREQ=MONTHLY", "- exdates:: 2026-04-01",
  "- overrides:: " + JSON.stringify([exception]), "- href:: /relative", "- etag:: E1", "", "notes", "",
  "## Broken", "- id:: invalid", "", "## Take V2", "- id:: id2", "- uid:: id3", "- starts:: 2026-03-02",
  "- start:: 2026-01-01", "- remind:: ", "- reminders:: 38", "- place:: ", "- location:: ignore", "",
].join("\r\n");
const other = "Fixture/2026-04.md";
const files = new Map([[file, text], [other, "## Duplicate\n- id:: old\n- starts:: 2026-04-11\n"]]);
let fail = false;
const io = {
  readText: async (k: string) => {
    if (fail) throw Error("Read failure");
    return files.get(k) ?? null;
  }, listFiles: async () => [...files.keys()].reverse(), ensureDir: async () => { },
  writeText: async (k: string, v: string) => { files.set(k, v); }, remove: async () => { throw Error("unexpected deletion"); }
};
const store = new MonthlyNoteStore(io, "Fixture");
const first = await store.loadAll(), initial = structuredClone(first);
check("aliases and precedence", first.events.map(e => [e.id, e.place, e.startsAt, e.reminderMinutes]), [["old", "Here", "2026-03-01", [1, 2]], ["id2", undefined, "2026-03-02", undefined]]);
check("diagnostics", [first.duplicates, first.skipped, first.legacy.old.href], [1, 1, "/relative"]);
const e = first.events[0];
e.repeats!.rule = "changed"; e.title = "changed"; e.reminderMinutes!.push(3); e.attendees!.pop(); e.skippedDates!.pop();
e.recurrenceOverrides![0].reminderMinutes![0] = 42;
(e.recurrenceOverrides![0] as any).extra.nested.pop();
first.unreadable.length = 0; first.legacy.old.href = "changed"; first.originals.clear();
check("fresh caller snapshot", await store.loadAll(), initial);
files.set(file, text.replace("Alpha", "Bravo"));
check("same-length external edit", (await store.loadAll()).events[0].title, "Bravo");
await assert.rejects(store.saveChanges([{ ...initial.events[0], title: "overwrite" }], initial), /刚被修改/); count++;
check("race does not overwrite", files.get(file), text.replace("Alpha", "Bravo"));
fail = true; await assert.rejects(store.loadAll(), /Read failure/); count++; fail = false;
files.delete(file);
check("external removal changes duplicate winner", (await store.loadAll()).events[0].title, "Duplicate");
files.set(file, "");
check("empty file", (await store.loadAll()).events.length, 1);
files.set(file, text);
check("restored file", await store.loadAll(), initial);
let hold!: (v: string) => void, firstRead = true;
const concurrent = new MonthlyNoteStore({
  ...io, listFiles: async () => [file], readText: async () => {
    if (!firstRead) return text.replace("Alpha", "Later");
    firstRead = false;
    return new Promise<string>(r => hold = r);
  }
}, "Fixture");
const older = concurrent.loadAll(); await new Promise(r => setImmediate(r));
check("concurrent read completes out of order", (await concurrent.loadAll()).events[0].title, "Later");
hold(text);
check("first caller keeps its text", (await older).events[0].title, "Alpha");
check("late resolution cannot hide current contents", (await concurrent.loadAll()).events[0].title, "Later");
files.clear();
for (let n = 0; n < 140; n++) files.set("Fixture/" + (2000 + n) + "-01.md", "## " + n + "\n- id:: " + n + "\n- starts:: 2026-01-01");
const many = await store.loadAll();
check("over cache budget retains all events", many.events.length, 140);
check("over cache budget stable", await store.loadAll(), many);

// WKST=MO is semantically neutral for these anniversaries and forces the original ICAL iterator.
const zone = process.env.TZ;
try {
  for (const tz of ["Asia/Shanghai", "America/New_York", "Europe/Berlin", "Australia/Lord_Howe", "Pacific/Apia"]) {
    process.env.TZ = tz;
    for (const [start, end] of [
      ["1996-02-28", "1996-03-01"], ["1996-02-29", "1996-03-01"], ["2000-12-31T23:45:00", "2001-01-03T03:25:00"],
      ["2011-12-30T09:00:00", undefined], ["2019-03-08T02:30:11", "2019-03-08T05:15:55"],
      ["2024-02-28", "2025-02-28"], ["2021-11-07T01:30:04", "2021-11-07T03:30:04"],
    ]) {
      for (const rule of ["FREQ=YEARLY", "FREQ=YEARLY;COUNT=2", "FREQ=YEARLY;INTERVAL=3;COUNT=20",
        "FREQ=YEARLY;UNTIL=20260308", "FREQ=YEARLY;UNTIL=20260308T023011Z", "FREQ=YEARLY;INTERVAL=2;UNTIL=20261231T234459Z"]) {
        const ev = {
          id: "a", title: "A", startsAt: start!, endsAt: end, isAllDay: start!.length === 10, repeats: { rule },
          skippedDates: ["2025-02-28", "2025-11-07T01:30:04"], reminderMinutes: [0, 10]
        };
        const ref = { ...ev, repeats: { rule: rule + ";WKST=MO" } };
        for (const mode of [false, true, "timed-only"] as const) {
          for (const yr of [2011, 2026, 2081]) {
            const left = new Date(yr, 0, 1), right = new Date(yr + 1, 0, 6);
            const expected = expandOccurrences([ref], left, right, mode).map(o => ({ ...o, event: ev }));
            check([tz, start, rule, mode, yr].join(" "), expandOccurrences([ev], left, right, mode), expected);
          }
        }
        const now = new Date(2026, 2, 8, 2, 30, 12);
        check("anniversary alarm " + tz, dueReminders([ev], now), dueReminders([ref], now));
      }
    }
  }
} finally { if (zone) process.env.TZ = zone; else delete process.env.TZ; }
console.log(count + " checks passed for anniversary rules, reminders and monthly snapshots");
