import type { CalendarEvent } from "../model/event";

/** One matcher per results build: the strip and views reuse the same record identities. */
export function createSearchMatcher(query: string): ((event: CalendarEvent) => boolean) | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const memo = new WeakMap<CalendarEvent, boolean>();
  return (event) => {
    const cached = memo.get(event);
    if (cached !== undefined) return cached;
    const hit = [event.title, event.place, event.category, event.notes]
      .filter((v): v is string => typeof v === "string" && v.length > 0)
      .join("\n").toLowerCase().includes(q);
    memo.set(event, hit);
    return hit;
  };
}

export function filterBySearch(events: CalendarEvent[], query: string): CalendarEvent[] {
  const match = createSearchMatcher(query);
  return match ? events.filter(match) : events;
}
