import { App, Modal, Notice } from "obsidian";
import { t, getLang } from "../l10n/strings";
import type { CalendarEvent } from "../model/event";
import type { DiscoveredCalendar } from "../sync/dav";
import { categoryColor } from "./palette";
import { shiftIsoDays, toLocalIso } from "../kernel/dates";

/** 冲突裁决弹窗。 */
export function askConflict(
  app: App,
  info: { title: string; mine: string; theirs: string },
): Promise<"mine" | "theirs" | null> {
  return new Promise((resolve) => {
    let done = false;
    const settle = (v: "mine" | "theirs" | null) => {
      if (done) return;
      done = true;
      resolve(v);
      modal.close();
    };
    const modal = new Modal(app);
    modal.modalEl.addClass("ag2-modal");
    modal.contentEl.createDiv({ cls: "ag2-conflict-title", text: t("conflict.title") });
    modal.contentEl.createDiv({ cls: "ag2-conflict-name", text: info.title });
    const rows = modal.contentEl.createDiv({ cls: "ag2-conflict-rows ag2-conflict-cols" });
    const row = (label: string, meta: string, pick: "mine" | "theirs", tint: string) => {
      const btn = rows.createEl("button", { cls: "ag2-conflict-row" });
      btn.style.setProperty("--col-c", tint);
      btn.createDiv({ cls: "ag2-conflict-label", text: label });
      btn.createDiv({ cls: "ag2-conflict-meta", text: meta });
      btn.addEventListener("click", () => settle(pick));
      return btn;
    };
    const mine = row(t("conflict.mine"), info.mine, "mine", "var(--ag-tint)");
    row(t("conflict.theirs"), info.theirs, "theirs", "var(--text-faint)");
    modal.onClose = () => settle(null);
    modal.open();
    mine.focus();
  });
}

export interface EditResult {
  ev: CalendarEvent;
  deleted: boolean;
}

