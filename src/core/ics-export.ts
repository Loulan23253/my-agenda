import type { CalendarEvent } from "../model/event";
import { timedExdates } from "./recurrence-exdates";
import { normalizeEnd, shiftIsoDays } from "../kernel/dates";

/** 拆 "名字 <邮箱>" / 纯邮箱 / 纯名字。 */
function splitPerson(s: string): { name: string; email: string } {
  const lt = s.indexOf("<");
  if (lt >= 0) {
    const email = s.slice(lt + 1, s.indexOf(">", lt)).trim();
    return { name: s.slice(0, lt).trim(), email };
  }
  const m = /[\w.+-]+@[\w.-]+/.exec(s);
  if (m) return { name: s.replace(m[0], "").trim(), email: m[0] };
  return { name: s.trim(), email: "" };
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

// RFC 5545 §3.1:每个物理行至多 75 个 UTF-8 字节;续行开头的空格也占一个。
// 遍历码点而非 UTF-16 下标,避免切开代理对后在文件编码时丢失原字符。
function fold(line: string): string {
  const parts: string[] = [];
  let start = 0;
  let offset = 0;
  let used = 0;
  for (const ch of line) {
    const cp = ch.codePointAt(0)!;
    const bytes = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (used + bytes > 75) {
      parts.push(line.slice(start, offset));
      start = offset;
      used = 1; // the continuation space in the separator below
    }
    used += bytes;
    offset += ch.length;
  }
  if (!parts.length) return line;
  parts.push(line.slice(start));
  return parts.join("\r\n ");
}

function eventLines(ev: CalendarEvent, dtstamp: string): string[] {
  const lines: string[] = ["BEGIN:VEVENT", `DTSTAMP:${dtstamp}`, `UID:${ev.id}`, `SUMMARY:${icsEscape(ev.title)}`];
  if (ev.recurrenceId) {
    const rid = ev.recurrenceId.replace(/[-:]/g, "");
    lines.push(`RECURRENCE-ID${ev.recurrenceId.includes("T") ? "" : ";VALUE=DATE"}:${rid}`);
  }
  // iCloud 拒绝没有 DTEND 的 PUT(哪怕 RFC 5545 说可省):永远发送 DTEND。
  // 无结束时间 = 与开始相同(定时)/次日(全天,排他语义)。
  if (ev.isAllDay) {
    const start = ev.startsAt.replace(/-/g, "");
    const end = ev.endsAt && ev.endsAt > ev.startsAt ? ev.endsAt.replace(/-/g, "") : shiftIsoDays(ev.startsAt, 1).replace(/-/g, "");
    lines.push(`DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`);
  } else {
    // iCloud 拒收 DTEND <= DTSTART:历史坏数据在此兜底归一化
    let endIso = ev.endsAt ?? ev.startsAt;
    if (endIso <= ev.startsAt) endIso = normalizeEnd(ev.startsAt, endIso);
    const start = ev.startsAt.replace(/[-:]/g, "").slice(0, 15);
    const end = endIso.replace(/[-:]/g, "").slice(0, 15);
    lines.push(`DTSTART:${start}`, `DTEND:${end}`);
  }
  if (ev.place) lines.push(`LOCATION:${icsEscape(ev.place)}`);
  if (ev.notes) lines.push(`DESCRIPTION:${icsEscape(ev.notes)}`);
  if (ev.category) lines.push(`CATEGORIES:${icsEscape(ev.category)}`);
  if (ev.organizer) {
    const { name, email } = splitPerson(ev.organizer);
    if (email) lines.push(`ORGANIZER${name ? `;CN=${icsEscape(name)}` : ""}:mailto:${email}`);
  }
  for (const a of ev.attendees ?? []) {
    const { name, email } = splitPerson(a);
    if (email) lines.push(`ATTENDEE${name ? `;CN=${icsEscape(name)}` : ""}:mailto:${email}`);
  }
  if (ev.url) lines.push(`URL:${icsEscape(ev.url)}`);
  if (ev.status) lines.push(`STATUS:${ev.status.toUpperCase()}`);
  if (ev.repeats) lines.push(`RRULE:${ev.repeats.rule}`);
  // EXDATE must match the DTSTART value type and original clock (not the moved time).
  if (ev.isAllDay) {
    for (const x of ev.skippedDates ?? []) lines.push(`EXDATE;VALUE=DATE:${x.replace(/[-:]/g, "").slice(0, 8)}`);
  } else {
    for (const x of timedExdates(ev)) lines.push(`EXDATE:${x}`);
  }
  for (const m of ev.reminderMinutes ?? []) {
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(ev.title)}`, `TRIGGER:-PT${Math.abs(m)}M`, "END:VALARM");
  }
  lines.push("END:VEVENT");
  return lines;
}

export function buildIcs(events: CalendarEvent[]): string {
  const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//myagenda-v2//CN", "CALSCALE:GREGORIAN"];
  for (const ev of events) {
    if (!ev.id || !ev.startsAt) continue;
    if (!ev.recurrenceId || !ev.recurrenceOverrides?.length) lines.push(...eventLines(ev, dtstamp));
    for (const override of ev.recurrenceOverrides ?? []) {
      lines.push(...eventLines({ ...override, id: ev.id, repeats: undefined, recurrenceOverrides: undefined }, dtstamp));
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
