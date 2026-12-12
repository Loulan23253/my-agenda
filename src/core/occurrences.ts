import ICAL from "ical.js";
import { dateKey as fmtDate, toLocalIso as fmtDateTime, startOfDay, parseLocal } from "../kernel/dates";
import { fixedSeries } from "./fixed-series";
import { cachePanels } from "./window-cache";
import type { CalendarEvent } from "../model/event";

export interface Occurrence {
  event: CalendarEvent;
  start: string;
  end?: string;
  /** Actual interval of a recurring instance when start/end describe a visual day slice. */
  wholeInstance?: { start: string; end?: string };
  /** A timed recurrence shown as only a portion of its true interval. */
  partialTimedRepeat?: true;
  /** This Day/Week timed block is clipped at a day boundary, not the full event/instance. */
  partialTimedGrid?: true;
}

export { parseLocal } from "../kernel/dates";

function toIcalTime(iso: string, allDay: boolean): ICAL.Time {
  return allDay ? ICAL.Time.fromDateString(iso) : ICAL.Time.fromDateTimeString(iso);
}

// Use the same iterator initialization as expansion; presence of a raw RRULE
// alone is not enough to classify an exception of a malformed legacy series.
function startRecurrence(rule: string, start: ICAL.Time): ICAL.RecurIterator | null {
  try { return ICAL.Recur.fromString(rule).iterator(start); }
  catch { return null; }
}

export function hasUsableRecurrence(master: CalendarEvent): boolean {
  if (!master.repeats?.rule) return false;
  try { return startRecurrence(master.repeats.rule, toIcalTime(master.startsAt, master.isAllDay)) !== null; }
  catch { return false; } // An exception may be the only record matching a search.
}

/** "timed-only" keeps each all-day instance whole for day/week bars while timed blocks stay sliced. */
export const expandOccurrences = cachePanels(expandWindow);
function expandWindow(events: CalendarEvent[], from: Date, to: Date, splitDays: boolean | "timed-only" = true,
  matches?: (event: CalendarEvent) => boolean): Occurrence[] {
  const out: Occurrence[] = [];
  const emit = (event: CalendarEvent, start: string, end?: string) => {
    const startDate = parseLocal(start);
    const endDate = end ? parseLocal(end) : startDate;
    if (startDate >= to || (endDate > startDate ? endDate <= from : startDate < from)) return;
    if (!splitDays || (splitDays === "timed-only" && event.isAllDay)) {
      out.push({ event, start, end });
      return;
    }
    // DATE without an end is one day. Keep the original no-end or equal-end representation.
    if (!end || (event.isAllDay && +endDate === +startOfDay(startDate))) {
      if (startDate >= from && startDate < to) out.push({ event, start, end });
      return;
    }
    // Boundaries are local midnights, including on short and long days.
    let day = startOfDay(startDate > from ? startDate : from);
    while (day < endDate && day < to) {
      // Rebuild midnight so a DST gap at 00:00 cannot also shift the next boundary.
      const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
      if (event.isAllDay ? day >= from : next > from) {
        const left = startDate > day ? startDate : day;
        const right = endDate < next ? endDate : next;
        if (event.isAllDay || left < right) {
          const row: Occurrence = event.isAllDay ?
            { event, start: fmtDate(day), end: fmtDate(next) } :
            { event, start: fmtDateTime(left), end: fmtDateTime(right) };
          if (splitDays === "timed-only" && (left > startDate || right < endDate)) row.partialTimedGrid = true;
          if (event.repeats?.rule && (row.start !== start || row.end !== end)) {
            row.wholeInstance = { start, end };
            if (!event.isAllDay) row.partialTimedRepeat = true;
          }
          out.push(row);
        }
      }
      day = next;
    }
  };
  for (const ev of events) {
    const overrides = ev.recurrenceOverrides ?? [];
    for (const override of overrides) {
      if (!matches || matches(override)) emit(override, override.startsAt, override.endsAt);
    }
    // A matching exception stands alone. A matching master still suppresses *all*
    // replaced originals through the complete, unfiltered override list below.
    if (matches && !matches(ev)) continue;
    if (!ev.repeats?.rule) {
      if (!overrides.length) emit(ev, ev.startsAt, ev.endsAt);
      continue;
    }
    // 排除实例:兼容完整时刻与纯日期两种存法(拖拽"仅此实例"写纯日期)
    const excludedFull = new Set((ev.skippedDates ?? []).map((s) => s.replace("Z", "")));
    const excludedDay = new Set([...excludedFull].filter((s) => !s.includes("T")));
    for (const override of overrides) if (override.recurrenceId) excludedFull.add(override.recurrenceId);
    if (fixedSeries(ev, from, to, excludedFull, excludedDay, emit)) continue;
    const dtstart = toIcalTime(ev.startsAt, ev.isAllDay);
    const duration = ev.endsAt ? toIcalTime(ev.endsAt, ev.isAllDay).subtractDate(dtstart) : null;
    const iter = startRecurrence(ev.repeats.rule, dtstart);
    if (!iter) continue;
    // Preserve the historical iteration budget for custom rules.
    const daysBehind = Math.ceil((+from - +dtstart.toJSDate()) / 86_400_000);
    const limit = Math.max(10_000, daysBehind + 4_000);
    for (let i = 0; i < limit; i++) {
      // ICAL can reject an imported series after its first valid occurrence
      // (e.g. a date-only event with an hourly rule). Keep all other events visible.
      let next: ICAL.Time | null;
      try { next = iter.next(); } catch { break; }
      if (!next || next.toJSDate() >= to) break;
      const start = next.toString().replace("Z", "");
      if (excludedFull.has(start) || excludedDay.has(start.slice(0, 10))) continue;
      const end = duration ? next.clone() : undefined;
      if (duration) end!.addDuration(duration);
      emit(ev, start, end?.toString().replace("Z", ""));
    }
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}
