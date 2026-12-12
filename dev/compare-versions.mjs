// Intentional differences at malformed hourly rules and Brazilian DST are covered by selftest56.
import assert from "node:assert/strict";
import path from "node:path";
import { compile } from "./compile-core.mjs";
if (!process.argv[2]) throw new Error("node dev/compare-versions.mjs <previous source directory>");
const a = compile(path.resolve(process.argv[2])), b = compile(process.cwd());
let n = 0;
const eq = (v, w, info) => { assert.deepStrictEqual(v, w, info); n++ };
const at = (date, day) => new Date(Date.parse(date + 'T00:00:00Z') + day * 864e5).toISOString().slice(0, 10);
for (const zone of ['Asia/Shanghai', 'America/New_York', 'Europe/Berlin', 'Australia/Lord_Howe', 'Pacific/Apia', 'America/Sao_Paulo']) {
  process.env.TZ = zone;
  for (const date of ['2011-12-19', '2018-10-29', '2024-02-26', '2026-03-01', '2026-10-25']) {
    // The 2018 Brazilian midnight gap is explicitly verified by selftest56.
    if (zone === 'America/Sao_Paulo' && date === '2018-10-29') continue;
    const rules = ['FREQ=DAILY;UNTIL=' + at(date, 27).replaceAll('-', '') + 'T023011Z', 'FREQ=DAILY;COUNT=28', 'FREQ=DAILY;INTERVAL=2', 'FREQ=WEEKLY;INTERVAL=3', 'FREQ=WEEKLY;BYDAY=SU', 'FREQ=WEEKLY;BYDAY=MO,FR', 'FREQ=MONTHLY', 'FREQ=YEARLY', 'FREQ=HOURLY;COUNT=8', null];
    const events = [];
    for (const rule of rules) for (const allDay of [true, false]) for (const span of [0, 1, 3, undefined]) {
      const start = allDay ? '' : 'T02:30:11', id = 'e' + events.length;
      const ev = { id, title: id, startsAt: date + start, endsAt: span === undefined ? undefined : at(date, span) + (allDay ? '' : 'T05:23:54'), isAllDay: allDay, repeats: rule ? { rule } : undefined, skippedDates: [at(date, 5), at(date, 8) + start], reminderMinutes: [0, 30] };
      if (allDay && rule?.includes("HOURLY")) continue;
      events.push(ev)
    }
    for (const delta of [0, 9, 30, 370]) for (const mode of [false, true, "timed-only"]) {
      const from = new Date(at(date, delta) + (delta === 9 ? 'T04:00:00' : 'T00:00:00')), to = new Date(at(date, delta + 14) + 'T00:00:00');
      const note = [zone, date, delta, mode].join('/');
      for (const filter of [undefined, e => Number(e.id.slice(1)) % 2 === 0]) {
        const before = a.expandOccurrences(events, from, to, mode, filter), after = b.expandOccurrences(events, from, to, mode, filter);
        eq(after, before, note);
      }
      if (mode === true) eq(b.dueReminders(events, new Date(+from + 30 * 1000)), a.dueReminders(events, new Date(+from + 30 * 1000)), note);
    }
  }
  for (const zoneId of ['UTC', 'Asia/Shanghai', 'America/Los_Angeles', 'Europe/London', 'Invalid/Fixture']) {
    const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test\r\nDTSTART;TZID=' + zoneId + ':20260308T013000\r\nDTEND;TZID=' + zoneId + ':20260308T033000\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
    eq(b.parseIcsToEvents(ics), a.parseIcsToEvents(ics), zone + '/' + zoneId)
  }
}
console.log(n, 'direct differential checks passed')