/** 事件编辑弹窗:新增与编辑共用;删除返回 deleted=true。 */
function addMinutesHHMM(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + minutes;
  const hh = Math.floor(total / 60) % 24;
  return `${String(hh).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** The day/week grid returns normalized HH:MM clocks: its bottom edge (24:00) is 00:00.
 * Keep the calendar date as well as the clock, including a whole-day timed selection. */
function newEditorInterval(day: string, start = "09:00", end = addMinutesHHMM(start, 60)) {
  const endDay = end <= start ? shiftIsoDays(day, 1) : day;
  return { startsAt: `${day}T${start}:00`, endsAt: `${endDay}T${end}:00` };
}

/** Match the precision the controls can show to the durable wall clock. */
function unchangedClock(value: string, original?: string): string | undefined {
  return original && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(original) && value === original.slice(0, 16)
    ? original : undefined;
}

/** Convert a positive wall-clock interval to its exclusive civil end. Do not
 * invent an endpoint for an open-ended or already-invalid timed draft. */
function allDayEnd(start: string, end: string, existing: CalendarEvent | null): string {
  const [day] = end.split("T");
  if (!start || !end) return day;
  const precise = (value: string, original?: string): string =>
    unchangedClock(value, existing?.isAllDay ? undefined : original)
      ?? (value.split("T")[1]?.length === 5 ? value + ":00" : value);
  const s = precise(start, existing?.startsAt), e = precise(end, existing?.endsAt);
  if (e <= s || /^00:00(?::00(?:\.0+)?)?$/.test(e.split("T")[1])) return day;
  // UTC here represents civil dates, not event instants; day length and DST do not apply.
  const d = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(d.getTime())) return day;
  d.setUTCDate(d.getUTCDate() + 1);
  return [String(d.getUTCFullYear()).padStart(4, "0"), String(d.getUTCMonth() + 1).padStart(2, "0"), String(d.getUTCDate()).padStart(2, "0")].join("-");
}

export function presetCategories(): string[] {
  return getLang() === "zh"
    ? ["工作", "个人", "上学", "旅行", "健康", "其他"]
    : ["Work", "Personal", "School", "Travel", "Health", "Other"];
}

export interface EditorDefaults {
  defaultCategory?: string;
  defaultReminderMinutes?: number;
  /** 可选的分类胶囊来源(启用日历的分类);缺省时用内置预设。 */
  categories?: string[];
}

// Read the civil date the user entered. Date-only inputs must not be interpreted as
// UTC midnight and then converted to a device-local day (e.g. Monday -> Sunday).
function civilWeekday(start: string): string | undefined {
  const m = /^(\d{4,})-(\d{2})-(\d{2})(?:T|$)/.exec(start);
  if (!m) return undefined;
  const [y, month, day] = m.slice(1).map(Number);
  const d = new Date(0);
  d.setUTCFullYear(y, month - 1, day);
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return undefined;
  return ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][d.getUTCDay()];
}

const REPEAT_PRESETS: { key: string; labelKey: "repeat.none" | "repeat.daily" | "repeat.weekly" | "repeat.biweekly" | "repeat.monthly" | "repeat.yearly"; rule: (weekday?: string) => string }[] = [
  { key: "none", labelKey: "repeat.none", rule: () => "" },
  { key: "daily", labelKey: "repeat.daily", rule: () => "FREQ=DAILY" },
  { key: "weekly", labelKey: "repeat.weekly", rule: (day) => day ? `FREQ=WEEKLY;BYDAY=${day}` : "" },
  { key: "biweekly", labelKey: "repeat.biweekly", rule: (day) => day ? `FREQ=WEEKLY;INTERVAL=2;BYDAY=${day}` : "" },
  { key: "monthly", labelKey: "repeat.monthly", rule: () => `FREQ=MONTHLY` },
  { key: "yearly", labelKey: "repeat.yearly", rule: () => `FREQ=YEARLY` },
];

/** 同步历史:最近 10 次结果 + 强制全量同步入口。 */
export function openSyncHistory(
  app: App,
  history: { at: string; ok: boolean; msg?: string }[],
  onForceFull: () => void,
): void {
  const modal = new Modal(app);
  modal.modalEl.addClass("ag2-modal");
  const content = modal.contentEl;
  content.createDiv({ cls: "ag2-conflict-title", text: t("sync.history.title") });
  const list = content.createDiv({ cls: "ag2-sync-hist" });
  if (history.length === 0) list.createDiv({ cls: "ag2-empty", text: t("sync.history.empty") });
  for (const h of history) {
    const row = list.createDiv({ cls: "ag2-sync-hist-row" });
    const d = new Date(h.at);
    const time = toLocalIso(d).slice(5, 16).replace("T", " ");
    row.createDiv({ cls: "ag2-sync-hist-status" + (h.ok ? " ok" : " bad"), text: h.ok ? "✓" : "✗" });
    const main = row.createDiv({ cls: "ag2-sync-hist-main" });
    main.createDiv({ cls: "ag2-sync-hist-time", text: time });
    if (h.msg) main.createDiv({ cls: "ag2-sync-hist-msg", text: h.msg });
  }
  const btn = content.createEl("button", { cls: "ag2-btn ag2-btn-cancel", text: t("sync.history.force") });
  btn.addEventListener("click", () => {
    modal.close();
    onForceFull();
  });
  modal.open();
}

/** 日历发现:勾选要导入的日历(已在库中的禁用并标注)。 */
export function openDiscoverModal(
  app: App,
  calendars: DiscoveredCalendar[],
  existingUrls: Set<string>,
  onPick: (picked: DiscoveredCalendar[]) => void,
): void {
  const modal = new Modal(app);
  modal.modalEl.addClass("ag2-modal");
  const content = modal.contentEl;
  content.createDiv({ cls: "ag2-conflict-title", text: t("discover.title") });
  const list = content.createDiv({ cls: "ag2-discover-list" });
  const picked = new Set<string>(calendars.filter((c) => !existingUrls.has(c.url)).map((c) => c.id));
  for (const c of calendars) {
    const exists = existingUrls.has(c.url);
    const row = list.createDiv({ cls: "ag2-discover-row" });
    const cb = row.createEl("input", { type: "checkbox" });
    cb.checked = picked.has(c.id);
    cb.disabled = exists;
    if (exists) row.addClass("is-existing");
    const nameCell = row.createDiv({ cls: "ag2-discover-name", text: c.name || c.id.slice(0, 8) });
    if (c.color) {
      const dot = nameCell.createSpan({ cls: "ag2-discover-dot" });
      dot.setCssStyles({ background: c.color });
    }
    cb.addEventListener("change", () => {
      if (cb.checked) picked.add(c.id);
      else picked.delete(c.id);
    });
  }
  const footer = content.createDiv({ cls: "ag2-editor-footer" });
  const ok = footer.createEl("button", { cls: "ag2-btn ag2-btn-primary", text: t("discover.import", { n: picked.size }) });
  ok.addEventListener("click", () => {
    modal.close();
    onPick(calendars.filter((c) => picked.has(c.id)));
  });
  footer.createEl("button", { cls: "ag2-btn ag2-btn-cancel", text: t("editor.cancel") }).addEventListener("click", () => modal.close());
  modal.open();
}

export function openEventEditor(
  app: App,
  existing: CalendarEvent | null,
  defaultDate: string,
  onSave: (ev: CalendarEvent) => void | Promise<void>,
  onDelete?: (ev: CalendarEvent) => void | Promise<void>,
  defaults: EditorDefaults = {},
  defaultStartHHMM?: string,
  defaultEndHHMM?: string,
): void {
  const modal = new Modal(app);
  modal.modalEl.addClass("ag2-modal", "ag2-event-editor");
  modal.setTitle(t(existing ? "editor.titleEdit" : "editor.titleNew"));
  const content = modal.contentEl;
  const ev: CalendarEvent = existing ?? {
    id: crypto.randomUUID() + "@myagenda",
    title: "",
    ...newEditorInterval(defaultDate, defaultStartHHMM, defaultEndHHMM),
    isAllDay: false,
    category: defaults.defaultCategory || undefined,
    reminderMinutes:
      defaults.defaultReminderMinutes !== undefined && defaults.defaultReminderMinutes >= 0
        ? [defaults.defaultReminderMinutes]
        : undefined,
  };

  // 大标题输入(Apple 式:无边框、加粗、置顶)
  const titleInput = content.createEl("input", { cls: "ag2-f-title", placeholder: t("editor.field.title") });
  titleInput.setAttr("aria-label", t("editor.field.title"));
  titleInput.value = ev.title;

  const addRow = (card: HTMLElement, label: string): HTMLElement => {
    const r = card.createDiv({ cls: "ag2-row" });
    r.createDiv({ cls: "ag2-row-label", text: label });
    return r.createDiv({ cls: "ag2-row-ctrl" });
  };

  // 卡片一:时间
  const cardTime = content.createDiv({ cls: "ag2-card ag2-editor-time" });
  const rowsTime = cardTime.createDiv({ cls: "ag2-card-rows" });

  const alldayCtrl = addRow(rowsTime, t("editor.field.allday"));
  const allday = alldayCtrl.createEl("input", { type: "checkbox", cls: "ag2-switch" });
  allday.setAttr("aria-label", t("editor.field.allday"));
  allday.checked = ev.isAllDay;

  const startCtrl = addRow(rowsTime, t("editor.field.start"));
  const startInput = startCtrl.createEl("input", { type: ev.isAllDay ? "date" : "datetime-local", cls: "ag2-f-dt" });
  startInput.setAttr("aria-label", t("editor.field.start"));
  startInput.required = true;
  startInput.value = ev.isAllDay ? ev.startsAt.slice(0, 10) : ev.startsAt.slice(0, 16);

  const endCtrl = addRow(rowsTime, t("editor.field.end"));
  const endInput = endCtrl.createEl("input", { type: ev.isAllDay ? "date" : "datetime-local", cls: "ag2-f-dt" });
  endInput.setAttr("aria-label", t("editor.field.end"));
  endInput.value = ev.endsAt ? (ev.isAllDay ? ev.endsAt.slice(0, 10) : ev.endsAt.slice(0, 16)) : "";

  let startClock = startInput.value.slice(11) || defaultStartHHMM || "09:00";
  let endClock = endInput.value.slice(11) || defaultEndHHMM || addMinutesHHMM(startClock, 60);
  // DATE ends are exclusive. Remember the projection so a temporary toggle
  // restores the timed end rather than moving it one day later each time.
  let lastSwitch: { fromEnd: string; toStart: string; toEnd: string } | undefined;
  // Only an untouched end proposed by this editor follows later all-day start edits.
  let suggestedDayEnd: string | undefined;
  for (const eventName of ["input", "change"]) endInput.addEventListener(eventName, () => { suggestedDayEnd = undefined; });
  const syncTypes = () => {
    suggestedDayEnd = undefined;
    const start = startInput.value;
    const end = endInput.value;
    let nextStart: string, nextEnd: string;
    if (allday.checked) {
      startClock = start.split("T")[1] || startClock;
      endClock = end.split("T")[1] || endClock;
      nextStart = start.split("T")[0];
      // Do not reinterpret an untouched pre-existing all-day range on a round trip.
      nextEnd = lastSwitch && start === lastSwitch.toStart && end === lastSwitch.toEnd
        ? lastSwitch.fromEnd : allDayEnd(start, end, existing);
    } else {
      nextStart = start ? start + "T" + startClock : "";
      // Keep explicitly edited all-day end dates; unmodified projections go back to
      // the exact timed date shown before switching, even if only the start changed.
      nextEnd = lastSwitch && end === lastSwitch.toEnd
        ? lastSwitch.fromEnd : end ? end + "T" + endClock : "";
    }
    const type = allday.checked ? "date" : "datetime-local";
    startInput.type = type;
    endInput.type = type;
    startInput.value = nextStart;
    endInput.value = nextEnd;
    lastSwitch = { fromEnd: end, toStart: startInput.value, toEnd: endInput.value };
  };
  allday.addEventListener("change", syncTypes);
  // A missing end defaults to one civil day for DATE and one local hour for a timed event.
  startInput.addEventListener("change", () => {
    if (allday.checked) {
      if (endInput.value && endInput.value !== suggestedDayEnd) return;
      // HTML DATE's valueAsDate is UTC midnight. Work entirely in UTC fields;
      // local hours would yield an empty or reversed interval west of UTC.
      const date = startInput.valueAsDate;
      if (date) date.setUTCDate(date.getUTCDate() + 1);
      endInput.valueAsDate = date && Number.isFinite(date.getTime()) ? date : null;
      suggestedDayEnd = endInput.value || undefined;
      return;
    }
    if (endInput.value) return;
    const base = new Date(startInput.value);
    if (Number.isNaN(base.getTime())) return;
    base.setHours(base.getHours() + 1);
    const p2 = (n: number) => String(n).padStart(2, "0");
    endInput.value = `${base.getFullYear()}-${p2(base.getMonth() + 1)}-${p2(base.getDate())}T${p2(base.getHours())}:${p2(base.getMinutes())}`;
  });

  const details = content.createDiv({ cls: "ag2-card ag2-card-rows ag2-editor-details" });
  const repeatCtrl = addRow(details, t("editor.field.repeat"));
  const repeatSel = repeatCtrl.createEl("select", { cls: "ag2-f-sel" });
  repeatSel.setAttr("aria-label", t("editor.field.repeat"));
  const initialWeekday = civilWeekday(ev.startsAt);
  for (const p of REPEAT_PRESETS) repeatSel.createEl("option", { value: p.key, text: t(p.labelKey) });
  repeatSel.createEl("option", { value: "custom", text: t("editor.repeat.custom") });
  const presetOf = (rule?: string): string => {
    if (!rule) return "none";
    const hit = REPEAT_PRESETS.find((x) => x.rule(initialWeekday).toUpperCase() === rule.toUpperCase());
    return hit ? hit.key : "custom";
  };
  repeatSel.value = presetOf(ev.repeats?.rule);
  const repeatInput = repeatCtrl.createEl("input", { cls: "ag2-f-dt", placeholder: "FREQ=WEEKLY" });
  repeatInput.setAttr("aria-label", t("editor.repeat.custom"));
  repeatInput.value = ev.repeats?.rule ?? "";
  repeatInput.style.display = repeatSel.value === "custom" ? "" : "none";
  // Only a weekly preset deliberately picked in this edit follows the draft start.
  // Never infer ownership from RRULE text: an existing or custom BYDAY may look
  // identical to our default but carry a deliberate weekday choice.
  let linkedPreset: typeof REPEAT_PRESETS[number] | undefined;
  let repeatError: HTMLElement | undefined;
  function updateLinkedRule(): void {
    if (linkedPreset) repeatInput.value = linkedPreset.rule(civilWeekday(startInput.value));
    if (repeatError && (!linkedPreset || repeatInput.value)) repeatError.hidden = true;
  }
  for (const eventName of ["input", "change"]) startInput.addEventListener(eventName, updateLinkedRule);
  allday.addEventListener("change", updateLinkedRule);
  repeatSel.addEventListener("change", () => {
    updateLinkedRule(); // Materialize the current default before switching to Custom.
    const key = repeatSel.value;
    const preset = REPEAT_PRESETS.find(p => p.key === key);
    linkedPreset = key === "weekly" || key === "biweekly" ? preset : undefined;
    if (preset) repeatInput.value = preset.rule(civilWeekday(startInput.value));
    repeatInput.style.display = key === "custom" ? "" : "none";
    if (repeatError) repeatError.hidden = true;
  });

  // An existing master with persisted exceptions cannot safely become a
  // standalone event: the reader would then display only its exceptions.
  // Do not rewrite exception-only imports, EXDATEs, or other recurrence edits.
  const protectedSeries = !!existing?.repeats?.rule.trim() && !existing.recurrenceId
    && !!existing.recurrenceOverrides?.length;
  let removeRepeatError: HTMLElement | undefined;
  const clearRemoveRepeatError = (): void => {
    if (!removeRepeatError || removeRepeatError.hidden) return;
    removeRepeatError.hidden = true;
    for (const field of [repeatSel, repeatInput]) {
      if (field.getAttribute("aria-describedby") === removeRepeatError.id) {
        field.removeAttribute("aria-invalid");
        field.removeAttribute("aria-describedby");
      }
    }
  };
  repeatSel.addEventListener("change", clearRemoveRepeatError);
  repeatInput.addEventListener("input", clearRemoveRepeatError);
  const repeatRemovalAllowed = (): boolean => {
    if (!protectedSeries || repeatInput.value.trim()) return true;
    const field = repeatSel.value === "custom" ? repeatInput : repeatSel;
    if (!removeRepeatError) {
      removeRepeatError = repeatCtrl.createDiv({ cls: "ag2-config-message" });
      removeRepeatError.id = "ag2-editor-repeat-" + crypto.randomUUID();
      removeRepeatError.setAttr("role", "alert");
      removeRepeatError.setText(t("editor.repeat.keepExceptions"));
    }
    removeRepeatError.hidden = false;
    field.setAttr("aria-invalid", "true");
    field.setAttr("aria-describedby", removeRepeatError.id);
    field.focus();
    return false;
  };

  const statusCtrl = addRow(details, t("editor.field.status"));
  const statusSel = statusCtrl.createEl("select", { cls: "ag2-f-sel" });
  statusSel.setAttr("aria-label", t("editor.field.status"));
  for (const [v, labelKey] of [
    ["", "status.confirmed"],
    ["tentative", "status.tentative"],
    ["cancelled", "status.cancelled"],
  ] as const) {
    statusSel.createEl("option", { value: v, text: t(labelKey) });
  }
  statusSel.value = ev.status ?? "";

  const remindCtrl = addRow(details, t("editor.field.reminder"));
  const remindInput = remindCtrl.createEl("input", { cls: "ag2-f-dt" });
  remindInput.setAttr("aria-label", t("editor.field.reminder"));
  remindCtrl.addClass("ag2-editor-reminder");
  const hint = remindCtrl.createDiv({ cls: "ag2-editor-hint", text: t("editor.reminderHint") });
  hint.id = "ag2-reminder-" + crypto.randomUUID();
  remindInput.setAttr("aria-describedby", hint.id);
  const initialReminders = (ev.reminderMinutes ?? []).join(", ");
  remindInput.value = initialReminders;
  let reminderError: HTMLElement | undefined;
  remindInput.addEventListener("input", () => {
    if (!reminderError || reminderError.hidden) return;
    reminderError.hidden = true;
    remindInput.removeAttribute("aria-invalid");
    remindInput.setAttr("aria-describedby", hint.id);
  });
  // Accept commas from either keyboard. Preserve the existing empty-slot behavior.
  // Never partially commit a nonempty malformed token or rewrite untouched historical values.
  const readReminders = (): number[] | undefined | null => {
    if (existing && remindInput.value === initialReminders) return ev.reminderMinutes;
    const minutes: number[] = [];
    for (const part of remindInput.value.split(/[,，]/)) {
      const token = part.trim();
      if (!token) continue;
      const n = Number(token);
      if (!/^[+-]?[0-9]+$/.test(token) || !Number.isSafeInteger(n)) {
        if (!reminderError) {
          reminderError = remindCtrl.createDiv({ cls: "ag2-config-message", text: t("editor.invalidReminder") });
          reminderError.id = hint.id + "-error";
          reminderError.setAttr("role", "alert");
        }
        reminderError.hidden = false;
        remindInput.setAttr("aria-invalid", "true");
        remindInput.setAttr("aria-describedby", hint.id + " " + reminderError.id);
        remindInput.focus();
        return null;
      }
      minutes.push(n);
    }
    return minutes.length ? minutes : undefined;
  };

  // 卡片二:分类(预设胶囊单选)
  const catRow = addRow(details, t("editor.field.category"));
  const catChips = catRow.createDiv({ cls: "ag2-chips" });
  let catValue = ev.category ?? "";
  const renderChips = (): void => {
    catChips.empty();
    for (const c of defaults.categories?.length ? defaults.categories : presetCategories()) {
      const chip = catChips.createEl("button", { cls: "ag2-chipbtn" + (catValue === c ? " is-on" : ""), text: c });
      chip.style.setProperty("--category-color", categoryColor(c));
      chip.setAttr("aria-pressed", String(catValue === c));
      chip.addEventListener("click", () => {
        catValue = catValue === c ? "" : c;
        renderChips();
      });
    }
  };
  renderChips();

  // 卡片三:地点
  const placeCtrl = addRow(details, t("editor.field.place"));
  const placeInput = placeCtrl.createEl("input", { cls: "ag2-f-dt ag2-f-wide" });
  placeInput.setAttr("aria-label", t("editor.field.place"));
  placeInput.value = ev.place ?? "";

  // 卡片四:备注
  const noteCtrl = addRow(details, t("editor.field.notes"));
  // 备注用 contenteditable 纯文本块:高度天然随内容,不受主题对 textarea 的高度规则影响
  const notesInput = noteCtrl.createDiv({ cls: "ag2-f-note ag2-f-note-ed" });
  notesInput.setAttr("contenteditable", "plaintext-only");
  notesInput.setAttr("role", "textbox");
  notesInput.setAttr("aria-label", t("editor.field.notes"));
  notesInput.setAttr("aria-multiline", "true");
  notesInput.setText(ev.notes ?? "");
  notesInput.toggleClass("is-empty", !(ev.notes ?? "").trim());
  notesInput.addEventListener("input", () => {
    notesInput.toggleClass("is-empty", !(notesInput.textContent || "").trim());
  });
  // The controls only display minutes. Keep an existing event’s full wall clock
  // when its displayed value is unchanged: recurrence exceptions match exact seconds.
  const readTimedClock = (value: string, original?: string): string =>
    unchangedClock(value, existing && !existing.isAllDay ? original : undefined) ?? toLocalIso(new Date(value));
  const initialForm = [startInput.value, endInput.value, allday.checked] as const;
  const originalRangeUntouched = (): boolean => !!existing && startInput.value === initialForm[0]
    && endInput.value === initialForm[1] && allday.checked === initialForm[2];
  const readRange = (): Pick<CalendarEvent, "startsAt" | "endsAt" | "isAllDay"> => {
    // A legacy timestamp may not fit these HTML controls. If its whole range
    // was left alone, do not replace it with an empty/fallback date on a title edit.
    if (!startInput.value && existing?.startsAt && originalRangeUntouched())
      return {startsAt: existing.startsAt, endsAt: existing.endsAt, isAllDay: existing.isAllDay};
    const s = allday.checked
      ? startInput.value
      : startInput.value
        ? readTimedClock(startInput.value, ev.startsAt)
        : ev.startsAt;
    const e2 = allday.checked ? endInput.value : endInput.value ? readTimedClock(endInput.value, ev.endsAt) : "";
    return { startsAt: s, endsAt: e2 || undefined, isAllDay: allday.checked };
  };
  const readBack = (range: ReturnType<typeof readRange>, reminderMinutes: number[] | undefined): CalendarEvent => {
    return {
      ...ev,
      ...range,
      title: titleInput.value.trim() || "—",
      category: catValue || undefined,
      place: placeInput.value.trim() || undefined,
      notes: (notesInput.innerText || "").trim() || undefined,
      reminderMinutes,
      repeats: ev.repeats && repeatInput.value === ev.repeats.rule
        ? ev.repeats : repeatInput.value.trim() ? { rule: repeatInput.value.trim().toUpperCase() } : undefined,
      status: statusSel.value || undefined,
    };
  };

  // datetime-local accepts wall times that do not exist on this device. JS Date would
  // silently advance a skipped hour and can even reverse an otherwise ordered selection.
  const gridDraft = !existing && defaultStartHHMM !== undefined;
  const rangeError = content.createDiv({ cls: "ag2-config-message" });
  rangeError.id = "ag2-editor-range-" + crypto.randomUUID();
  rangeError.hidden = true;
  rangeError.setAttr("role", "alert");
  const clearRangeError = () => {
    rangeError.hidden = true;
    rangeError.textContent = "";
    for (const field of [startInput, endInput]) {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    }
  };
  for (const eventName of ["input", "change"]) {
    startInput.addEventListener(eventName, clearRangeError);
    endInput.addEventListener(eventName, clearRangeError);
  }
  allday.addEventListener("change", clearRangeError);
  const markRangeError = (field: HTMLInputElement, message: string): false => {
    rangeError.textContent = message;
    rangeError.hidden = false;
    field.setAttr("aria-invalid", "true");
    field.setAttr("aria-describedby", rangeError.id);
    field.focus();
    return false;
  };
  const localClocksValid = (): boolean => {
    if (allday.checked) return true;
    for (const [field, label] of [[startInput, "editor.field.start"], [endInput, "editor.field.end"]] as const) {
      const value = field.value;
      if (!value && field === endInput) continue; // The model permits events without an end.
      // An existing event may legitimately carry a clock from another zone.
      // Only validate endpoints this edit supplies; never reinterpret their origin.
      if (existing && !existing.isAllDay && value === initialForm[field === startInput ? 0 : 1]) continue;
      const parsed = new Date(value);
      const civil = new Date(0);
      civil.setUTCFullYear(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
      civil.setUTCHours(parsed.getHours(), parsed.getMinutes(), parsed.getSeconds(), parsed.getMilliseconds());
      // HTML represents datetime-local's civil fields in valueAsNumber without DST.
      // Normalization across a skipped hour (or skipped date) changes this number.
      if (Number.isFinite(civil.getTime()) && civil.getTime() === field.valueAsNumber) continue;
      return markRangeError(field, t("editor.invalidGridClock", { field: t(label) }));
    }
    return true;
  };
  const inputClocksValid = (): boolean => {
    clearRangeError();
    if ((!startInput.value || Number.isNaN(startInput.valueAsNumber))
      && !(existing?.startsAt && originalRangeUntouched()))
      return markRangeError(startInput, t("editor.startRequired"));
    // Keep the established grid validation priority. In the ordinary editor keep
    // dot.13's more specific reversed-range/hidden-seconds guidance first.
    return !gridDraft || localClocksValid();
  };
  // Validation belongs at the edit boundary, not in storage: older/imported
  // records must not be silently migrated or become uneditable for title-only edits.
  const rangeOrderValid = ({startsAt, endsAt}: ReturnType<typeof readRange>): boolean => {
    if (!endsAt || !startsAt || originalRangeUntouched()) return true;
    // DATE and datetime-local valueAsNumber compare *civil* values, unaffected
    // by DST. Check the actual persisted clocks too: unchanged controls retain
    // hidden seconds, and constructing a Date for a DST gap can advance it.
    const civilParts = (v: string): [number, string] => {
      const i = v.indexOf("-");
      return [Number(v.slice(0, i)), v.slice(i + 1)];
    };
    const [sy, s] = civilParts(startsAt), [ey, e] = civilParts(endsAt);
    if (!(endInput.valueAsNumber < startInput.valueAsNumber || ey < sy || (ey === sy && e < s))) return true;
    const sameShownMinute = !allday.checked && endInput.value === startInput.value;
    return markRangeError(endInput, t(sameShownMinute ? "editor.reversedRangeSeconds" : "editor.reversedRange"));
  };
  // One submission per open editor. A rejected callback can follow a successful
  // note write; never promise rollback or mint a different UID on manual retry.
  let saving = false, closed = false;
  modal.onClose = () => { closed = true; };
  const feedback = content.createDiv({ cls: "ag2-config-message ag2-editor-save-feedback" });
  feedback.hidden = true;
  feedback.setAttr("role", "alert");
  const footer = content.createDiv({ cls: "ag2-editor-footer" });
  footer.createEl("button", { cls: "ag2-btn ag2-btn-ghost", text: t("editor.cancel") }).addEventListener("click", () => { if (!saving && !closed) modal.close(); });
  if (existing && onDelete) {
    footer
      .createEl("button", { cls: "ag2-btn ag2-btn-ghost ag2-danger", text: t("editor.delete") })
      .addEventListener("click", () => {
        void (async () => {
          if (saving || closed) return;
          // 删除会同步到服务器,必须显式确认(原 Notice 提示形同虚设)
          const ok = await askChoice(app, t("editor.confirmDelete"), [
            { value: "yes", label: t("editor.delete") },
          ]);
          if (ok !== "yes" || saving || closed) return;
          await onDelete(existing);
          modal.close();
        })();
      });
  }
  const saveBtn = footer.createEl("button", { cls: "ag2-btn ag2-btn-primary", text: t("editor.save") });
  saveBtn.addEventListener("click", () => {
    void (async () => {
      if (saving || closed || !inputClocksValid()) return;
      updateLinkedRule(); // Save uses the visible date, even with a pending change event.
      if (linkedPreset && !repeatInput.value) {
        repeatError ??= repeatCtrl.createDiv({ cls: "ag2-config-message" });
        repeatError.setAttr("role", "alert");
        repeatError.setText(t("editor.repeat.startRequired"));
        repeatError.hidden = false;
        startInput.focus();
        return;
      }
      const range = readRange();
      if (!rangeOrderValid(range) || (!gridDraft && !localClocksValid())) return;
      if (!repeatRemovalAllowed()) return;
      const reminderMinutes = readReminders();
      if (reminderMinutes === null) return;
      saving = true; // Synchronous guard: also rejects already-queued or synthetic clicks.
      const controls = Array.from(content.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(
        "input:enabled, select:enabled, button:enabled",
      ));
      for (const control of controls) control.disabled = true;
      notesInput.setAttr("contenteditable", "false");
      content.setAttr("aria-busy", "true");
      feedback.hidden = true;
      saveBtn.setText(t("editor.saving"));
      try {
        await onSave(readBack(range, reminderMinutes));
      } catch {
        const msg = t("editor.saveUnconfirmed");
        if (closed) { new Notice(msg); return; }
        saving = false;
        for (const control of controls) control.disabled = false;
        notesInput.setAttr("contenteditable", "plaintext-only");
        content.removeAttribute("aria-busy");
        saveBtn.setText(t("editor.save"));
        feedback.hidden = false;
        feedback.setText(msg);
        saveBtn.focus();
        return;
      }
      if (!closed) { closed = true; modal.close(); }
    })();
  });
  modal.open();
  titleInput.focus();
}

export function askChoice(app: App, title: string, options: { label: string; value: string }[]): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const settle = (v: string | null) => {
      if (done) return;
      done = true;
      resolve(v);
      modal.close();
    };
    const modal = new Modal(app);
    modal.modalEl.addClass("ag2-modal");
    modal.contentEl.createDiv({ cls: "ag2-conflict-title", text: title });
    const rows = modal.contentEl.createDiv({ cls: "ag2-conflict-rows" });
    for (const opt of options) {
      const btn = rows.createEl("button", { cls: "ag2-conflict-row ag2-choice", text: opt.label });
      btn.addEventListener("click", () => settle(opt.value));
    }
    modal.onClose = () => settle(null);
    modal.open();
  });
}
