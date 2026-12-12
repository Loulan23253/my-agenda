// Differential and invalidation tests. All fixtures stay in memory.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { parseQuickAdd } from "../src/core/nlp-parse";
import { expandOccurrences } from "../src/core/occurrences";
import { MonthlyNoteStore } from "../src/data/note-store";
import { SyncEngine } from "../src/sync/engine";
import { buildSingleIcs } from "../src/sync/ics-build";
import { contentFingerprint } from "../src/model/content-fingerprint";
import type { CalendarEvent } from "../src/model/event";
const { JSDOM } = createRequire(import.meta.url)("jsdom");
const dom = new JSDOM();
globalThis.DOMParser = dom.window.DOMParser;
let count = 0;
const check = (name: string, value: unknown, expect: unknown) => { assert.deepStrictEqual(value, expect, name); count++; };
for (const [text, day, title, place, category] of [
  ["明天 9:00-10:00 《后天》", "13", "《后天》"],
  ["09:00-10:00 读《明天》", "12", "读《明天》"],
  ["明天 09:00-10:00 看《2031-11-21》 @影院 #电影", "13", "看《2031-11-21》", "影院", "电影"],
  ["09:00-10:00 《后天》 明天", "13", "《后天》"],
  ["明天 09:00-10:00 《全天 @标签 #测试》", "13", "《全天 @标签 #测试》"],
]) {
  const parsed = parseQuickAdd(text, new Date(2026, 11, 12, 12));
  check("quoted title " + text, [parsed?.dateKey, parsed?.startHHMM, parsed?.durationMin, parsed?.title, parsed?.place, parsed?.category],
    ["2026-12-" + day, "09:00", 60, title, place, category]);
}

const ev = { id: "fixture", title: "Review", isAllDay: false, startsAt: "2026-03-01T02:30:11", endsAt: "2026-03-01T04:00:43" };
const origZone = process.env.TZ;
try {
  for (const zone of ["Asia/Shanghai", "America/New_York", "Europe/Berlin", "Australia/Lord_Howe"]) {
    process.env.TZ = zone;
    const from = new Date(2026, 2, 6), to = new Date(2026, 3, 12);
    for (const rule of ["FREQ=DAILY", "FREQ=DAILY;INTERVAL=3;COUNT=10", "FREQ=DAILY;UNTIL=20260310T023011Z",
      "FREQ=WEEKLY;UNTIL=20260325T220000Z", "FREQ=WEEKLY;INTERVAL=2;BYDAY=SU", "FREQ=WEEKLY;COUNT=1",
      "FREQ=WEEKLY;UNTIL=20260308", "FREQ=WEEKLY;BYDAY=SU;COUNT=4"]) {
      for (const shape of [ev, { ...ev, endsAt: undefined }, { ...ev, endsAt: "2026-03-03T08:30:00" },
        { ...ev, isAllDay: true, startsAt: "2026-03-01", endsAt: "2026-03-04" }]) {
        const event = { ...shape, repeats: { rule }, skippedDates: ["2026-03-15", "2026-03-16T02:30:11"] };
        // WKST=MO is the default and forces the independent ICAL.js path.
        const reference = { ...event, repeats: { rule: rule + ";WKST=MO" } };
        for (const mode of [true, false, "timed-only"] as const) {
          const expected = expandOccurrences([reference], from, to, mode).map(row => ({ ...row, event }));
          check(zone + " " + rule + " " + shape.endsAt + " " + mode, expandOccurrences([event], from, to, mode), expected);
        }
      }
    }
    const one = { ...ev, endsAt: "2026-03-02T04:00:00", repeats: { rule: "FREQ=DAILY" }, skippedDates: ["2026-03-07"] };
    const set: CalendarEvent[] = [one];
    const visible = () => expandOccurrences(set, from, to);
    const initial = visible(), row = initial[0]; row.start = "mutated"; row.wholeInstance!.start = "mutated";
    check("cache owns no mutable caller rows", visible(), expandOccurrences([...set], from, to));
    for (const edit of [() => one.skippedDates[0] = "2026-03-08", () => one.repeats.rule = "FREQ=WEEKLY",
    () => one.startsAt = "2026-03-01T01:00:00", () => one.endsAt = "2026-03-01T02:00:00",
    () => set.push({ ...ev, id: "extra", startsAt: "2026-03-12T03:00:00", endsAt: undefined }), () => set.reverse(),
    () => set[1] = { ...one, title: "Changed" }, () => set[1].recurrenceOverrides = [{ ...ev, recurrenceId: "2026-03-08T01:00:00" }]]) {
      edit();
      check("mutated input refreshes " + zone, visible(), expandOccurrences([...set], from, to));
    }
    check("live filtering bypasses panel results", expandOccurrences(set, from, to, true, () => false), []);
  }
  process.env.TZ = "America/Sao_Paulo";
  const long = { ...ev, startsAt: "2018-11-03T23:30:00", endsAt: "2018-11-06T12:00:00" };
  const dates = expandOccurrences([long], new Date(2018, 10, 3), new Date(2018, 10, 7));
  check("midnight gap does not propagate", dates.map(r => r.start.slice(11)), ["23:30:00", "01:00:00", "00:00:00", "00:00:00"]);
  check("midnight gap has no double-booked hour", dates.slice(1).every((r, i) => r.start === dates[i].end), true);
  check("final timed slice survives midnight gap", dates.at(-1)?.end, long.endsAt);
} finally { if (origZone === undefined) delete process.env.TZ; else process.env.TZ = origZone; }

