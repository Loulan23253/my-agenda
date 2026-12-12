// Run actual plugin handlers with only synthetic in-memory events and a capture sink.
import assert from "node:assert/strict";
import { Modal } from "obsidian";
import Plugin from "../src/main";
import { expandOccurrences } from "../src/core/occurrences";
import { parseIcsToEvents } from "../src/sync/ical";
import { buildIcs } from "../src/core/ics-export";
import { buildSingleIcs } from "../src/sync/ics-build";
import type { CalendarEvent } from "../src/model/event";

const base: CalendarEvent = { id: "fixed@example.invalid", title: "Fixture",
  startsAt: "2026-02-02T09:15:37", endsAt: "2026-02-02T09:45:37", isAllDay: false, repeats: { rule: "FREQ=DAILY;COUNT=4" } };
const from = new Date(2026, 1, 2), until = new Date(2026, 1, 8);
const times = (events: CalendarEvent[]) => expandOccurrences(events, from, until, false).map(o => o.start);
const errors: string[] = []; let passed = 0;
function eq(name: string, actual: unknown, expected: unknown) {
  try { assert.deepEqual(actual, expected); passed++; }
  catch { errors.push(name + ": got " + JSON.stringify(actual) + ", expected " + JSON.stringify(expected)); }
}
async function drag(ev: CalendarEvent, mode: "grid" | "month", occ: any) {
  const saves: CalendarEvent[][] = [];
  const plugin: any = { app: {}, loadEvents: async () => [ev], saveEventsList: async (events: CalendarEvent[]) => saves.push(events) };
  (Modal as any).choiceIndex = 1;
  if (mode === "month") await (Plugin.prototype as any).onMoveToDay.call(plugin, occ, new Date(2026, 1, 6));
  else await (Plugin.prototype as any).onMoveEvent.call(plugin, occ, "2026-02-06T15:45:37", "2026-02-06T16:15:37");
  return saves;
}
async function exported(events: CalendarEvent[]) {
  const outputs: string[] = [];
  await Plugin.prototype.exportIcs.call({ settings: { folder: "fixtures" }, loadEvents: async () => events,
    io: { writeText: async (_path: string, text: string) => outputs.push(text) } } as any);
  return outputs;
}
const lines = (wire: string) => wire.split("\r\n").filter(s => s.startsWith("EXDATE"));
for (const mode of ["grid", "month"] as const) {
  const occ = expandOccurrences([base], from, until).find(o => o.start === "2026-02-03T09:15:37")!;
  const [pair] = await drag(base, mode, occ);
  eq(mode + " main stays put", pair[0].startsAt, base.startsAt);
  const [wire] = await exported(pair);
  eq(mode + " old clock incl seconds", lines(wire), ["EXDATE:20260203T091537"]);
  const back = parseIcsToEvents(wire);
  eq(mode + " same visible schedule after export/import", times(back), times(pair));

  const multi = { ...base, repeats: { rule: "FREQ=DAILY;BYHOUR=9,15;COUNT=8" } };
  const at = expandOccurrences([multi], from, until).find(o => o.start === "2026-02-03T15:15:37")!;
  const [changed] = await drag(multi, mode, at);
  eq(mode + " exact skip", changed[0].skippedDates, [at.start]);
  const projected = times(parseIcsToEvents(buildIcs(changed)));
  eq(mode + " only intended original removed", projected.includes(at.start), false);
  eq(mode + " sibling intact", projected.includes("2026-02-03T09:15:37"), true);

  const overnight = { ...base, startsAt: "2026-02-02T23:30:15", endsAt: "2026-02-03T01:30:15" };
  const pieces = expandOccurrences([overnight], from, until);
  for (const clock of ["2026-02-03T23:30:15", "2026-02-04T00:00:00"]) {
    const piece = pieces.find(p => p.start === clock)!;
    eq(mode + " partial status "+clock, piece.partialTimedRepeat, true);
    eq(mode + " no writes for split segment "+clock, (await drag(overnight, mode, piece)).length, 0);
  }
}
const explicit = { ...base, skippedDates: ["2026-02-03T15:09:48","2026-02-04T05:06","2026-02-05T07:08:59Z"] };
eq("explicit exact seconds, HH:MM, historical Z", lines(buildSingleIcs(explicit)),
  ["EXDATE:20260203T150948","EXDATE:20260204T050600","EXDATE:20260205T070859"]);
