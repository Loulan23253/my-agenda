// Compare two local source directories without reading a vault or contacting a calendar.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { compile } from "./compile-core.mjs";
if (!process.argv[2]) throw new Error("node dev/benchmark.mjs <previous source directory>");
const results = [];
const before = compile(path.resolve(process.argv[2])), after = compile(process.cwd());
const middle = n => n.slice().sort((a, b) => a - b)[Math.floor(n.length / 2)];
function repeat(f, n) { let total = 0; const t = performance.now(); for (let i = 0; i < n; i++) { total += f().length; } const cost = (performance.now() - t) / n; if (!Number.isFinite(total)) throw Error('invalid result'); return cost }
function bench(label, fn, iterations) {
  const orig = () => fn(before), next = () => fn(after);
  const expected = orig(); assert.deepStrictEqual(next(), expected, label);
  let a = [], b = [];
  repeat(orig, 1); repeat(next, 2);
  for (let i = 0; i < 9; i++) {
    if (i % 2 === 0) { a.push(repeat(orig, iterations)); b.push(repeat(next, iterations)); }
    else { b.push(repeat(next, iterations)); a.push(repeat(orig, iterations)); }
  }
  const result = { label, outputs: expected.length, iterations, baseMs: middle(a), newMs: middle(b), speedup: middle(a) / middle(b), raw: [a, b] };
  results.push(result); console.log(label, expected.length, result.baseMs.toFixed(4), result.newMs.toFixed(4), result.speedup.toFixed(2) + 'x');
}
const from = new Date(2026, 10, 30), to = new Date(2027, 0, 11), now = new Date(2026, 11, 12, 8, 50, 30);
const timed = { id: 'e', title: 'Daily event', startsAt: '2016-01-01T09:00:00', endsAt: '2016-01-01T10:00:00', isAllDay: false, repeats: { rule: 'FREQ=DAILY' }, reminderMinutes: [10] };
const schedule = Array.from({ length: 160 }, (_, i) => { let date = new Date(Date.UTC(2025, 11, i * 3 + 1)).toISOString().slice(0, 10); return { ...timed, id: 'e' + i, title: 'Event ' + i, startsAt: date + 'T09:00:00', endsAt: date + 'T10:00:00', repeats: undefined, reminderMinutes: i % 10 === 0 ? [10] : undefined } });
const mixed = [...schedule, ...['FREQ=DAILY', 'FREQ=WEEKLY;BYDAY=FR', 'FREQ=WEEKLY;BYDAY=MO,WE', 'FREQ=MONTHLY', 'FREQ=YEARLY'].map((rule, i) => ({ ...timed, id: 'r' + i, repeats: { rule }, startsAt: '2024-01-05T09:00:00', endsAt: '2024-01-05T10:00:00' }))];
if (process.argv.includes('--timing-stdin')) {
  const data = JSON.parse(fs.readFileSync(0, 'utf8'));
  const sat = new Date(2026, 11, 12), sun = new Date(2026, 11, 13);
  bench(data.length + ' anonymised / fresh month', m => m.expandOccurrences(data.slice(), from, to), 8);
  bench(data.length + ' anonymised / day', m => m.expandOccurrences(data, sat, sun, 'timed-only'), 8);
  bench(data.length + ' anonymised / month grid', m => m.expandOccurrences(data, from, to), 8);
  bench(data.length + ' anonymised / due alarms', m => m.dueReminders(data, now), 8);
}
bench('10y daily / day', m => m.expandOccurrences([timed], from, new Date(2026, 11, 1)), 3);
bench('10y daily / month grid', m => m.expandOccurrences([timed], from, to), 3);
bench('10y daily / due alarms', m => m.dueReminders([timed], now), 3);
bench('160 singles / fresh month', m => m.expandOccurrences(schedule.slice(), from, to), 80);
bench('160 singles / month grid', m => m.expandOccurrences(schedule, from, to), 80);
bench('165 mixed / fresh month', m => m.expandOccurrences(mixed.slice(), from, to), 3);
bench('165 mixed / month grid', m => m.expandOccurrences(mixed, from, to), 3);
bench('160 singles / due alarms', m => m.dueReminders(schedule, now), 200);
const cal = Array.from({ length: 3000 }, (_, i) => 'BEGIN:VEVENT\r\nUID:id' + i + '\r\nSUMMARY:Test\r\nDTSTART:20261201T090000\r\nEND:VEVENT').join('\r\n');
const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n' + cal + '\r\nEND:VCALENDAR\r\n';
bench('3000 ICS import', m => m.parseIcsToEvents(ics), 1);
const utc = ics.replaceAll('20261201T090000', '20261201T090000Z');
bench('3000 UTC ICS import', m => m.parseIcsToEvents(utc), 1);
const marker = '> [!todo]+ todo';
for (const size of [10, 300]) {
  const items = schedule.concat(schedule).slice(0, size).map((e, i) => ({ eventId: 'e' + i, instanceKey: 'key' + i, title: 'Item ' + i, allDay: false, startTime: '09:00' }));
  const note = before.applyInjection(marker, { marker, items }).content;
  bench(size + ' injected tasks / reopen', m => m.applyInjection(note, { marker, items, preserveChecked: true }).content, size < 30 ? 100 : 5);
}
if (process.env.BENCH_RESULTS) fs.writeFileSync(process.env.BENCH_RESULTS, JSON.stringify({ node: process.version, tz: process.env.TZ, rounds: 9, results }, null, 2) + '\n');
