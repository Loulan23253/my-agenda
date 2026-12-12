import { ItemView, WorkspaceLeaf, setIcon } from "obsidian";
import { t, getDateLocale, getLang } from "../l10n/strings";
import type { CalendarEvent } from "../model/event";
import type { Settings } from "../kernel/settings";
import { syncConfigurationIssue } from "../kernel/sync-config";
import { createSearchMatcher } from "./search";
import { renderDateStrip } from "./date-strip";
import { MonthGrid } from "./month-grid";
import { agendaDayLabel, renderAgendaStream, renderDayView, renderWeekView, renderStatsView } from "./views";
import { isAtToday, shiftAnchor, formatTitle, addDays, startOfDay, dateKey, parseLocal, startOfWeek } from "../kernel/dates";
import { categoryColor } from "./palette";
import { renderMiniCal } from "./mini-cal";
import type { WeekStartDay } from "../kernel/dates";
import { expandOccurrences, type Occurrence } from "../core/occurrences";
import { askChoice } from "./modals";
const pad = (n: number) => String(n).padStart(2, "0");

export const PANEL_VIEW_TYPE = "myagenda-v2-panel";
export type SyncStatus = "idle" | "busy" | "ok" | "fail";

export interface PanelContext {
  loadEvents(): CalendarEvent[] | Promise<CalendarEvent[]>;
  settings(): Settings;
  syncNow(): void | Promise<void>;
  syncStatus(): SyncStatus;
  /** 保存单条(新建/编辑整条);列表里多条一起保存(重复实例拆分)。 */
  saveEvents(events: CalendarEvent[]): void | Promise<void>;
  /** 打开编辑器:existing=null 为新建;defaultStartHHMM 提供默认开始时刻(HH:MM)。 */
  openEditor(existing: CalendarEvent | null, defaultDate: string, defaultStartHHMM?: string, defaultEndHHMM?: string, afterSave?: (ev: CalendarEvent) => Promise<void>): void;
  /** 本地未同步日程数。 */
  pendingLocal(): number;
  /** 视图内拖拽移动日程块后的结果回传(ISO 字符串)。 */
  onMove(occ: Occurrence, startsAt: string, endsAt: string): void;
  /** 月视图:把日程拖放到目标日期。 */
  onMoveToDay(occ: Occurrence, toDay: Date): void;
  provider(): string;
  today(): Date;
}

type Tab = "agenda" | "day" | "week" | "month" | "stats";

