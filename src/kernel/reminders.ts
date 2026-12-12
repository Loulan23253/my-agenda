import type { CalendarEvent } from "../model/event";
import { expandOccurrences } from "../core/occurrences";
import { parseLocal, toLocalIso as localIso } from "./dates";

export interface DueReminder {
  id: string;
  title: string;
  startIso: string;
  dueIso: string;
}

/** 刚到点的提醒(due ∈ (now-回溯, now]):供轮询触发;过早的绝不提前发,过点太久的不再补发。 */
export function dueReminders(events: CalendarEvent[], now: Date, lookbackMs = 120_000): DueReminder[] {
  const out: DueReminder[] = [];
  const nowMs = now.getTime();
  // 提前量无上限(编辑器任意分钟数),窗口取输入中的最大值,至少 ±2 天
  let maxLeadMin = 2 * 24 * 60;
  const active: CalendarEvent[] = [];
  function inspect(event: CalendarEvent): boolean {
    if (!event.reminderMinutes?.length) return false;
    for (const minutes of event.reminderMinutes) maxLeadMin = Math.max(maxLeadMin, Math.abs(minutes));
    return true;
  }
  for (const event of events) {
    let hasReminder = inspect(event);
    for (const item of event.recurrenceOverrides ?? []) if (inspect(item)) hasReminder = true;
    if (hasReminder && !(event.repeats?.rule && event.status?.toLowerCase() === "cancelled")) active.push(event);
  }
  if (!active.length) return out;
  const windowStart = new Date(nowMs - maxLeadMin * 60_000 - lookbackMs);
  const windowEnd = new Date(nowMs + (maxLeadMin / 60) * 3600_000);
  // 使用完整实例起点计算提醒，不能把跨午夜显示切片的 00:00 当成新事件。
  for (const occ of expandOccurrences(active, windowStart, windowEnd, false)) {
    if (occ.event.status?.toLowerCase() === "cancelled") continue;
    const startMs = parseLocal(occ.start).getTime();
    for (const m of occ.event.reminderMinutes ?? []) {
      const dueMs = startMs - m * 60_000;
      if (dueMs <= nowMs && dueMs > nowMs - lookbackMs) {
        out.push({ id: occ.event.id, title: occ.event.title, startIso: occ.start, dueIso: localIso(new Date(dueMs)) });
      }
    }
  }
  return out.sort((a, b) => (a.dueIso < b.dueIso ? -1 : 1));
}
