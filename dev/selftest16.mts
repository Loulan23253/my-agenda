// UTF-8 fixtures only. Use the real export handler with an in-memory sink; no vault, network, or credentials.
import assert from "node:assert/strict";
import Plugin from "../src/main";
import type { CalendarEvent } from "../src/model/event";
import { parseIcsToEvents } from "../src/sync/ical";
import { buildSingleIcs } from "../src/sync/ics-build";

const make = (id: string, title: string): CalendarEvent => ({
  id, title, startsAt: "2026-03-02T09:00:00", endsAt: "2026-03-02T10:00:00", isAllDay: false,
});
const sample = make("folding-1", "A".repeat(64) + "🚀到达");
sample.notes = "起点;逗号,反斜杠\\换行\n" + "日程📅 e\u0301 ".repeat(80);
sample.organizer = "测试组织者".repeat(12) + " <organizer@example.invalid>";
sample.attendees = ["参加人员".repeat(16) + " <guest@example.invalid>"];
sample.place = "会议室".repeat(30);
sample.reminderMinutes = [15];
const exact = make("folding-2", "a".repeat(67)); // SUMMARY: = 8 ASCII bytes; 8 + 67 = 75.
const multi = make("folding-3", "a".repeat(66) + "é中📅");
const many = make("folding-4", "a".repeat(66) + "é".repeat(37) + "🚀");
const events = [sample, exact, multi, many];
const writes: { path: string; bytes: Buffer }[] = [];
await Plugin.prototype.exportIcs.call({
  settings: { folder: "fixture" },
  loadEvents: async () => events,
  io: { writeText: async (path: string, text: string) => { writes.push({ path, bytes: Buffer.from(text, "utf8") }); } },
} as unknown as Plugin);
assert.equal(writes.length, 1, "export must produce exactly one file");
assert.match(writes[0].path, /^fixture\/myagenda-export-\d{8}\.ics$/);
const content = writes[0].bytes.toString("utf8");
const results: string[] = [];
let passed = 0;
function check(label: string, run: () => void): void {
  try { run(); passed++; }
  catch (error) { results.push(label + ": " + (error instanceof Error ? error.message.split("\n")[0] : String(error))); }
}
check("CRLF framing", () => { assert.ok(content.endsWith("\r\n")); assert.doesNotMatch(content, /(?<!\r)\n|\r(?!\n)/); });
check("physical octet ceiling", () => { assert.ok(content.split("\r\n").every(line => Buffer.byteLength(line) <= 75)); });
check("75-byte ASCII line is unchanged", () => { assert.ok(content.includes("\r\nSUMMARY:" + exact.title + "\r\n")); });
check("multi-byte character goes intact on continuation", () => { assert.ok(content.includes("SUMMARY:" + "a".repeat(66) + "\r\n é中📅")); });
check("continuation space counts toward limit", () => { assert.ok(content.includes("\r\n " + "é".repeat(37) + "\r\n 🚀")); });
check("no unpaired surrogate replacement in fixture", () => { assert.ok(!content.includes("\uFFFD")); });
const decoded = parseIcsToEvents(content);
check("parsed count", () => assert.equal(decoded.length, events.length));
for (const ev of events) {
  const rt = decoded.find(row => row.id === ev.id);
  for (const field of ["title", "notes", "place", "organizer", "attendees", "reminderMinutes"] as const) {
    if (ev[field] !== undefined) check(ev.id + " " + field, () => assert.deepEqual(rt?.[field], ev[field]));
  }
}
const one = Buffer.from(buildSingleIcs(sample), "utf8").toString("utf8");
check("offline CalDAV serializer uses same folding", () => {
  assert.ok(one.split("\r\n").every(line => Buffer.byteLength(line) <= 75));
  const [back] = parseIcsToEvents(one);
  assert.equal(back.title, sample.title); assert.deepEqual(back.attendees, sample.attendees);
});
if (results.length) throw Error(`${results.length} failed, ${passed} passed:\n` + results.join("\n"));
console.log(`UTF-8 iCalendar folding: ${passed} checks passed (memory export; offline serializer)`);
