# 更新记录

## 0.10.22-dot.47 — 2026-12-12 本地测试版

### 中文

- 月历复用现有日期格和事件条，更新有变化的内容。刷新时保留搜索焦点和同日展开状态，点击和拖动使用最新日程。
- 月份文件按实际内容复用解析结果，兼容旧版字段。每次读取独立生成日程对象，保留并发编辑和写入冲突检查。
- 普通按年重复的日程直接定位到目标年份。2 月 29 日、复杂规则和超长事件继续走通用解析器。
- 新增月份读取、周年日、时区、拖动和界面复用测试，扩展性能对照工具。

### English

- Reuse month cells and pills while refreshing event bindings, focus and expanded days.
- Reuse parsed blocks for byte-identical monthly notes. Keep separate caller snapshots and fresh write checks.
- Seek directly to simple annual recurrences. Keep leap days and complex rules on the general iterator.
- Add differential tests and benchmarks for note loading, navigation and partial updates.

## 0.10.22-dot.46 — 2026-12-12 本地测试版

### 中文

- 快速添加时，普通时间段后的书名号内可以包含日期或标签。例如“明天 9:00-10:00 《后天》”会安排在明天，标题保留《后天》。
- 重开日记时按日程和重复实例识别已有任务。两条同名同时间的日程能分别保留，有身份标记的日程改名或改期后也能保留勾选和跳过状态。
- 支持增量同步的 CalDAV 日历在首次全量读取前获取同步标记。远端删除遇到本地修改时询问用户，保留同一日程移到新地址的更新。
- 常用每日、每周规则直接定位到可见日期，重复访问时复用最近的计算结果。按顺序合并分批读取的月份文件，提醒只展开需要检查的日程。
- 修复部分时区夏令时切换时的跨日显示。全天日程附带按小时等不兼容规则时，保留已解析的实例并继续显示其他日程。
- 保留 dot.45 的编辑器、拖动、重复例外、搜索、提醒、跨午夜视图刷新及 iCalendar 兼容性修复。

### English

- Preserve dates and tags inside Chinese book-title brackets after a clock range.
- Match injected tasks by event and occurrence identity across reopens, edits and skips.
- Bootstrap CalDAV incremental sync before the full read. Handle conflicting removals, moved resources and missing properties separately.
- Seek into common daily and weekly series, reuse recent view results, bound concurrent month reads and skip events without alarms during polling.
- Correct timed slices across midnight clock changes. Isolate incompatible subdaily recurrence on date-only imports.
- Keep the dot.45 editing, search, reminder, calendar rendering and recurrence fixes.

## 0.10.21 — 2026-12-03

### 中文

- 统一日、周、月和统计页的日期格式，跟随语言设置；自动模式支持德语日期，周标题遵循一周起始日。
- 未配好同步时提供“设置同步”入口，区分账号、日历与 ICS 地址缺失；本地编辑及后台任务不会弹出配置窗口。
- 增加 CalDAV 日历添加和编辑入口，校验名称与地址，拦截重复连接；取消和保存失败保留原配置。已有同步记录的连接地址受保护。
- 补充中英文同步配置说明及离线回归检查。

### English

- Localize calendar headings and weekday labels across all views. Auto mode supports German dates; week headings respect the configured week start.
- Add an accessible sync setup entry with distinct messages for missing account details, calendars, and ICS URLs. Local edits and background tasks do not open setup dialogs.
- Add CalDAV calendar creation and editing, validate names and URLs, and reject duplicates. Cancelled or failed saves preserve configuration, and URLs with sync history stay protected.
- Expand bilingual setup instructions and offline regression coverage.

## 0.10.20 — 2026-11-28

### 中文

- 保留对 Obsidian 1.7.2 的支持，按版本读取界面语言与月度诊断缓存。损坏的缓存条目会被跳过。
- 校验重复日程的单次例外和日记中的跳过标记。更新跳过、恢复按钮以及设置页的刷新方式。
- 简化月视图和编辑器样式，保留三条日程的默认行高、跨月分界和标题输入时的无外框样式。备注使用原生换行。
- 补充英文安装与使用说明。

### English

- Keep support for Obsidian 1.7.2. Language detection and monthly diagnostics use the APIs available in each version. Invalid diagnostic entries are skipped.
- Validate recurring event overrides and skipped-task markers. Update the daily-note buttons and settings refresh.
- Simplify the month view and editor styles while preserving three event slots per week, month boundaries and the title field’s focus appearance. Notes use native line breaks.
- Add English installation and usage instructions.

## 0.10.19 — 2026-11-27

### 中文

- 月视图每周默认预留三条日程的高度。标题保持单行，更多日程可在当天展开。跨月日期用淡底和月份标记区分，交界处使用弧线。
- 更新新建和编辑日程窗口。起止时间对齐，分类沿用日历配色，提醒说明放在输入框下方，保存按钮移到右下角。输入标题时去除蓝色外框。
- 切换“全天”后再切回定时日程，会恢复原来的起止时刻。
- 月度笔记将重复日程和无法解析的条目分开统计。保存时会检查最新内容，保留其他设备的并发修改及手写段落。

### English

- Month view reserves three event rows per week. Titles stay on one line, and extra events expand in place. Muted dates, month labels and curved boundaries distinguish adjacent months.
- The event editor aligns start and end times, uses calendar colors for categories, and places reminder guidance below the field. Save sits at the bottom right. The title field no longer shows a blue focus frame.
- Switching all-day mode on and off restores the original start and end times.
- Monthly notes report duplicates separately from unreadable entries. Saves check the latest note contents to preserve concurrent edits and handwritten sections.

## 0.10.18 — 2026-10-22

- 新增日记自动待办的“跳过”和“恢复”按钮，按日程实例保留跳过记录；不修改日历或完成状态。
- 修正 Tasks 排序后按钮定位，保留未保存输入，并支持编辑器原生撤销。
- 修正 iCloud 集合元数据误判，日历资源真正不完整时仍暂停同步以保留本地数据。
- 加强 CalDAV 条件写入、冲突处理及失败统计，避免 HTTP 412 时覆盖远端内容。
- 补全 ICS 时间戳及提醒描述。

- 自动注入只补充缺失日程，保留已有条目、完成状态和顺序。
- 手动注入用逐行隐藏标记识别插件条目，保留手写待办和无法确认归属的历史条目。
- 关闭重复日程的移动选择窗口后，不再保存移动。
- 保留远端重复日程的单次修改，并支持笔记保存、ICS 导出及同步回写；编辑或取消例外不会覆盖整个系列。
- ICS 订阅中已删除的事件会从本地清理；存在解析失败时暂停删除并报告错误。
- 跨午夜及跨日的重复日程按日期显示完整的延续部分。
- 已取消的日程不再提醒，跨午夜显示切片不会产生额外午夜提醒。
- 新增离线测试入口及对应回归用例。

验证：679 项离线检查、TypeScript 类型检查及生产构建通过；另已在 Obsidian 中验证跳过、恢复、正文输入保护及 Tasks 未完成查询移除跳过项。
