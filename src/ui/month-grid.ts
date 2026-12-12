import { getDateLocale, t } from "../l10n/strings";
import type { CalendarEvent } from "../model/event";
import { expandOccurrences, type Occurrence } from "../core/occurrences";
import { addDays, dateKey, startOfWeek, weekdayLabels } from "../kernel/dates";
import { groupDays, type ViewDeps } from "./views";
import { categoryColor } from "./palette";

const DND_TYPE = "application/x-ag2-occ";

// Instances and moved exceptions can share both UID and visible day. Keep the
// original occurrence identity in the in-app payload so a drop never uses a
// blocked slice or an unrelated exception in place of the pill that was grabbed.
function monthDragKey(o: Occurrence): string {
  return JSON.stringify([o.event.id, o.start, o.event.recurrenceId ?? null, o.wholeInstance?.start ?? o.start]);
}


/** Pick the higher-contrast foreground for the calendar's configured sRGB color. */
function monthLabelInk(color: string): string {
  const linear = (at: number): number => {
    const v = parseInt(color.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? "#000" : "#fff";
}

// One grid per panel body. Event listeners are installed once and always consult
// the latest occurrence, even if an edit changed only a note or server identity.
type Pill = { node: HTMLElement; row: Occurrence; title?: string; color?: string };
type Cell = {
  root: HTMLElement; stamp: HTMLElement; number: HTMLElement; mark?: HTMLElement;
  key: string; day: Date; pills: Pill[]; more?: HTMLElement;
};

export class MonthGrid {
  private readonly weekdays: HTMLElement[];
  private readonly cells: Cell[];
  private readonly daysByNode = new WeakMap<EventTarget, Cell>();
  private readonly pillsByNode = new WeakMap<EventTarget, Pill>();
  private layout = "";
  private today = "";
  private selected = "";
  private rows: Occurrence[] = [];
  private deps!: ViewDeps;

  constructor(container: HTMLElement) {
    const head = container.createDiv({ cls: "ag2-monthhead" });
    this.weekdays = Array.from({ length: 7 }, () => head.createDiv({ cls: "ag2-monthdow" }));
    const grid = container.createDiv({ cls: "ag2-monthgrid" });
    const blank = grid.createDiv();
    blank.createDiv({ cls: "ag2-monthstamp" }).createDiv({ cls: "ag2-monthday" });
    this.cells = Array.from({ length: 42 }, (_, i) => {
      const root = i ? grid.appendChild(blank.cloneNode(true) as HTMLElement) : blank;
      const stamp = root.firstElementChild as HTMLElement;
      const number = stamp.firstElementChild as HTMLElement;
      const cell: Cell = { root, stamp, number, key: "", day: new Date(0), pills: [] };
      this.daysByNode.set(root, cell);
      return cell;
    });
    // Six listeners per grid. Follow the event path so clicks on labels, icons or
    // inner elements in a pop-out still resolve to their owning cell or pill.
    grid.addEventListener("click", e => {
      const pill = this.lookup(e, this.pillsByNode);
      if (pill) { e.stopPropagation(); this.deps.onOpen(pill.row); return; }
      const cell = this.lookup(e, this.daysByNode);
      if (!cell) return;
      if (cell.more && e.composedPath().includes(cell.more)) {
        e.stopPropagation();
        cell.root.classList.toggle("ag2-month-open");
        this.labelMore(cell);
      } else this.deps.onCreateAt(cell.key);
    });
    grid.addEventListener("dragstart", e => {
      const pill = this.lookup(e, this.pillsByNode);
      if (!pill) return;
      if (e.dataTransfer) {
        e.dataTransfer.setData(DND_TYPE, monthDragKey(pill.row));
        e.dataTransfer.effectAllowed = "move";
      }
      pill.node.classList.add("is-dragging");
    });
    grid.addEventListener("dragend", e => this.lookup(e, this.pillsByNode)?.node.classList.remove("is-dragging"));
    grid.addEventListener("dragover", e => {
      const cell = this.lookup(e, this.daysByNode);
      if (cell && e.dataTransfer?.types.includes(DND_TYPE)) {
        e.preventDefault();
        cell.root.classList.add("ag2-month-drop");
      }
    });
    grid.addEventListener("dragleave", e => this.lookup(e, this.daysByNode)?.root.classList.remove("ag2-month-drop"));
    grid.addEventListener("drop", e => {
      const cell = this.lookup(e, this.daysByNode);
      if (!cell) return;
      cell.root.classList.remove("ag2-month-drop");
      const key = e.dataTransfer?.getData(DND_TYPE);
      if (!key) return;
      let matches = this.rows.filter(o => monthDragKey(o) === key);
      if (!matches.length) matches = this.rows.filter(o => o.event.id + "|" + o.start === key || o.event.id === key);
      if (matches.length !== 1) return;
      e.preventDefault();
      this.deps.onMoveToDay(matches[0], new Date(cell.day));
    });
  }

  private lookup<T>(event: Event, index: WeakMap<EventTarget, T>): T | undefined {
    for (const node of event.composedPath()) {
      const item = index.get(node);
      if (item) return item;
    }
    return undefined;
  }

  private addPill(cell: Cell, row: Occurrence): Pill {
    const node = cell.root.createDiv({ cls: "ag2-monthpill" + (cell.pills.length >= 3 ? " is-extra" : "") });
    const pill = { node, row };
    cell.pills.push(pill);
    this.pillsByNode.set(node, pill);
    node.draggable = true;
    return pill;
  }

  private updatePills(cell: Cell, rows: Occurrence[]): void {
    const count = rows.length;
    const resized = cell.pills.length !== count;
    while (cell.pills.length > count) cell.pills.pop()!.node.remove();
    for (let i = 0; i < count; i++) {
      const row = rows[i], pill = cell.pills[i] ?? this.addPill(cell, row);
      pill.row = row;
      const { title, category } = row.event;
      if (pill.title !== title) {
        pill.title = title;
        pill.node.title = title;
        pill.node.setText(title);
      }
      const color = categoryColor(category);
      if (pill.color !== color) {
        pill.color = color;
        pill.node.style.setProperty("--pill-c", color);
        pill.node.style.setProperty("--pill-ink", monthLabelInk(color));
      }
    }
    if (resized) {
      cell.root.classList.toggle("ag2-month-overflow", count > 3);
      if (count <= 3) {
        cell.root.classList.remove("ag2-month-open");
        cell.more?.remove();
        cell.more = undefined;
      } else if (!cell.more) {
        cell.more = cell.root.createDiv({ cls: "ag2-monthmore" });
      } else cell.root.appendChild(cell.more);
    }
    if (cell.more) this.labelMore(cell);
  }

  private labelMore(cell: Cell): void {
    const label = cell.root.classList.contains("ag2-month-open") ? t("month.collapse") : "+" + (cell.pills.length - 3);
    if (cell.more && cell.more.textContent !== label) cell.more.setText(label);
  }

  markToday(key: string): void {
    if (key === this.today) return;
    for (const cell of this.cells) cell.root.classList.toggle("is-today", cell.key === key);
    this.today = key;
  }

  update(events: CalendarEvent[], deps: ViewDeps): void {
    const { anchor, weekStartDay } = deps, locale = getDateLocale();
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const start = startOfWeek(first, weekStartDay);
    const end = addDays(start, 42);
    const layout = [locale, weekStartDay, +first, +start, +end].join("|");
    const changed = layout !== this.layout;
    const today = dateKey(deps.today), selected = dateKey(anchor);
    const rows = expandOccurrences(events, start, end, true, deps.matches);
    const days = groupDays(rows);
    this.deps = deps;
    this.rows = rows;
    if (changed) {
      const labels = weekdayLabels(locale);
      this.weekdays.forEach((el, i) => el.setText(labels[(weekStartDay + i) % 7]));
      const month = new Intl.DateTimeFormat(locale, { month: "short" });
      const prev = +addDays(first, -1);
      this.cells.forEach((cell, i) => {
        const day = cell.day = addDays(start, i);
        cell.key = cell.root.dataset.ag2MonthDate = dateKey(day);
        const classes = ["ag2-monthcell"];
        if (day.getDay() === 0 || day.getDay() === 6) classes.push("is-weekend");
        if (day.getMonth() !== anchor.getMonth()) classes.push("is-other");
        if (+day === prev && i % 7 !== 6) classes.push("ag2-month-edge");
        if (day.getDate() === 1 && i > 0 && i % 7 === 0) classes.push("ag2-month-week-edge");
        if (cell.key === today) classes.push("is-today");
        if (cell.pills.length > 3) classes.push("ag2-month-overflow");
        cell.root.className = classes.join(" ");
        if (!i || day.getDate() === 1) {
          if (!cell.mark) cell.stamp.insertBefore(cell.mark = cell.stamp.createSpan({ cls: "ag2-monthmark" }), cell.number);
          cell.mark.setText(month.format(day));
        } else if (cell.mark) { cell.mark.remove(); cell.mark = undefined; }
        cell.number.setText(String(day.getDate()));
      });
    }
    for (const cell of this.cells) {
      if (!changed && this.today !== today) cell.root.classList.toggle("is-today", cell.key === today);
      if (changed || this.selected !== selected) cell.number.classList.toggle("is-selected", cell.key === selected);
      const list = days.get(cell.key);
      if (list || cell.pills.length) this.updatePills(cell, list ?? []);
    }
    this.layout = layout;
    this.selected = selected;
    this.today = today;
  }
}
