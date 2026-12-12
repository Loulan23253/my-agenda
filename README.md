# MyAgenda

Obsidian 日程插件，支持 CalDAV / iCloud 双向同步、ICS 订阅、重复日程、提醒，以及将当日日程注入日记。

MyAgenda is a calendar for Obsidian. View and edit events, sync with iCloud or CalDAV, subscribe to ICS feeds, and add the day’s events to your daily note.

[English installation](#installation) · [English usage](#usage) · [中文安装](#安装) · [日记注入](#日记注入)

## Installation

Requires Obsidian 1.7.2 or later.

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Loulan23253/my-agenda/releases/latest).
2. In your vault, create `.obsidian/plugins/myagenda/` and place the three files there.
3. Restart Obsidian, open **Settings → Community plugins**, and enable **MyAgenda**.

## Usage

- Run **MyAgenda: Open agenda panel** from the command palette. Choose a day, week or month, then use the **+** button to create an event. Select an event to edit it.
- For sync, open the MyAgenda settings, choose your calendar provider, and select the calendars to include. iCloud requires an Apple app-specific password. You can also use MyAgenda with local events only.
- To add events to a daily note, add the marker `> [!todo]+ todo` to a note named `YYYY-MM-DD.md` and enable automatic injection in the plugin settings. Use **Skip** beside an inserted task to hide that occurrence, or **Restore** to bring it back.

## Calendar sync setup

Click **Set up sync** in the agenda panel, or run **MyAgenda: Configure calendar sync**. The same controls are available in the plugin settings.

- **Local only:** no account is needed. Events remain in your vault.
- **iCloud:** enter your Apple Account and an app-specific password, click **Fetch calendars**, then select the calendars to sync.
- **CalDAV:** enter the account and password for your calendar service. Click **Add CalDAV calendar** and provide a name, the URL of a specific calendar collection, and an optional category. A provider login page is not a calendar URL.
- **ICS:** enter a subscription URL. ICS subscriptions are read-only.

Missing account details, calendars, and subscription URLs have separate setup messages. Adding a connection does not itself start a sync. For a calendar that already has sync history, add a new connection to use a different URL; the old connection's event identities are preserved.

Calendar dates follow the selected plugin language. **Auto** uses Obsidian's language for date labels, including German, while untranslated interface text falls back to English.

## 安装

需要 Obsidian 1.7.2 或更高版本。

1. 从仓库 Release 下载 `main.js`、`manifest.json` 和 `styles.css`。
2. 将这三个文件放入笔记库的 `.obsidian/plugins/myagenda/` 文件夹。
3. 在 Obsidian 的第三方插件设置中启用 MyAgenda；更新后重新加载插件。
4. 在插件设置中配置日程文件夹及日历来源。iCloud 使用 App 专用密码。

日程按月保存为 Markdown，同步元数据保存在日程文件夹内的 `.myagenda/journal.json`。账户设置保存在本机 `data.json`，该文件不应上传到仓库。

## 配置日历同步

点日程面板的“设置同步”，或执行“MyAgenda：配置日历同步”，即可打开连接设置。

- **仅本地：** 不需要账号，仍可正常管理日程。
- **iCloud：** 填写 Apple 账号和 App 专用密码，点击“获取日历列表”，再选择要同步的日历。
- **CalDAV：** 填写日历服务账号及密码，点击“添加 CalDAV 日历”，填写名称、具体日历集合地址和可选分类。服务商登录页不是日历地址。
- **ICS：** 填写订阅地址，订阅只读。

新增连接不会立即发起同步。已有同步记录的连接保留原地址；如需使用其他地址，可新增连接，保留原日程关联。缺账号、缺日历和缺订阅地址会分别提示。本地模式下编辑日程不会反复弹出配置窗口。

日期显示跟随插件语言。“自动”可使用 Obsidian 的德语等日期格式；尚未翻译的按钮文案回退到英文。

## 日记注入

在 `YYYY-MM-DD.md` 日记中添加设置指定的标记行，默认如下：

```markdown
> [!todo]+ todo
```

自动注入会保留已有条目并补充缺失日程。手动注入会重建带有插件归属标记的条目并保留勾选状态。手写待办会保留；旧版本中无法确认归属的条目也会保留，避免误删。

不想做的日程，直接点自动待办旁的“跳过”按钮即可。跳过后会显示“已跳过 N 项”和“恢复”入口，一项可一键恢复，多项则选择要恢复的记录。编辑和阅读模式均可使用；手写待办不会出现跳过按钮。命令面板中的“MyAgenda：跳过日记中的日程”也可继续使用。跳过只在当前日记隐藏这一次，不会标成完成或修改日历；重新打开、同步和手动重建都不会补回。需要时执行“MyAgenda：恢复日记中跳过的日程”。跳过记录随日记保存，重复日程以后的实例正常注入。

## 开发与验证

使用 Node.js 24：

```sh
npm ci
npm test
npm run build
```

`npm test` 使用内存文件系统和模拟服务器，不读取本机账号，不修改真实笔记或远端日历。构建产物为根目录的 `main.js`。

### 跨版本对照与测速

在当前源码根目录完成构建，再指定还原后的 dot.46 源码目录。执行最后一条命令还需 dot.46 安装包中的主程序。

```sh
node dev/compare-versions.mjs ../dot46
TZ=Asia/Shanghai node dev/benchmark.mjs ../dot46
TZ=Asia/Shanghai node dev/benchmark-store.mjs ../dot46
TZ=Asia/Shanghai node dev/benchmark-panel.mjs ../dot46/main.js
```

默认仅使用合成日程。三份测速脚本均先核对结果，再按交替顺序运行 9 轮，输出中位数。面板测速通过 jsdom 调用两版注册的月视图，不含真实设备绘制、磁盘和网络耗时。仅对本地可信源码及安装包运行。

## 发布

确认版本号后，同步更新 `manifest.json`、`package.json`、`package-lock.json` 和 `versions.json`，运行测试与构建，再推送版本标签。GitHub Actions 会生成带有插件安装文件的草稿 Release；检查后发布。

修复记录见 [CHANGELOG.md](CHANGELOG.md)。
