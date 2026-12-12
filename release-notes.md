MyAgenda 0.10.22

月历现在复用日期格和事件条，修改日程后只更新变化内容。刷新时保留搜索焦点和展开状态，点击与拖放使用最新日程。月份笔记复用未变化的解析结果，普通年度重复直接定位到目标年份。

- 修复同名日程注入、改名后重复注入及增量同步回退。
- 保留此前的编辑器、时间识别、拖动、提醒和重复例外修复。
- 8,442 项离线检查、842 组计算对照及 72 次月历操作回放通过。
- 相比上一份本地构建，模拟月历重开约快 3 倍，翻月约快 4 倍，编辑后刷新约快 10 倍。测量不包含磁盘、网络及真实设备绘制，实际体验因环境而异。
- 主程序比 the previous local build 增大约 1.22%。桌面和手机真实环境仍需使用验证。

Month cells and event pills are reused across refreshes, keeping focus, expanded days and current event bindings. Monthly note parsing reuses unchanged content while retaining fresh reads and independent snapshots. Simple yearly recurrences seek directly to the requested year.

- Restore injection identity handling and incremental CalDAV bootstrap.
- Retain editor, time parsing, drag-and-drop, reminders and recurrence exception fixes.
- Pass 8,442 offline checks, 842 differential comparisons and 72 panel transitions.
- Simulated reopening, navigation and post-edit refresh are approximately 3×, 4× and 10× faster than the previous local build. Measurements exclude disk, network and native device painting.
- The main bundle is approximately 1.22% larger. Native desktop/mobile and live calendar writes were not exercised.

Back up your plugin settings, calendar notes and sync journal before upgrading. Replace only program files and keep data.json and existing data folders.
