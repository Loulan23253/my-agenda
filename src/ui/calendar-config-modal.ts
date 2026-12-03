import { App, Modal, Setting } from "obsidian";
import { t } from "../l10n/strings";
import { isCalendarUrl } from "../kernel/sync-config";

export interface CalendarFields { name: string; url: string; category: string }

/** Calendar connection settings only; this dialog does not fetch or modify events. */
export class CalendarConfigModal extends Modal {
  constructor(app: App, private initial: CalendarFields | undefined, private onSave: (fields: CalendarFields) => Promise<void>, private urlLocked = false) { super(app); }

  onOpen(): void {
    this.modalEl.addClass("ag2-calendar-config");
    this.titleEl.setText(t(this.initial ? "settings.editCalendar" : "settings.addCalendar"));
    const fields = { name: this.initial?.name || "", url: this.initial?.url || "", category: this.initial?.category || "" };
    new Setting(this.contentEl).setName(t("settings.calendarName")).addText(text => text.setValue(fields.name).onChange(value => { fields.name = value; }));
    new Setting(this.contentEl).setName(t("settings.calUrl")).setDesc(t(this.urlLocked ? "settings.linkedCalendarUrl" : "settings.caldavHelp")).addText(text => {
      text.inputEl.readOnly = this.urlLocked;
      text.setValue(fields.url).setPlaceholder("https://calendar.example.com/calendars/personal/").onChange(value => { if (!this.urlLocked) fields.url = value; });
    });
    new Setting(this.contentEl).setName(t("editor.field.category")).addText(text => text.setValue(fields.category).onChange(value => { fields.category = value; }));
    const message = this.contentEl.createDiv({ cls: "ag2-config-message", attr: { role: "status" } });
    let saving = false;
    const actions = new Setting(this.contentEl);
    actions.addButton(button => button.setButtonText(t("editor.cancel")).onClick(() => { if (!saving) this.close(); }));
    actions.addButton(button => button.setButtonText(t("editor.save")).setCta().onClick(async () => {
      if (saving) return;
      if (!fields.name.trim()) { message.setText(t("notice.needCalendarName")); return; }
      if (!isCalendarUrl(fields.url)) { message.setText(t("notice.invalidSyncUrl")); return; }
      saving = true; button.setDisabled(true);
      try {
        await this.onSave({ name: fields.name.trim(), url: fields.url.trim(), category: fields.category.trim() });
        this.close();
      } catch (error) { message.setText(error instanceof Error ? error.message : t("panel.syncError")); }
      finally { saving = false; button.setDisabled(false); }
    }));
  }
}
