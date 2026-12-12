/**
 * 自然语言快速添加弹窗:一个大输入框 + 实时解析预览(Apple 式极简)。
 * Enter 或「保存」把解析结果交给 onSave;解析不出非空标题时保存不可用。
 */

import { App, Modal, Notice } from "obsidian";
import { toLocalIso } from "../kernel/dates";
import { t } from "../l10n/strings";
import type { CalendarEvent } from "../model/event";
import { parseQuickAdd, type QuickAddParse } from "../core/nlp-parse";

export interface QuickAddDefaults {
  categories?: string[];
  defaultCategory?: string;
  defaultReminderMinutes?: number;
}

export interface QuickAddOptions {
  onSave: (ev: CalendarEvent) => void | Promise<void>;
  defaults: QuickAddDefaults;
}

export class QuickAddModal extends Modal {
  private readonly opts: QuickAddOptions;
  private session = 0;

  constructor(app: App, opts: QuickAddOptions) {
    super(app);
    this.opts = opts;
  }

  onOpen(): void {
    const session = ++this.session;
    const isOpen = () => this.session === session;
    this.modalEl.addClass("ag2-modal");
    const content = this.contentEl;

    // 顶部大输入框(Apple 式:无边框、加粗、置顶)
    const input = content.createEl("input", { cls: "ag2-f-title", placeholder: t("quickadd.placeholder") });
    input.type = "text";

    // 实时预览:日期 · 时刻/全天 · 时长
    const preview = content.createDiv({ cls: "ag2-quick-preview", text: t("quickadd.hint") });

    const fmtDuration = (min: number): string => (min % 60 === 0 ? `${min / 60}h` : `${min}min`);

    // Quick Add uses wall-clock minutes, not elapsed time across an offset change.
    // Use a neutral coordinate only for calendar arithmetic. Check the resulting
    // local endpoints before writing; never let Date silently choose a later clock.
    const rangeOf = (p: QuickAddParse) => {
      if (!p.startHHMM) return { startsAt: p.dateKey, endsAt: undefined, invalid: undefined };
      const startsAt = `${p.dateKey}T${p.startHHMM}:00`;
      const end = new Date(Date.parse(startsAt + "Z") + (p.durationMin ?? 60) * 60_000);
      const endsAt = Number.isFinite(end.getTime()) ? end.toISOString().split(".")[0] : undefined;
      const exists = (clock: string) => toLocalIso(new Date(clock)) === clock;
      const invalid = !exists(startsAt) ? t("editor.field.start")
        : !endsAt || !exists(endsAt) ? t("editor.field.end") : undefined;
      return { startsAt, endsAt, invalid };
    };
    const buildEvent = (p: QuickAddParse, id: string, { startsAt, endsAt }: ReturnType<typeof rangeOf>): CalendarEvent => {
      return {
        id,
        title: p.title,
        startsAt,
        endsAt,
        isAllDay: !p.startHHMM,
        category: p.category ?? (this.opts.defaults.defaultCategory || undefined),
        place: p.place,
        reminderMinutes:
          this.opts.defaults.defaultReminderMinutes !== undefined && this.opts.defaults.defaultReminderMinutes >= 0
            ? [this.opts.defaults.defaultReminderMinutes]
            : undefined,
      };
    };

    // A literal retry should still mean the same date if midnight passed.
    let last: { text: string; parsed: QuickAddParse; event: CalendarEvent } | undefined;
    // "Today"/"tomorrow" are relative to the instant the draft is previewed.
    // Keep this separate from the last attempted event (its UID/retry semantics).
    let displayed: { text: string; parsed: QuickAddParse | null } | undefined;
    const parseDraft = (text: string): QuickAddParse | null =>
      last?.text === text ? last.parsed : parseQuickAdd(text, new Date());

    // 底部:取消(ghost)/ 保存(primary,仅当能解析出非空标题时可用)
    const footer = content.createDiv({ cls: "ag2-editor-footer" });
    const cancelBtn = footer.createEl("button", { cls: "ag2-btn ag2-btn-ghost", text: t("editor.cancel") });
    cancelBtn.addEventListener("click", () => { if (!saving && isOpen()) this.close(); });
    const saveBtn = footer.createEl("button", { cls: "ag2-btn ag2-btn-primary", text: t("editor.save") });
    saveBtn.disabled = true;

    const feedback = content.createDiv({ cls: "ag2-quick-preview" });
    feedback.setAttribute("role", "status");
    feedback.id = "ag2-quick-status-" + crypto.randomUUID();
    input.setAttribute("aria-describedby", feedback.id);
    const checkClock = (range: ReturnType<typeof rangeOf>) => {
      if (!range.invalid) { input.removeAttribute("aria-invalid"); return true; }
      input.setAttribute("aria-invalid", "true");
      feedback.setText(t("quickadd.invalidClock", { field: range.invalid }));
      saveBtn.disabled = true;
      return false;
    };
    const checkSchedule = (p: QuickAddParse) => {
      if (!p.rejectedScheduleDate && p.rejectedEndOfDayStart) {
        preview.setText("24:00");
        preview.removeAttribute("title");
        input.setAttribute("aria-invalid", "true");
        feedback.setText(t("quickadd.endOfDayStart"));
        saveBtn.disabled = true;
        return false;
      }
      if (!p.rejectedScheduleDate) return true;
      const date = p.rejectedScheduleDate;
      // Don't preview a fallback date, including a different date found later
      // in the title. The raw draft stays available for correction.
      preview.setText(date);
      preview.removeAttribute("title");
      input.setAttribute("aria-invalid", "true");
      feedback.setText(t("quickadd.invalidDate", { date }));
      saveBtn.disabled = true;
      return false;
    };
    let saving = false;
    // One modal represents one new item. A rejection may happen *after* a local
    // write, so retry must not allocate another UID or re-interpret "tomorrow".
    const save = async (): Promise<void> => {
      if (saving || !isOpen()) return;
      const text = input.value;
      const p = displayed?.text === text ? displayed.parsed : parseDraft(text);
      if (!p) return;
      if (!checkSchedule(p)) { input.focus(); return; }
      const range = rangeOf(p);
      if (!checkClock(range)) { input.focus(); return; }
      saving = true;
      saveBtn.disabled = cancelBtn.disabled = input.readOnly = true;
      feedback.setText(t("quickadd.saving"));
      try {
        if (!last || last.text !== text) {
          last = { text, parsed: p, event: buildEvent(p, last?.event.id ?? crypto.randomUUID() + "@myagenda", range) };
        }
        await this.opts.onSave(last.event);
      } catch {
        // Never claim a rollback. The store or a subsequent refresh can fail.
        const msg = t("quickadd.unconfirmed");
        if (isOpen()) {
          saving = false;
          cancelBtn.disabled = input.readOnly = false;
          refresh();
          feedback.setText(msg);
          input.focus();
        } else new Notice(msg);
        return;
      }
      new Notice(t("quickadd.saved", { title: last.event.title }));
      if (isOpen()) this.close();
    };

    const refresh = (): void => {
      if (saving || !isOpen()) return;
      feedback.setText("");
      input.removeAttribute("aria-invalid");
      const text = input.value;
      const p = parseDraft(text);
      displayed = { text, parsed: p };
      if (!p) {
        preview.setText(t("quickadd.hint"));
        preview.removeAttribute("title");
        saveBtn.disabled = true;
        return;
      }
      if (!checkSchedule(p)) return;
      const parts = [p.dateKey, p.allDay ? t("panel.allDay") : (p.startHHMM ?? "")];
      if (!p.allDay && p.durationMin) parts.push(fmtDuration(p.durationMin));
      preview.setText(parts.filter(Boolean).join(" · "));
      preview.setAttribute("title", p.hits.join(" | "));
      saveBtn.disabled = !checkClock(rangeOf(p));
    };

    input.addEventListener("input", refresh);
    input.addEventListener("keydown", (evt: KeyboardEvent) => {
      // isComposing:中文输入法回车确认候选词时不应触发保存
      if (evt.key === "Enter" && !evt.repeat && !evt.isComposing && !saveBtn.disabled) {
        evt.preventDefault();
        void save();
      }
    });
    saveBtn.addEventListener("click", () => void save());

    refresh();
    input.focus();
  }

  onClose(): void {
    ++this.session;
    this.contentEl.empty();
  }
}
