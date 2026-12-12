import type { CalendarEvent } from "../model/event";
const day = 86_400_000;
const weekdays = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const simple = /^FREQ=(DAILY|WEEKLY|YEARLY)(?:;INTERVAL=([1-9]\d{0,2}))?(?:;BYDAY=(SU|MO|TU|WE|TH|FR|SA))?(?:;COUNT=([1-9]\d{0,7})|;UNTIL=(\d{8})(?:T(\d{6})Z?)?)?$/;
const canonical = /^([1-9]\d{3}-\d\d-\d\d)(?:T([01]\d|2[0-3]):[0-5]\d:[0-5]\d)?$/;

// Only plain local daily, weekly and anniversary rules. The original ICAL iterator owns
// complex rules, zoned event timestamps and noncanonical inputs.
export function fixedSeries(ev: CalendarEvent, from: Date, to: Date,
  exclude: Set<string>, excludedDays: Set<string>,
  emit: (ev: CalendarEvent, start: string, end?: string) => void): boolean {
  const rule = simple.exec(ev.repeats!.rule);
  if (!rule || !Number.isFinite(+from) || !Number.isFinite(+to)) return false;
  const wallDay = (v: string) => {
    const m = canonical.exec(v);
    if (!m || !!m[2] === ev.isAllDay) return NaN;
    const ms = Date.parse(m[1] + "T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === m[1] ? ms : NaN;
  };
  const start = wallDay(ev.startsAt), end = ev.endsAt ? wallDay(ev.endsAt) : start;
  if (!(end >= start) || start < Date.UTC(1600, 0, 1) || to.getFullYear() >= 9998 || from.getFullYear() < 1600) return false;
  if (rule[3] && (rule[1] !== "WEEKLY" || rule[3] !== weekdays[new Date(start).getUTCDay()])) return false;
  const interval = Number(rule[2] || 1);
  const yearly = rule[1] === "YEARLY";
  const origin = new Date(start);
  // Leap-day rules have skip semantics, not a March 1 anniversary. Delegate to ICAL.
  if (yearly && ((origin.getUTCMonth() === 1 && origin.getUTCDate() === 29) || end - start > 366 * day)) return false;
  const step = (rule[1] === "DAILY" ? 1 : 7) * interval * day;
  const at = yearly
    ? (i: number) => Date.UTC(origin.getUTCFullYear() + interval * i, origin.getUTCMonth(), origin.getUTCDate())
    : (i: number) => start + i * step;
  // Seek by the END of the original instance. Keep a margin for local time offsets
  // and varying lengths of the years an anniversary spans.
  const first = Math.max(0, Math.floor(yearly
    ? (from.getFullYear() - new Date(end).getUTCFullYear() - 1) / interval
    : (+from - end - 2 * day) / step));
  const count = Number(rule[4] || Infinity);
  if (first >= count) return true;
  let lastDay = Infinity;
  if (rule[5]) {
    const d = rule[5], t = rule[6] || "000000";
    const value = d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6) + "T" + t.slice(0, 2) + ":" + t.slice(2, 4) + ":" + t.slice(4);
    const until = Date.parse(value + "Z");
    if (!Number.isFinite(until) || new Date(until).toISOString().slice(0, 19) !== value) return false;
    // ICAL compares the complete local wall clock against the inclusive UNTIL.
    const timeOfDay = ev.isAllDay ? 0 : Date.parse(ev.startsAt + "Z") - start;
    lastDay = until - timeOfDay;
    if (at(first) > lastDay) return true;
  }
  const localStart = +new Date(ev.startsAt + (ev.isAllDay ? "T00:00:00" : ""));
  const limit = Math.min(count, Math.max(10000, Math.ceil((+from - localStart) / day) + 4000));
  const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const time = ev.startsAt.slice(10), endTime = ev.endsAt?.slice(10);
  if (end - start + +to + 2 * day >= Date.UTC(10000, 0, 1)) return false;
  for (let i = first; i < limit; i++) {
    const current = at(i);
    if (current > lastDay || current >= +to + 2 * day) break;
    const key = date(current), iso = key + time;
    if (+new Date(iso + (ev.isAllDay ? "T00:00:00" : "")) >= +to) break;
    if (!excludedDays.has(key) && !exclude.has(iso))
      emit(ev, iso, endTime === undefined ? undefined : date(current + (end - start)) + endTime);
  }
  return true;
}
