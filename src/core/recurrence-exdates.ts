import ICAL from "ical.js";
import type { CalendarEvent } from "../model/event";

// Historical bare dates exclude a whole day. New per-instance moves must keep a
// full time for rules that could produce more than one time per day.
export function hasVariableClock(rule?: string): boolean {
  return /(?:^|;)(?:FREQ=(?:SECONDLY|MINUTELY|HOURLY)(?:;|$)|BY(?:HOUR|MINUTE|SECOND)=)/i.test(rule ?? "");
}

function clock(value: string): string {
  // Model is local wall time; a legacy note Z is already compared as floating.
  const m = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d|60))?Z?$/.exec(value);
  if (!m) throw new Error("EXDATE 时间格式无效；请检查该日程的 skip 字段。");
  return m[1] + m[2] + (m[3] ?? "00");
}

const MAX_EXPANDED = 4096; // only applies to expanding old date-only wildcards
export function timedExdates(ev: CalendarEvent): string[] {
  const exact = new Set<string>();
  const days = new Set<string>();
  for (const x of ev.skippedDates ?? []) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(x)) days.add(x);
    else exact.add(x.slice(0, 10).replace(/-/g, "") + "T" + clock(x));
  }
  if (!days.size) return [...exact];
  const anchor = clock(ev.startsAt);
  if (!ev.repeats?.rule) {
    // A non-repeating event has no other date to exclude.
    if (days.has(ev.startsAt.slice(0, 10))) exact.add(ev.startsAt.slice(0, 10).replace(/-/g, "") + "T" + anchor);
    return [...exact].sort();
  }

  const wire = (iso: string) => iso.slice(0, 19).replace(/[-:]/g, "");
  const fail = (): never => { throw new Error("无法安全展开旧版纯日期 EXDATE；请把该日程的 skip 改为具体实例日期和时间后重试。"); };
  const rule = ICAL.Recur.fromString(ev.repeats!.rule);
  const keys = Object.keys(rule.parts);
  const rawKeys = (ev.repeats!.rule.toUpperCase().split(";").map(x => x.split("=")[0]));
  const clocks = ["BYHOUR","BYMINUTE","BYSECOND"];
  const safeBase = ["FREQ","INTERVAL","COUNT","UNTIL","WKST"];
  if (rawKeys.some(k => ![...safeBase, ...clocks, "BYDAY","BYMONTH","BYMONTHDAY","BYSETPOS"].includes(k))) fail();
  if (!Number.isSafeInteger(rule.interval) || rule.interval < 1) fail();
  const anchorDay = ev.startsAt.slice(0, 10);
  const anchorIso = anchorDay + "T" + anchor.slice(0, 2) + ":" + anchor.slice(2, 4) + ":" + anchor.slice(4, 6);
  const dayMs = 86400000;
  const dayStamp = (day: string): number => {
    const ms = Date.parse(day + "T00:00:00Z");
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10) !== day) return fail();
    return ms;
  };
  const dayList = [...days].filter(day => day >= anchorDay).sort();
  if (!dayList.length) return [...exact].sort();
  for (const day of dayList) dayStamp(day);
  let generated = 0;
  const add = (iso: string) => {
    if (++generated > MAX_EXPANDED) fail();
    exact.add(wire(iso));
  };
  // These represent floating walls as coordinates on a uniform grid, NOT conversion
  // to/from local-zone instants. No traversal of decades of hourly/minutely events.
  const units: Record<string, number> = {SECONDLY:1000, MINUTELY:60000, HOURLY:3600000, DAILY:dayMs, WEEKLY:7*dayMs};
  if (rule.freq in units && !keys.length && !rule.until) {
    const start = Date.parse(anchorIso + "Z");
    const step = units[rule.freq] * rule.interval;
    if (!Number.isFinite(start) || !Number.isSafeInteger(step)) fail();
    for (const day of dayList) {
      const lo = dayStamp(day), hi = lo + dayMs;
      let first = Math.max(0, Math.ceil((lo - start) / step));
      const end = Math.min(Math.ceil((hi - start) / step), rule.count ?? Infinity);
      if (end - first > MAX_EXPANDED - generated) fail();
      for (; first < end; first++) add(new Date(start + first * step).toISOString());
    }
    return [...exact].sort();
  }

  // Only iterate rule shapes whose next() can progress within bounded calendar
  // steps. Impossible mixed contracting filters can loop *inside* next(); reject
  // unknown shapes before invoking it. Only emit TRUE recurrence hits: redundant
  // non-occurring EXDATEs can cause some consumers to miss later real exclusions.
  // A yearly birthday is often written with its (redundant) month and day.
  // It is safe to iterate when both match the valid anchor and interval is one;
  // do not extend this exception to arbitrary contracting YEARLY combinations.
  const yearlyAnchor = rule.freq === "YEARLY" && rule.interval === 1 && keys.length === 2 &&
    rule.parts.BYMONTH?.length === 1 && rule.parts.BYMONTH[0] === +anchorDay.slice(5,7) &&
    rule.parts.BYMONTHDAY?.length === 1 && rule.parts.BYMONTHDAY[0] === +anchorDay.slice(8,10);
  if (rule.interval > 366 || keys.some(k => {
    if (yearlyAnchor) return false;
    if (clocks.includes(k)) return false;
    if (k === "BYSETPOS" && rule.freq === "DAILY") return false;
    if (k === "BYDAY" && (rule.freq === "WEEKLY" || (rule.freq === "DAILY" && rule.interval === 1)))
      return !rule.parts.BYDAY?.every(x => /^(MO|TU|WE|TH|FR|SA|SU)$/.test(x));
    if (k === "BYDAY" && rule.freq === "MONTHLY" && !rule.parts.BYMONTHDAY)
      return !rule.parts.BYDAY?.every(x => /^([+-]?[1-5])?(MO|TU|WE|TH|FR|SA|SU)$/.test(x));
    if (k === "BYMONTHDAY" && rule.freq === "MONTHLY") return !rule.parts.BYMONTHDAY?.every(x => Number.isInteger(x) && x !== 0 && Math.abs(x) <= 31);
    return true;
  })) fail();
  if (rule.freq === "YEARLY" && keys.length && !yearlyAnchor) fail();
  if (rule.freq === "HOURLY" && keys.includes("BYHOUR")) fail();
  if (rule.freq === "MINUTELY" && keys.some(k => k === "BYHOUR" || k === "BYMINUTE")) fail();
  if (rule.freq === "SECONDLY" && (rule.interval !== 1 || !rule.parts.BYSECOND?.length ||
      dayStamp(dayList[dayList.length - 1]) - dayStamp(anchorDay) > 3 * dayMs)) fail();
  for (const [i,k] of (["BYHOUR","BYMINUTE","BYSECOND"] as const).entries()) {
    if (rule.parts[k]?.some(v => !Number.isInteger(v) || v < 0 || v > (i === 0 ? 23 : 59))) fail();
  }
  let seed = anchorIso;
  if (rule.freq === "DAILY" && !rule.count && keys.every(k => clocks.includes(k))) {
    const periods = Math.max(0, Math.floor((dayStamp(dayList[0]) - dayStamp(anchorDay)) / (dayMs * rule.interval)) - 1);
    seed = new Date(dayStamp(anchorDay) + periods * dayMs * rule.interval).toISOString().slice(0,10) + anchorIso.slice(10);
  }
  const iterator = rule.iterator(ICAL.Time.fromDateTimeString(seed));
  const lastDay = dayList[dayList.length - 1];
  if (days.has(anchorDay)) exact.add(wire(anchorIso));
  for (let n = 0; n < 8192; n++) {
    const next = iterator.next();
    if (!next) return [...exact].sort();
    const iso = next.toString().replace(/Z$/, "");
    const day = iso.slice(0,10);
    if (day > lastDay) return [...exact].sort();
    if (days.has(day)) add(iso);
  }
  return fail();
}