for (const freq of ["HOURLY", "MINUTELY", "SECONDLY"]) {
  const broken = { ...ev, id: "broken", startsAt: "2026-03-01", endsAt: "2026-03-02", isAllDay: true, repeats: { rule: "FREQ=" + freq + ";COUNT=8" } };
  const result = expandOccurrences([broken, ev], new Date(2026, 2, 1), new Date(2026, 2, 2));
  check("date-only " + freq + " must not break calendar", result.map(r => r.event.id), ["broken", "fixture"]);
}

const route = { id: "cal", name: "Cal", category: "", url: "https://example.invalid/cal/", auth: { user: "u", pass: "p" } };
const xml = (s: string) => '<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">' + s + "</d:multistatus>";
const moved = (path: string) => '<d:response><d:href>' + path + '</d:href><d:propstat><d:prop><d:getetag>E2</d:getetag><c:calendar-data><![CDATA[' + buildSingleIcs({ ...ev, title: "Moved" }) + ']]></c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';
const gone = '<d:response><d:href>/cal/old.ics</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>';
for (const kind of ["dirty", "relocated", "property404"]) {
  const store = new Map<string, string>(), local = { ...ev, title: kind === "dirty" ? "Local draft" : ev.title };
  const notes = new MonthlyNoteStore({
    ensureDir: async () => { }, readText: async p => store.get(p) ?? null,
    listFiles: async () => [...store.keys()], writeText: async (p, v) => { store.set(p, v); }, remove: async p => { store.delete(p); }
  }, "Agenda");
  await notes.writeMonth("2026-03", [local]);
  const journal: any = {
    version: 2, events: { fixture: { state: "synced", calendarId: "cal", href: route.url + "old.ics", etag: "E1", pushedFingerprint: await contentFingerprint(ev) } },
    calendars: { cal: { url: route.url, syncToken: "before" } }
  };
  let conflicts = 0;
  const calls: string[] = [];
  const engine = new SyncEngine({
    routes: [route], notes, journal, saveJournal: async () => { }, sleep: async () => { }, notify: () => { },
    askConflict: async () => { conflicts++; return null; }, http: async request => {
      calls.push(request.method);
      if (request.method !== "REPORT") throw Error("no writes allowed");
      const change = kind === "property404" ? '<d:response><d:href>/cal/old.ics</d:href><d:propstat><d:prop><d:getetag/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>' : gone + (kind === "relocated" ? moved("/cal/new.ics") : "");
      return { status: 207, headers: {}, text: xml(request.body!.includes("sync-collection") ? change + "<d:sync-token>after</d:sync-token>" : moved(kind === "relocated" ? "/cal/new.ics" : "/cal/old.ics")) };
    }
  });
  await engine.run();
  check("draft survives; move and property failure are not deletion", (await notes.loadAll()).events[0]?.title, kind === "dirty" ? "Local draft" : "Moved");
  check("deletion conflicts only on local edits", conflicts, kind === "dirty" ? 1 : 0);
  check("deferred cursor", journal.calendars.cal.syncToken, kind === "dirty" ? "before" : "after");
  check("resource path", journal.events.fixture.href, route.url + (kind === "relocated" ? "new.ics" : "old.ics"));
  check("no remote mutation", calls.every(x => x === "REPORT"), true);
}
const paths = Array.from({ length: 11 }, (_, i) => "Agenda/2026-" + String(i + 1).padStart(2, "0") + ".md");
let active = 0, peak = 0;
const reader = new MonthlyNoteStore({
  listFiles: async () => [...paths].reverse(), readText: async path => {
    peak = Math.max(peak, ++active); await new Promise(r => setTimeout(r, 4 - paths.indexOf(path) % 4)); active--;
    return "## " + path + "\n- id:: fixture\n- starts:: 2026-01-01\n";
  }, ensureDir: async () => { }, writeText: async () => { throw Error("read only"); }, remove: async () => { throw Error("read only"); }
}, "Agenda");
const read = await reader.loadAll();
check("bounded parallel reads", peak, 4);
check("duplicate policy stable", read.events.map(x => x.title), [paths[0]]);
check("month order stable", [...read.originals.keys()], paths);
dom.window.close();
console.log(count + " recurrence, cache, sync and store checks passed");