export class AgendaPanelView extends ItemView {
  private tab: Tab = "agenda";
  private anchor: Date;
  private searchQuery = "";
  private searchFocused = false;
  private hiddenCats = new Set<string>();
  // A fresh render, edit or close supersedes any pending local read.
  private resultsRequest: object | null = null;
  private closed = false;
  private nowTimer: number | null = null;
  private clockDate: string | null = null;
  private tickDayProgress: (() => void) | null = null;
  private month?: {
    results: HTMLElement; body: HTMLElement; grid?: MonthGrid; locale: string;
    filter?: { bar: HTMLElement; key: string };
    refresh: () => void;
  };
  private searchDebounce: number | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly ctx: PanelContext,
  ) {
    super(leaf);
    this.anchor = this.today();
  }

  private today(): Date {
    return this.ctx.today();
  }
  private weekStartDay(): WeekStartDay {
    return this.ctx.settings().weekStart;
  }

  getViewType(): string {
    return PANEL_VIEW_TYPE;
  }
  getDisplayText(): string {
    return t("panel.title");
  }
  getIcon(): string {
    return "calendar-days";
  }

  async onOpen(): Promise<void> {
    this.closed = false;
    await this.render();
    // One clock tick for both the grid marker and the current Day's progress.
    if (!this.closed && this.nowTimer === null) {
      const timer = window.setInterval(() => {
        if (this.closed || this.nowTimer !== timer || !this.contentEl.isConnected || this.tab === "stats") return;
        const now = this.today();
        this.refreshIndicators(now);
        if (this.tab === "day" || this.tab === "week") this.repositionNowLine(now);
        if (this.tab === "day") this.tickDayProgress?.();
      }, 30_000);
      this.nowTimer = timer;
    }
  }
  async onClose(): Promise<void> {
    this.closed = true;
    this.month = undefined;
    this.tickDayProgress = null;
    this.resultsRequest = null;
    if (this.nowTimer !== null) {
      window.clearInterval(this.nowTimer);
      this.nowTimer = null;
    }
    this.cancelSearchDebounce();
    await super.onClose();
  }

  private cancelSearchDebounce(): void {
    if (this.searchDebounce !== null) window.clearTimeout(this.searchDebounce);
    this.searchDebounce = null;
  }

  /** Update clock decorations in place. Never navigate, refetch or replace active controls at midnight. */
  private refreshIndicators(now: Date): void {
    const today = dateKey(now);
    if (today === this.clockDate) return;
    const root = this.contentEl;
    const mark = (selector: string, key: string) => {
      let visible = false;
      for (const node of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
        const current = node.dataset[key] === today;
        node.classList.toggle("is-today", current);
        if (current) visible = true;
      }
      return visible;
    };
    this.clockDate = today;
    if (this.tab === "month") {
      this.month?.grid?.markToday(today);
      return;
    }
    mark(this.tab === "day" ? "[data-ag2-date]" : ".ag2-strip-num[data-ag2-date]", "ag2Date");
    const onToday = dateKey(this.anchor) === today;
    if (this.tab === "agenda" || this.tab === "day") {
      const title = root.querySelector<HTMLElement>(".ag2-largetitle");
      const caption = onToday ? t("panel.today") : formatTitle(this.tab, this.anchor, getDateLocale());
      if (title && title.textContent !== caption) title.setText(caption);
    }
    if (this.tab === "agenda") {
      const tomorrow = dateKey(addDays(startOfDay(now), 1));
      for (const label of Array.from(root.querySelectorAll<HTMLElement>(".ag2-daylabel[data-ag2-agenda-date]"))) {
        const value = agendaDayLabel(label.dataset.ag2AgendaDate!, today, tomorrow);
        if (label.textContent !== value) label.setText(value);
      }
      return;
    }
    const grid = root.querySelector(this.tab === "day" ? ".ag2-daymain .ag2-timegrid" : ".ag2-timegrid");
    if (!grid) return;
    const visible = this.tab === "week" ? mark(".ag2-timegrid [data-ag2-week-date]", "ag2WeekDate") : onToday;
    if (this.tab === "day") grid.querySelector(".ag2-grid-colhead")?.classList.toggle("is-today", onToday);
    const wrap = grid.querySelector<HTMLElement>(".ag2-grid-body > .ag2-grid-cols");
    const line = wrap?.querySelector(".ag2-nowline");
    if (!visible) line?.remove();
    else if (!line) wrap?.createDiv({ cls: "ag2-nowline" });
  }

  /** 把"现在"红线/红点位置刷新到当前分钟(窗口固定 0–24)。 */
  private repositionNowLine(now = new Date()): void {
    // 精确到秒:过渡动画下每 30 秒的红线滑动是连续可感的
    const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    const top = (nowMin / (24 * 60)) * 100 + "%";
    for (const line of Array.from(this.contentEl.querySelectorAll<HTMLElement>(".ag2-nowline"))) {
      line.style.top = top;
    }
  }
  rerender(): void {
    void this.render();
  }

  /** 点击日程:重复事件先问编辑范围;普通事件直接编辑。 */
  private async openOccurrenceEditor(occ: Occurrence): Promise<void> {
    const master = occ.event;
    if (!master.repeats?.rule) {
      this.ctx.openEditor(master, dateKey(parseLocal(occ.start)));
      return;
    }
    const pick = await askChoice(this.app, t("recurrence.choice"), [
      { label: t("recurrence.series"), value: "series" },
      { label: t("recurrence.single"), value: "single" },
    ]);
    if (pick === "series") {
      this.ctx.openEditor(master, dateKey(parseLocal(occ.start)));
      return;
    }
    if (pick === "single") {
      // 与主系列共用 UID，以 RECURRENCE-ID 保存单次修改；一次保存即可更新主系列。
      const interval = occ.wholeInstance ?? occ;
      const override: CalendarEvent = {
        ...master,
        recurrenceId: interval.start,
        repeats: undefined,
        recurrenceOverrides: undefined,
        skippedDates: undefined,
        startsAt: interval.start,
        endsAt: interval.end,
      };
      this.ctx.openEditor(override, dateKey(parseLocal(interval.start)));
    }
  }

  /** 箭头步进粒度跟随当前视图:日/日程 ±1 天,周 ±1 周,月/统计 ±1 月。 */
  private shiftAnchor(dir: 1 | -1): void {
    this.anchor = shiftAnchor(this.tab, this.anchor, dir, this.weekStartDay());
  }

  /** 搜索输入时只重建结果区(strip/筛选/视图),头部与搜索行保持不动。 */
  private async renderResultsOnly(): Promise<void> {
    // strip 被移出 results 挂在 contentEl 下(视觉置顶),重渲染时必须手动清掉,否则逐次累积
    this.contentEl.querySelectorAll(".ag2-strip-host").forEach((el) => el.remove());
    const results = this.contentEl.querySelector<HTMLElement>(".ag2-results");
    if (!results || (this.tab === "month" && !this.month)) return void this.render();
    if (this.month?.results !== results) results.empty();
    await this.buildResults(results);
  }

  private async buildResults(results: HTMLElement): Promise<void> {
    const request = {};
    this.resultsRequest = request;
    this.tickDayProgress = null;
    const month = this.month?.results === results ? this.month : undefined;
    const body = month?.body ?? results.createDiv({ cls: "ag2-body" });

    try {
      const source = this.ctx.loadEvents();
      // Keep the grid mounted for a synchronous snapshot. Never leave obsolete
      // appointments interactive while waiting on a disk read.
      if (month && (!month.grid || !Array.isArray(source))) body.remove();
      const all = month && Array.isArray(source) ? source : await source;
      if (request !== this.resultsRequest) return;
      // 今日进度:日视图顶部显示"已过 x/全部 n"(完整时间戳比较:全天/跨零点事件不算已过)
      const dayNow = this.tab === "day" ? this.today() : null;
      if (dayNow && dateKey(this.anchor) === dateKey(dayNow)) {
        const from = startOfDay(dayNow);
        const todays = expandOccurrences(all, from, addDays(from, 1));
        if (todays.length > 0) {
          // Retain just the unfiltered end instants; don't reread notes or rebuild
          // the grid when time passes, including when several events end together.
          const ends = todays.map((o) => {
            const at = parseLocal(o.end ?? o.start);
            // Like an explicit exclusive DATE end, an omitted all-day end lasts
            // until the next local civil day, even on a short or long DST day.
            if (o.end === undefined && o.event.isAllDay && /^\d{4}-\d{2}-\d{2}$/.test(o.start)) {
              const [y, m, d] = o.start.split("-").map(Number);
              if (at.getFullYear() === y && at.getMonth() === m - 1 && at.getDate() === d) {
                return new Date(y, m - 1, d + 1).getTime();
              }
            }
            return at.getTime();
          });
          const key = dateKey(dayNow);
          const bar = results.createDiv({ cls: "ag2-todayprogress" });
          const fill = bar.createDiv({ cls: "ag2-todayprogress-fill" });
          const label = bar.createDiv({ cls: "ag2-todayprogress-label" });
          let previous = -1;
          const paint = (now: number) => {
            let passed = 0;
            for (const end of ends) if (end <= now) passed++;
            if (previous === passed) return;
            previous = passed;
            fill.style.width = `${Math.round((passed / ends.length) * 100)}%`;
            label.textContent = `${passed}/${ends.length}`;
          };
          paint(dayNow.getTime());
          this.tickDayProgress = () => {
            if (request !== this.resultsRequest || !bar.isConnected || !this.contentEl.contains(bar)) return;
            const now = this.today();
            if (dateKey(now) !== key) {
              bar.remove(); // The open date is no longer today; don't navigate automatically.
              this.tickDayProgress = null;
            } else paint(now.getTime());
          };
        }
      }
      const matches = createSearchMatcher(this.searchQuery);
      const events = matches ? all.filter((e) => matches(e) || e.recurrenceOverrides?.some(matches)) : all;
      const wsd = this.weekStartDay();
      const stripWeekStart = startOfWeek(this.anchor, wsd);
      // One clock snapshot for the strip and the Week grid or Agenda captions.
      const viewNow = this.tab === "week" || this.tab === "agenda" ? this.today() : null;
      if (this.tab !== "month") {
      const stripOccs = expandOccurrences(events, stripWeekStart, addDays(stripWeekStart, 7), true, matches);
      const stripRow = results.createDiv({ cls: "ag2-strip-host" });
      renderDateStrip(stripRow, {
        anchor: this.anchor,
        today: viewNow ?? this.today(),
        weekStartDay: wsd,
        eventDays: new Set(stripOccs.map((o) => dateKey(parseLocal(o.start)))),
        onSelect: (day) => {
          this.anchor = day;
          if (this.tab !== "day" && this.tab !== "agenda") this.tab = "day";
          void this.render();
        },
      });
      this.contentEl.insertBefore(stripRow, this.contentEl.querySelector(".ag2-search") ?? results);
      }

      // 分类筛选:只展示"启用日历"的分类(按日历顺序);未配置分类的日历不产生胶囊
      const categories = new Set<string>();
      for (const c of this.ctx.settings().calendars ?? []) {
        if (c.enabled && c.category.trim()) categories.add(c.category.trim());
      }
      const configured = categories.size > 0;
      if (!configured) {
        // Search narrows events, never the available filter controls.
        for (const e of all) if (e.category?.trim()) categories.add(e.category.trim());
      }
      const cats = [...categories];
      if (!configured) cats.sort((a, b) => a.localeCompare(b));
      for (const c of this.hiddenCats) if (!categories.has(c)) this.hiddenCats.delete(c);
      // 分类筛选:隐藏选中分类;无分类事件不参与筛选,始终显示
      const shown =
        cats.length >= 2 && this.hiddenCats.size > 0
          ? events.filter((e) => {
              const cat = (e.category ?? "").trim();
              return cat === "" || !this.hiddenCats.has(cat);
            })
          : events;

      const key = month && cats.length >= 2
        ? JSON.stringify(cats.map(c => [c, this.hiddenCats.has(c), categoryColor(c)])) : "";
      if (month?.filter && month.filter.key !== key) {
        month.filter.bar.remove();
        month.filter = undefined;
      }
      if (cats.length >= 2 && !month?.filter) {
        const bar = results.createDiv({ cls: "ag2-filter" });
        const chip = (label: string, off: boolean, onClick: () => void) => {
          const el = bar.createDiv({ cls: "ag2-chip" + (off ? " off" : ""), text: label });
          el.addEventListener("click", onClick);
          return el;
        };
        chip(t("panel.filterAll"), this.hiddenCats.size === 0, () => {
          this.hiddenCats.clear();
          void this.render();
        });
        for (const c of cats) {
          const filter = chip(c, this.hiddenCats.has(c), () => {
            if (this.hiddenCats.has(c)) this.hiddenCats.delete(c);
            else this.hiddenCats.add(c);
            void this.render();
          });
          if (this.tab === "month") filter.style.setProperty("--ag-category", categoryColor(c));
        }
        results.insertBefore(bar, body.parentElement === results ? body : null);
        if (month) month.filter = { bar, key };
      }

      const deps = {
        matches,
        onOpen: (occ: Occurrence) => void this.openOccurrenceEditor(occ),
        today: viewNow ?? this.today(),
        weekStartDay: this.weekStartDay(),
        anchor: this.anchor,
        onCreateAt: (dateKeyStr: string, startHHMM?: string, endHHMM?: string) => this.ctx.openEditor(null, dateKeyStr, startHHMM, endHHMM),
        onMove: (occ: Occurrence, startsAt: string, endsAt: string) => this.ctx.onMove(occ, startsAt, endsAt),
        onMoveToDay: (occ: Occurrence, toDay: Date) => this.ctx.onMoveToDay(occ, toDay),
        pendingLocal: this.tab === "stats" ? this.ctx.pendingLocal() : 0,
        onSelectDate: (day: Date) => {
          this.anchor = day;
          this.tab = "day";
          void this.render();
        },
        onShiftMonth: (dir: 1 | -1) => {
          this.anchor = new Date(this.anchor.getFullYear(), this.anchor.getMonth() + dir, 1);
          void this.render();
        },
      };
      const bodyEl = body;
      if (this.tab === "agenda") {
        renderAgendaStream(bodyEl, shown, deps, deps.today, this.searchQuery);
        // A pending read may have crossed midnight after render() drew the header.
        this.refreshIndicators(deps.today);
      } else if (this.tab === "day") {
        // The header and the asynchronously loaded results may have been drawn on different dates.
        this.clockDate = null;
        renderDayView(bodyEl, shown, deps, {
          renderMiniCal: (side) => {
            const wsd = this.weekStartDay();
            const from = startOfWeek(new Date(this.anchor.getFullYear(), this.anchor.getMonth() - 1, 1), wsd);
            const to = new Date(this.anchor.getFullYear(), this.anchor.getMonth() + 1, 1);
            const evDays = new Set(expandOccurrences(shown, from, to, true, matches).map((o) => dateKey(parseLocal(o.start))));
            renderMiniCal(side, {
              anchor: this.anchor,
              today: this.today(),
              weekStartDay: wsd,
              eventDays: evDays,
              months: 2,
              onSelect: (day) => {
                this.anchor = day;
                if (this.tab !== "day") this.tab = "day";
                void this.render();
              },
            });
          },
        });
      } else if (this.tab === "week") {
        renderWeekView(bodyEl, shown, deps);
        this.clockDate = dateKey(deps.today);
      } else if (this.tab === "month") {
        const grid = month ? (month.grid ??= new MonthGrid(bodyEl)) : new MonthGrid(bodyEl);
        grid.update(shown, deps);
        if (month && body.parentElement !== results) results.appendChild(body);
        this.clockDate = dateKey(deps.today);
      } else renderStatsView(bodyEl, shown, deps);
    } catch (e) {
      if (request !== this.resultsRequest) return;
      if (month) {
        this.month = undefined;
        results.empty();
      }
      results.createDiv({ cls: "ag2-empty", text: String(e) });
    }
  }

  private async render(): Promise<void> {
    if (this.closed) return;
    this.cancelSearchDebounce(); // A full rebuild already uses the latest query.
    const container = this.contentEl;
    this.clockDate = null;
    const locale = getLang() + "|" + getDateLocale();
    if (this.tab === "month" && this.month?.locale === locale && this.month.results.parentElement === container) {
      this.month.refresh();
      return this.buildResults(this.month.results);
    }
    this.month = undefined;
    container.empty();
    container.addClass("ag2-panel");
    container.toggleClass("ag2-month-view", this.tab === "month");
    container.parentElement?.addClass("ag2-viewhost"); // 替代 :has 的宿主标记
    let lastAccent: string | undefined;
    const applyAccent = () => {
      const accent = this.ctx.settings().accent;
      if (lastAccent === accent) return;
      lastAccent = accent;
      if (accent === "theme") container.setCssProps({ "--ag-tint": "var(--interactive-accent)" });
      else if (/^#[0-9a-fA-F]{6}$/.test(accent)) container.setCssProps({ "--ag-tint": accent });
      else container.style.removeProperty("--ag-tint");
    };
    applyAccent();

    // 大标题栏
    const head = container.createDiv({ cls: "ag2-head" });
    const titlebar = head.createDiv({ cls: "ag2-titlebar" });

    // 步进箭头:粒度跟随当前视图(日/日程 ±1 天,周 ±1 周,月/统计 ±1 月)
    const prevBtn = titlebar.createDiv({ cls: "ag2-tb-arrow", text: "‹" });
    prevBtn.addEventListener("click", () => {
      this.shiftAnchor(-1);
      void this.render();
    });

    const lang = getDateLocale();
    const title = titlebar.createDiv({ cls: "ag2-largetitle" });
    let updateTitle = () => {};
    if (this.tab === "month") {
      const name = title.createSpan({ cls: "ag2-month-name" });
      const year = title.createSpan({ cls: "ag2-month-year" });
      let last = -1;
      updateTitle = () => {
        const key = this.anchor.getFullYear() * 12 + this.anchor.getMonth();
        if (last === key) return;
        name.setText(this.anchor.toLocaleDateString(lang, { month: "long", calendar: "gregory" }));
        year.setText(String(this.anchor.getFullYear()));
        last = key;
      };
      updateTitle();
    } else {
      title.setText(isAtToday(this.tab, this.anchor, this.today(), this.weekStartDay()) && (this.tab === "agenda" || this.tab === "day")
        ? t("panel.today")
        : formatTitle(this.tab, this.anchor, lang, this.weekStartDay()));
    }

    const nextBtn = titlebar.createDiv({ cls: "ag2-tb-arrow", text: "›" });
    nextBtn.addEventListener("click", () => {
      this.shiftAnchor(1);
      void this.render();
    });

    titlebar.createDiv({ cls: "ag2-spacer" });

    // “今天”常驻:任何视图任何日期都可一键回到今天
    const jump = titlebar.createDiv({ cls: "ag2-navtoday-btn", text: t("panel.today") });
    jump.addEventListener("click", () => {
      this.anchor = this.today();
      void this.render();
    });

    const syncBtn = titlebar.createDiv({ cls: "ag2-syncbtn" });
    setIcon(syncBtn, "refresh-cw");
    const syncLabel = syncBtn.createSpan();
    const updateSync = () => {
      const st = this.ctx.syncStatus();
      const ls = this.ctx.settings().lastSync;
      let label = st === "busy" ? t("panel.syncing") : st === "ok" ? t("panel.syncSuccess") : st === "fail" ? t("panel.syncError") : t("panel.sync");
      const setupIssue = syncConfigurationIssue(this.ctx.settings());
      if (setupIssue && st !== "busy") label = t("panel.configureSync");
      if (!setupIssue && ls && st !== "busy") {
        const d = new Date(ls.at);
        label = (ls.ok ? "" : "⚠") + label + ` · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      }
      syncBtn.classList.toggle("is-busy", st === "busy");
      if (syncLabel.textContent !== label) {
        syncLabel.setText(label);
        syncBtn.setAttribute("aria-label", label);
      }
      const hint = setupIssue ? t(setupIssue) : "";
      if (hint !== syncBtn.title) {
        if (hint) syncBtn.title = hint;
        else syncBtn.removeAttribute("title");
      }
    };
    updateSync();
    syncBtn.setAttribute("role", "button");
    syncBtn.setAttribute("tabindex", "0");
    syncBtn.addEventListener("click", () => void this.ctx.syncNow());
    syncBtn.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void this.ctx.syncNow(); }
    });

    const fab = titlebar.createDiv({ cls: "ag2-fab" });
    setIcon(fab, "plus");
    fab.setAttr("aria-label", t("panel.newEvent"));
    fab.addEventListener("click", () => {
      this.ctx.openEditor(null, dateKey(this.anchor));
    });

    // 搜索行(常驻;日期条与筛选条在加载后插到它之前)
    const searchRow = container.createDiv({ cls: "ag2-search" });
    const searchInput = searchRow.createEl("input", { type: "search", cls: "ag2-searchinput", value: this.searchQuery });
    searchInput.placeholder = t("panel.searchPlaceholder");
    searchInput.addEventListener("input", () => {
      this.resultsRequest = null; // Ignore the old request even before the debounce expires.
      this.searchQuery = searchInput.value;
      this.searchFocused = true;
      // 180ms 节流:连续击键只触发最后一次重建
      if (this.searchDebounce !== null) window.clearTimeout(this.searchDebounce);
      this.searchDebounce = window.setTimeout(() => {
        this.searchDebounce = null;
        if (this.contentEl.isConnected) void this.renderResultsOnly();
      }, 180);
    });
    searchInput.addEventListener("blur", () => {
      this.searchFocused = false;
    });
    if (this.searchFocused) {
      window.requestAnimationFrame(() => {
        if (this.closed || !this.searchFocused || !searchInput.isConnected) return;
        searchInput.focus();
        const len = searchInput.value.length;
        searchInput.setSelectionRange(len, len);
      });
    }

    // 结果区包裹层:搜索时只重建这一层(strip/筛选/视图),头部与搜索行不动
    const results = container.createDiv({ cls: "ag2-results" });
    if (this.tab === "month") {
      const body = results.createDiv({ cls: "ag2-body" });
      this.month = { results, body, locale, refresh: () => {
        applyAccent();
        updateTitle();
        updateSync();
        if (searchInput.value !== this.searchQuery) searchInput.value = this.searchQuery;
      } };
    }
    void this.buildResults(results);

    // 底部导航
    const navbar = container.createDiv({ cls: "ag2-navbar" });
    const items: { key: Tab; icon: string; label: string }[] = [
      { key: "agenda", icon: "list", label: t("tab.agenda") },
      { key: "day", icon: "clock", label: t("tab.day") },
      { key: "week", icon: "calendar-range", label: t("tab.week") },
      { key: "month", icon: "calendar-days", label: t("tab.month") },
      { key: "stats", icon: "activity", label: t("tab.stats") },
    ];
    for (const item of items) {
      const el = navbar.createDiv({ cls: "ag2-navitem" + (this.tab === item.key ? " active" : "") });
      setIcon(el, item.icon);
      el.createDiv({ cls: "ag2-navitem-label", text: item.label });
      el.addEventListener("click", () => {
        this.tab = item.key;
        void this.render();
      });
    }
  }
}