const day = { ...base, isAllDay:true, startsAt:"2026-02-02", endsAt:"2026-02-03", skippedDates:["2026-02-03"] };
eq("all-day value type", lines(buildSingleIcs(day)), ["EXDATE;VALUE=DATE:20260203"]);
eq("00:00:00 is valid for real midnight only", lines(buildSingleIcs({ ...base, startsAt:"2026-02-02T00:00:00", skippedDates:["2026-02-03"] })), ["EXDATE:20260203T000000"]);
const wildcard = { ...base, repeats:{rule:"FREQ=DAILY;BYHOUR=9,15;BYMINUTE=10,20;COUNT=14"}, skippedDates: ["2026-02-03"] };
eq("multiclock legacy wildcard preserves recurrence set", times(parseIcsToEvents(buildSingleIcs(wildcard))), times([wildcard]));
const old = {...wildcard, startsAt: "1986-02-02T09:15:37", endsAt: undefined, repeats: {rule: "FREQ=HOURLY;INTERVAL=3"}};
eq("forty-year-old HOURLY old date is bounded to one day", lines(buildSingleIcs(old)).length, 8);
eq("one day only, no guessed midnight", lines(buildSingleIcs(old)).every(x=>/^EXDATE:20260203T\d{2}1537$/.test(x)), true);
const huge = { ...wildcard, repeats:{rule:"FREQ=SECONDLY"} };
let threw = "";try { buildSingleIcs(huge); } catch(e) { threw = String(e); }
eq("dense legacy wildcard refused explicitly", threw.includes("EXDATE"), true);
eq("no truncated calendar written", (await exported([base,huge])).length, 0);
eq("exact skip works on dense recurrence", lines(buildSingleIcs({...huge, skippedDates:["2026-02-03T15:22:19"]})),["EXDATE:20260203T152219"]);
const remote = ["BEGIN:VCALENDAR","VERSION:2.0","BEGIN:VEVENT","UID:synthetic","SUMMARY:timezone","DTSTART;TZID=Europe/Paris:20260202T091537","DTEND;TZID=Europe/Paris:20260202T094537","RRULE:FREQ=DAILY;COUNT=4","EXDATE:20260203T081537Z","END:VEVENT","END:VCALENDAR"].join("\r\n");
const [normalized] = parseIcsToEvents(remote);
eq("TZID start & UTC exclusion after import in Shanghai", [normalized.startsAt,...normalized.skippedDates!],["2026-02-02T16:15:37","2026-02-03T16:15:37"]);
eq("normalized skip remains same local wall clock on output", lines(buildSingleIcs(normalized)),["EXDATE:20260203T161537"]);
const sparse = { ...base, startsAt: "2026-02-02T22:17:37", endsAt: undefined,
  repeats: {rule:"FREQ=HOURLY;INTERVAL=3;COUNT=11"}, skippedDates:["2026-02-03"] };
eq("no non-occurring EXDATE between genuine hourly exclusions", lines(buildSingleIcs(sparse)),
  [1,4,7,10,13,16,19,22].map(h=>"EXDATE:20260203T"+String(h).padStart(2,"0")+"1737"));
const oldDaily = {...wildcard, startsAt:"1986-02-02T09:15:37", endsAt:undefined, repeats:{rule:"FREQ=DAILY;BYHOUR=9,17"}};
eq("long-running daily with two times seeks instead of scanning forty years", lines(buildSingleIcs(oldDaily)), ["EXDATE:20260203T091537","EXDATE:20260203T171537"]);
let refused = "";
try { buildSingleIcs({...oldDaily, repeats:{rule:"FREQ=HOURLY;INTERVAL=24;BYHOUR=6"}}); } catch(e) { refused=String(e); }
eq("potentially unsatisfiable filtered rule fails before iteration", refused.includes("EXDATE"), true);
const stableWeek = { ...base, repeats:{rule:"FREQ=WEEKLY;COUNT=4"} };
for (const good of ["2026-02-09", "2026-02-09T09:15:37"]) {
  eq("stale Wednesday does not mask real weekly Monday (" + good + ")", lines(buildSingleIcs({...stableWeek, skippedDates:["2026-02-04",good]})),["EXDATE:20260209T091537"]);
}
eq("multiple valid weekly days only",lines(buildSingleIcs({...base, repeats:{rule:"FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6"}, skippedDates:["2026-02-03","2026-02-04","2026-02-09"]})),["EXDATE:20260204T091537","EXDATE:20260209T091537"]);
eq("monthly 31st and stale February day",lines(buildSingleIcs({...base, startsAt:"2026-01-31T09:15:37", endsAt:undefined, repeats:{rule:"FREQ=MONTHLY;BYMONTHDAY=31;COUNT=4"}, skippedDates:["2026-02-28","2026-03-31"]})),["EXDATE:20260331T091537"]);
eq("yearly Gregorian leap day and stale non-leap",lines(buildSingleIcs({...base, startsAt:"2024-02-29T09:15:37", endsAt:undefined, repeats:{rule:"FREQ=YEARLY"}, skippedDates:["2025-02-28","2028-02-29"]})),["EXDATE:20280229T091537"]);
eq("explicit yearly leap birthday matching its anchor",lines(buildSingleIcs({...base, startsAt:"2024-02-29T09:15:37", endsAt:undefined, repeats:{rule:"FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29;COUNT=3"}, skippedDates:["2025-02-28","2028-02-29"]})),["EXDATE:20280229T091537"]);
eq("ordinary working-day weekly cycle",lines(buildSingleIcs({...base, repeats:{rule:"FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;COUNT=10"}, skippedDates:["2026-02-03","2026-02-07","2026-02-09"]})),["EXDATE:20260203T091537","EXDATE:20260209T091537"]);
eq("last Friday monthly",lines(buildSingleIcs({...base, startsAt:"2026-01-30T09:15:37", endsAt:undefined, repeats:{rule:"FREQ=MONTHLY;BYDAY=-1FR;COUNT=6"}, skippedDates:["2026-02-27","2026-03-20","2026-03-27"]})),["EXDATE:20260227T091537","EXDATE:20260327T091537"]);
eq("UI biweekly anchored weekday",lines(buildSingleIcs({...base, repeats:{rule:"FREQ=WEEKLY;INTERVAL=2;BYDAY=MO"}, skippedDates:["2026-02-09","2026-02-16","2026-03-02"]})),["EXDATE:20260216T091537","EXDATE:20260302T091537"]);
if (errors.length) throw new Error(errors.length + " failed, " + passed + " passed:\n" + errors.join("\n"));
console.log(`Timed recurrence drag / EXDATE: ${passed} passed (synthetic memory only)`);
