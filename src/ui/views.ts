/** 五个视图:日程流(按天)/ 日时间网格 / 周网格 / 月网格 / 统计。 */
import { t, getDateLocale } from "../l10n/strings";
import type { CalendarEvent } from "../model/event";
import { expandOccurrences, hasUsableRecurrence, type Occurrence } from "../core/occurrences";
import { startOfDay, addDays, dateKey, startOfWeek, type WeekStartDay, parseLocal } from "../kernel/dates";
import { categoryColor } from "./palette";
import { renderTimeGrid, renderAllDaySection } from "./time-grid";
const key = dateKey;

export interface ViewDeps {
  matches?: (event: CalendarEvent) => boolean;
  onOpen(occ: Occurrence): void;
  today: Date;
  weekStartDay: WeekStartDay;
  anchor: Date;
  onCreateAt(dateKeyStr: string, startHHMM?: string, endHHMM?: string): void;
  onMove(occ: Occurrence, startsAt: string, endsAt: string): void;
  /** 月视图:把日程拖到目标日期(按天平移,保持时刻)。 */
  onMoveToDay(occ: Occurrence, toDay: Date): void;
  /** 本地未同步的日程数(统计页横幅)。 */
  pendingLocal: number;
}

function hhmm(iso: string): string {
  return iso.includes("T") ? iso.slice(11, 16) : t("panel.allDay");
}

function eventRow(occ: Occurrence, deps: ViewDeps, showDate: boolean, highlight?: string): HTMLElement {
  const row = createDiv({ cls: "ag2-event-row" });
  row.style.borderLeftColor = categoryColor(occ.event.category ?? "");
  row.addEventListener("click", () => deps.onOpen(occ));
  const when = createDiv({ cls: "ag2-event-when" + (showDate ? "" : " ag2-when-timeonly") });
  if (showDate) {
    const d = createSpan({ cls: "ag2-event-date", text: dayShort(parseLocal(occ.start)) });
    when.appendChild(d);
  }
  const time = createSpan({
    cls: "ag2-event-time",
    text: occ.event.isAllDay ? t("panel.allDay") : occ.end ? `${hhmm(occ.start)}–${hhmm(occ.end)}` : hhmm(occ.start),
  });
  when.appendChild(time);
  row.appendChild(when);
  const main = createDiv({ cls: "ag2-event-main" });
  const title = createDiv({ cls: "ag2-event-title" });
  appendHighlighted(title, occ.event.title, highlight ?? "");
  main.appendChild(title);
  if (occ.event.place) {
    const loc = createDiv({ cls: "ag2-event-place" });
    appendHighlighted(loc, occ.event.place, highlight ?? "");
    main.appendChild(loc);
  }
  row.appendChild(main);
  if (occ.event.status && occ.event.status !== "confirmed") {
    const pill = createSpan({
      cls: "ag2-status-pill" + (occ.event.status === "cancelled" ? " is-cancelled" : ""),
      text: occ.event.status === "tentative" ? t("status.tentative") : t("status.cancelled"),
    });
    row.appendChild(pill);
  }
  if (occ.event.category) {
    const cat = createSpan({ cls: "ag2-cat-pill", text: occ.event.category });
    cat.style.color = categoryColor(occ.event.category);
    cat.style.background = colorSoft(occ.event.category);
    row.appendChild(cat);
  }
  return row;
}

