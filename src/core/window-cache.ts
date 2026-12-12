import type { CalendarEvent } from "../model/event";
import type { Occurrence } from "./occurrences";

type Mode = boolean | "timed-only";
type Expand = (events: CalendarEvent[], from: Date, to: Date, mode?: Mode, matches?: (event: CalendarEvent) => boolean) => Occurrence[];
type WindowResult = { start: number; end: number; mode: Mode; rows: Occurrence[] };
type Snapshot = { zone: string; stamps: ReturnType<typeof stamp>[]; views: WindowResult[] };

// Rows keep the original event reference, so title, status and category stay live.
// Only fields that change occurrence boundaries or exclusions need snapshots.
function stamp(event: CalendarEvent) {
  return { event, start: event.startsAt, end: event.endsAt, allDay: event.isAllDay,
    rule: event.repeats?.rule, skipped: event.skippedDates?.slice() };
}

function isCurrent(events: CalendarEvent[], stamps: Snapshot["stamps"]): boolean {
  if (events.length !== stamps.length) return false;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i], prev = stamps[i];
    if (ev !== prev.event || ev.startsAt !== prev.start || ev.endsAt !== prev.end ||
        ev.isAllDay !== prev.allDay || ev.repeats?.rule !== prev.rule || ev.recurrenceOverrides?.length ||
        ev.skippedDates?.length !== prev.skipped?.length) return false;
    if (prev.skipped?.some((value, j) => value !== ev.skippedDates?.[j])) return false;
  }
  return true;
}

const copyRow = (row: Occurrence): Occurrence => row.wholeInstance
  ? { ...row, wholeInstance: { ...row.wholeInstance } } : { ...row };

// Bound the retained windows per live list. Search, overrides and moving alarm windows bypass this cache.
export function cachePanels(expand: Expand): Expand {
  const cache = new WeakMap<CalendarEvent[], Snapshot>();
  return (events, from, to, mode = true, matches) => {
    if (matches || !mode || events.length > 5000 || !events.length) return expand(events, from, to, mode, matches);
    let state = cache.get(events);
    if (!state && !events.some(e => e.repeats?.rule)) return expand(events, from, to, mode);
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!state || state.zone !== zone || !isCurrent(events, state.stamps)) {
      if (events.some(ev => ev.recurrenceOverrides?.length)) return expand(events, from, to, mode);
      state = { zone, stamps: events.map(stamp), views: [] };
      cache.set(events, state);
    }
    const start = +from, end = +to;
    const hit = state.views.find(x => x.start === start && x.end === end && x.mode === mode);
    if (hit) return hit.rows.map(copyRow);
    const rows = expand(events, from, to, mode);
    if (rows.length <= 2048) {
      if (state.views.length === 6) state.views.shift();
      state.views.push({ start, end, mode, rows: rows.map(copyRow) });
    }
    return rows;
  };
}