function colorSoft(cat: string): string {
  const c = categoryColor(cat);
  const n = parseInt(c.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},0.15)`;
}

function dayShort(d: Date): string {
  const locale = getDateLocale();
  if (locale.toLowerCase().startsWith("zh")) return `${d.getMonth() + 1}月${d.getDate()}日 周${["日", "一", "二", "三", "四", "五", "六"][d.getDay()]}`;
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", weekday: "short", calendar: "gregory" }).format(d);
}

/** ① 日程流:按天分组(今天/明天/日期)。 */
/** 文本高亮:按查询词分段(不区分大小写),命中包 .ag2-mark。 */
function appendHighlighted(el: HTMLElement, text: string, query: string): void {
  const q = query.trim();
  if (!q) {
    el.textContent = text;
    return;
  }
  const lower = text.toLowerCase();
  const ql = q.toLowerCase();
  let i = 0;
  while (i < text.length) {
    const hit = lower.indexOf(ql, i);
    if (hit === -1) {
      el.appendChild(document.createTextNode(text.slice(i)));
      break;
    }
    if (hit > i) el.appendChild(document.createTextNode(text.slice(i, hit)));
    const mark = createSpan({ cls: "ag2-mark", text: text.slice(hit, hit + q.length) });
    el.appendChild(mark);
    i = hit + q.length;
  }
}

/** The relative group caption depends on the clock, never on the selected anchor. */
export function agendaDayLabel(k: string, todayK: string, tomorrowK: string): string {
  return k === todayK ? t("panel.today") : k === tomorrowK ? t("panel.tomorrow") : dayShort(parseLocal(k));
}

export function groupDays(occs: Occurrence[]): Map<string, Occurrence[]> {
  const byDay = new Map<string, Occurrence[]>();
  for (const o of occs) {
    const k = key(parseLocal(o.start));
    const list = byDay.get(k) ?? [];
    list.push(o);
    byDay.set(k, list);
  }
  return byDay;
}

export function renderAgendaStream(container: HTMLElement, events: CalendarEvent[], deps: ViewDeps, today: Date, highlight?: string): void {
  // The list follows navigation; “Today” and “Tomorrow” remain relative to the real local date.
  const from = startOfDay(deps.anchor);
  const occs = expandOccurrences(events, from, addDays(from, 60), true, deps.matches);
  const byDay = groupDays(occs);
  if (byDay.size === 0) {
    container.createDiv({ cls: "ag2-empty", text: t("panel.searchNoResults") });
    return;
  }
  const todayK = key(today), tomorrowK = key(addDays(startOfDay(today), 1));
  for (const [k, list] of [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const group = container.createDiv({ cls: "ag2-daygroup" });
    const header = group.createDiv({ cls: "ag2-dayheader" });
    const label = header.createDiv({ cls: "ag2-daylabel", text: agendaDayLabel(k, todayK, tomorrowK) });
    label.dataset.ag2AgendaDate = k;
    header.createDiv({ cls: "ag2-daycount", text: String(list.length) });
    for (const o of list) group.appendChild(eventRow(o, deps, false, highlight));
  }
}

export interface DayExtras {
  /** 渲染侧栏迷你日历(双月),由面板提供事件圆点数据。 */
  renderMiniCal(side: HTMLElement): void;
}

/** ② 日视图:侧栏迷你日历(双月导航)+ 全天区 + 时间网格。 */
export function renderDayView(container: HTMLElement, events: CalendarEvent[], deps: ViewDeps, extras: DayExtras): void {
  const layout = container.createDiv({ cls: "ag2-daylayout" });
  const main = layout.createDiv({ cls: "ag2-daymain" });
  const side = layout.createDiv({ cls: "ag2-dayside" });
  extras.renderMiniCal(side);
  const from = startOfDay(deps.anchor);
  const occs = expandOccurrences(events, from, addDays(from, 1), "timed-only", deps.matches);
  const grid = main.createDiv({ cls: "ag2-timegrid" });
  renderTimeGrid(grid, occs.filter((o) => !o.event.isAllDay), [deps.anchor], deps, (g) => {
    renderAllDaySection(g, occs.filter((o) => o.event.isAllDay), [deps.anchor], deps);
  });
}


/** ③ 周视图:七列时间网格。 */
export function renderWeekView(container: HTMLElement, events: CalendarEvent[], deps: ViewDeps): void {
  const from = startOfWeek(deps.anchor, deps.weekStartDay);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const occs = expandOccurrences(events, from, addDays(from, 7), "timed-only", deps.matches);
  // 所有定时日程按日裁剪后直接进网格(跨零点片段各画各的等高块,Apple/Ogenda 行为)
  const timed = occs.filter((o) => !o.event.isAllDay);
  const grid = container.createDiv({ cls: "ag2-timegrid" });
  renderTimeGrid(grid, timed, days, deps, (g) => {
    renderAllDaySection(g, occs.filter((o) => o.event.isAllDay), days, deps);
  });
}

/** ⑤ 统计:总览 hero + 分类排行 + 时间形态 + 最忙日子。 */
export function renderStatsView(container: HTMLElement, events: CalendarEvent[], deps: ViewDeps): void {
  if (deps.pendingLocal > 0) {
    // 待同步横幅:本地有未同步改动时,在所有卡片之前置顶提醒
    container.createDiv({ cls: "ag2-stat-warnbanner", text: t("stats.pendingBanner", { n: deps.pendingLocal }) });
  }
  const from = new Date(deps.anchor.getFullYear(), deps.anchor.getMonth(), 1);
  const to = addDays(new Date(deps.anchor.getFullYear(), deps.anchor.getMonth() + 1, 1), 0);
  const occs = expandOccurrences(events, from, to, true, deps.matches);
  const used = new Map<string, CalendarEvent>();
  for (const o of occs) used.set(o.event.id, o.event);
  const evs = [...used.values()];
  const total = evs.length;
  const allday = evs.filter((e) => e.isAllDay).length;
  const timed = total - allday;
  const recurringIds = new Set(evs.filter((e) => e.repeats).map((e) => e.id));
  for (const master of events) {
    const shown = used.get(master.id);
    // The last visible occurrence may be an override with no RRULE of its own.
    // Attribute only that actual override to its owner; do not count hidden UIDs
    // or change which effective event supplies the category / all-day cards.
    if (shown && !recurringIds.has(master.id) && master.recurrenceOverrides?.includes(shown) && hasUsableRecurrence(master)) {
      recurringIds.add(master.id);
    }
  }
  const recurring = recurringIds.size;
  const byCat = new Map<string, number>();
  for (const e of evs) {
    const c = e.category ?? "";
    byCat.set(c, (byCat.get(c) ?? 0) + 1);
  }
  const byDayMap = new Map<string, number>();
  for (const o of occs) {
    const k = key(parseLocal(o.start));
    byDayMap.set(k, (byDayMap.get(k) ?? 0) + 1);
  }
  const busiest = [...byDayMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  void to;

  const card = (title?: string): HTMLElement => {
    const c = container.createDiv({ cls: "ag2-stat-card" });
    if (title) c.createDiv({ cls: "ag2-stat-title", text: title });
    return c;
  };

  const hero = card(t("stats.overview"));
  const heroRow = hero.createDiv({ cls: "ag2-hero" });
  heroRow.createDiv({ cls: "ag2-hero-num", text: String(total) });
  heroRow.createDiv({ cls: "ag2-hero-sub", text: `${t("stats.allday")} ${allday} · ${t("stats.timed")} ${timed} · ${t("stats.recurring")} ${recurring}` });
  const ratio = hero.createDiv({ cls: "ag2-ratio" });
  const segA = ratio.createDiv({ cls: "ag2-ratio-seg" });
  segA.style.width = `${total ? (allday / total) * 100 : 0}%`;
  const segB = ratio.createDiv({ cls: "ag2-ratio-seg" });
  segB.style.width = `${total ? (timed / total) * 100 : 0}%`;

  const catCard = card(t("stats.categoryDist"));
  const catRows = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const catMax = Math.max(1, ...catRows.map(([, n]) => n));
  for (const [name, n] of catRows) {
    const row = catCard.createDiv({ cls: "ag2-bar" });
    row.createDiv({ cls: "ag2-bar-label", text: name || "—" });
    const track = row.createDiv({ cls: "ag2-bar-track" });
    const fill = track.createDiv({ cls: "ag2-bar-fill" });
    fill.style.width = `${(n / catMax) * 100}%`;
    fill.style.background = categoryColor(name);
    row.createDiv({ cls: "ag2-bar-num", text: String(n) });
  }

  const shape = card(t("stats.shape"));
  const bar = (label: string, n: number, color: string) => {
    const row = shape.createDiv({ cls: "ag2-bar" });
    row.createDiv({ cls: "ag2-bar-label", text: label });
    const track = row.createDiv({ cls: "ag2-bar-track" });
    const fill = track.createDiv({ cls: "ag2-bar-fill" });
    fill.style.width = `${n > 0 && total > 0 ? Math.max(3, (n / total) * 100) : 0}%`;
    fill.style.background = color;
    row.createDiv({ cls: "ag2-bar-num", text: String(n) });
  };
  bar(t("stats.allday"), allday, "var(--text-faint)");
  bar(t("stats.timed"), timed, "var(--ag-tint)");
  bar(t("stats.recurring"), recurring, "#af52de");
  bar(t("stats.once"), total - recurring, "#34c759");

  if (busiest.length) {
    const busy = card(t("stats.busiest"));
    const bMax = Math.max(...busiest.map(([, n]) => n));
    for (const [k, n] of busiest) {
      const row = busy.createDiv({ cls: "ag2-bar" });
      row.createDiv({ cls: "ag2-bar-label", text: dayShort(parseLocal(k)) });
      const track = row.createDiv({ cls: "ag2-bar-track" });
      const fill = track.createDiv({ cls: "ag2-bar-fill" });
      fill.style.width = `${(n / bMax) * 100}%`;
      row.createDiv({ cls: "ag2-bar-num", text: String(n) });
    }
  }
}
