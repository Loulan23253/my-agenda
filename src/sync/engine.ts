import { t } from "../l10n/strings";
import type { Http, DavAuth } from "./dav";
import { authHeaders } from "./dav";
import type { CalendarEvent, EventId } from "../model/event";
import { contentFingerprint } from "../model/content-fingerprint";
import type { MonthlyNoteStore } from "../data/note-store";
import type { SyncJournal, JournalEntry } from "../data/journal";
import { journalPut, journalRemove } from "../data/journal";
import { parseIcsToEvents } from "./ical";
import { buildSingleIcs } from "./ics-build";

const XML_CT = "application/xml; charset=utf-8";
const PACE_MS = 250;
const RETRY_503 = [2000, 5000];

export interface CalendarRoute {
  id: string;
  url: string;
  name: string;
  category: string;
  auth: DavAuth;
}

export interface ConflictInfo {
  title: string;
  mine: string;
  theirs: string;
}

export type ConflictChoice = "mine" | "theirs" | null;

export interface EngineDeps {
  http: Http;
  routes: CalendarRoute[];
  notes: MonthlyNoteStore;
  journal: SyncJournal;
  saveJournal(): Promise<void>;
  askConflict(info: ConflictInfo): Promise<ConflictChoice>;
  /** 日历在远端已不存在(404)时询问:是否移除其配置与本地日程。缺省时仅静默跳过。 */
  askCalendarsDeleted?: (names: string[]) => Promise<boolean>;
  notify(msg: string): void;
  sleep(ms: number): Promise<void>;
}

export interface SyncSummary {
  pulled: number;
  pushed: number;
  created: number;
  deleted: number;
  conflicts: number;
  adopted: number;
  failed: number;
  unmapped: number;
  months: string[];
}

interface RemoteItem {
  event: CalendarEvent;
  href: string;
  etag: string;
}

interface ScanResult {
  byUid: Map<EventId, RemoteItem>;
  /** 服务器已删除的资源 href。 */
  deletedHrefs: Set<string>;
  tokens: Record<string, string | undefined>;
  /** 远端已不存在的日历(404,通常是被用户在 Apple 日历中删除)。 */
  missing: CalendarRoute[];
  /** 本轮做过全量 REPORT 的日历 id:只有这些日历的"缺席"才可信为已删除。 */
  complete: Set<string>;
}


function resourceUrl(calendarUrl: string, uid: string): string {
  return calendarUrl.replace(/\/?$/, "/") + encodeURIComponent(uid) + ".ics";
}

function describe(ev: CalendarEvent): string {
  return `${ev.startsAt.replace("T", " ").slice(0, 16)} ${ev.title}`;
}

function firstHeader(headers: Record<string, string>, name: string): string | undefined {
  const hit = Object.entries(headers).find(([k]) => k.toLowerCase() === name.toLowerCase());
  return hit?.[1];
}

export class SyncEngine {
  constructor(private readonly deps: EngineDeps) {}

  // ── SCAN:逐日历拉取远端状态(游标增量优先,回退全量)──

  private async scan(forceFull = new Set<string>()): Promise<ScanResult> {
    const { deps } = this;
    const byUid = new Map<EventId, RemoteItem>();
    const deletedHrefs = new Set<string>();
    const tokens: Record<string, string | undefined> = {};
    const missing: CalendarRoute[] = [];
    const complete = new Set<string>();

    for (const route of deps.routes) {
      const token = forceFull.has(route.id) ? undefined : deps.journal.calendars[route.id]?.syncToken;
      let incrementalOk = false;
      if (token) {
        // 本日历的增量结果先暂存；不完整时全部丢弃并回退全量，不能留下半套变更。
        const staged = new Map<EventId, RemoteItem>();
        const deleted = new Set<string>();
        try {
          const res = await deps.http({
            url: route.url, method: "REPORT",
            headers: authHeaders(route.auth, { Depth: "1", "Content-Type": XML_CT }),
            body: `<d:sync-collection xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">` +
              `<d:sync-token>${token.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</d:sync-token><d:sync-level>1</d:sync-level>` +
              `<d:prop><d:getetag/></d:prop></d:sync-collection>`,
          });
          if (res.status === 404) {
            missing.push(route);
            continue;
          }
          if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
          const doc = parseMultistatusDocument(res.text);
          const entries = parseSyncChanges(doc, route.url);
          const changed = [...new Set(entries.filter((e) => !e.deleted).map((e) => new URL(e.href, route.url).toString()))];
          for (const entry of entries) if (entry.deleted) deleted.add(new URL(entry.href, route.url).toString());
          const fetched = new Set<string>();
          for (let i = 0; i < changed.length; i += 100) {
            const batch = changed.slice(i, i + 100);
            try {
              const mg = await deps.http({
                url: route.url, method: "REPORT",
                headers: authHeaders(route.auth, { Depth: "1", "Content-Type": XML_CT }),
                body: `<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">` +
                  `<d:prop><d:getetag/><c:calendar-data/></d:prop>` +
                  batch.map((h) => `<d:href>${h.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</d:href>`).join("") +
                  `</c:calendar-multiget>`,
              });
              if (mg.status < 200 || mg.status >= 300) throw new Error(`HTTP ${mg.status}`);
              for (const item of parseMultistatusCalendarData(mg.text, route.url)) {
                if (!batch.includes(item.href)) continue;
                staged.set(item.event.id, item);
                fetched.add(item.href);
              }
            } catch {
              // multiget 不支持、内容不全或资源解析失败时，对遗漏资源逐条 GET。
            }
            for (const full of batch) {
              if (fetched.has(full)) continue;
              const result = await deps.http({ url: full, method: "GET", headers: authHeaders(route.auth) });
              if (result.status === 404) { deleted.add(full); fetched.add(full); continue; }
              if (result.status < 200 || result.status >= 300) throw new Error(`日程拉取失败(HTTP ${result.status})`);
              const events = parseCalendarResource(result.text);
              for (const event of events) staged.set(event.id, {
                event, href: full, etag: firstHeader(result.headers, "etag") ?? `"${result.text.length}"`,
              });
              fetched.add(full);
            }
          }
          if (changed.some((href) => !fetched.has(href))) throw new Error("日程拉取不完整");
          const nextToken = parseSyncToken(doc);
          for (const [id, item] of staged) byUid.set(id, item);
          for (const href of deleted) deletedHrefs.add(href);
          tokens[route.id] = nextToken || undefined;
          incrementalOk = true;
        } catch {
          // 不能信任任何半途返回的增量结果，回退到经完整校验的全量响应。
        }
      }
      if (!incrementalOk) {
        // Capture the cursor BEFORE reading the snapshot. A cursor fetched afterwards
        // could skip changes made while calendar-query was in progress (RFC 6578).
        let snapshotToken: string | undefined;
        try {
          const probe = await deps.http({
            url: route.url, method: "PROPFIND",
            headers: authHeaders(route.auth, { Depth: "0", "Content-Type": XML_CT }),
            body: '<d:propfind xmlns:d="DAV:"><d:prop><d:sync-token/></d:prop></d:propfind>',
          });
          if (probe.status >= 200 && probe.status < 300) snapshotToken = parseCollectionSyncToken(probe.text, route.url);
        } catch { /* Services without WebDAV Sync still use a fully validated snapshot. */ }
        const res = await deps.http({
          url: route.url, method: "REPORT",
          headers: authHeaders(route.auth, { Depth: "1", "Content-Type": XML_CT }),
          body: `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">` +
            `<d:prop><d:getetag/><c:calendar-data/></d:prop>` +
            `<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"/></c:comp-filter></c:filter></c:calendar-query>`,
        });
        if (res.status === 404) { missing.push(route); continue; }
        if (res.status < 200 || res.status >= 300) throw new Error(`日历「${route.name || route.id}」拉取失败(HTTP ${res.status})`);
        // 先校验所有资源，再将缺席视为删除；坏资源绝不作为删除依据。
        const items = parseMultistatusCalendarData(res.text, route.url);
        for (const item of items) byUid.set(item.event.id, item);
        tokens[route.id] = snapshotToken;
        complete.add(route.id);
      }
    }
    return { byUid, deletedHrefs, tokens, missing, complete };
  }

  // ── 主流程 ──

  async run(): Promise<SyncSummary> {
    const { deps } = this;
    const summary: SyncSummary = { pulled: 0, pushed: 0, created: 0, deleted: 0, conflicts: 0, adopted: 0, failed: 0, unmapped: 0, months: [] };
    const read = await deps.notes.loadAll();
    const local = read.events;
    const loadedIds = new Set(local.map(event => event.id));
    const forceFull = new Set(Object.entries(deps.journal.events)
      .filter(([id, entry]) => entry.state !== "pendingDelete" && !loadedIds.has(id))
      .map(([, entry]) => entry.calendarId));
    const remote = await this.scan(forceFull);

    // 日历在 iCloud 上已被删除(404):询问用户是否移除配置与本地日程
    if (remote.missing.length && deps.askCalendarsDeleted) {
      const remove = await deps.askCalendarsDeleted(remote.missing.map((r) => r.name || r.id));
      if (remove) {
        for (const r of remote.missing) {
          for (const [id, entry] of Object.entries(deps.journal.events)) {
            if (entry.calendarId === r.id) journalRemove(deps.journal, id);
          }
          delete deps.journal.calendars[r.id];
        }
        await deps.saveJournal();
      }
    }
    const remoteByUid = remote.byUid;

    const pickRoute = (ev: CalendarEvent): CalendarRoute | undefined => {
      const cat = (ev.category ?? "").trim();
      if (cat) {
        const hit = deps.routes.find((r) => r.category.trim() === cat);
        if (hit) return hit;
        return undefined; // 明确分类无对应日历时，保留本地，不能随便写入第一个日历。
      }
      return deps.routes[0];
    };
    const routeById = (id: string): CalendarRoute | undefined => deps.routes.find((r) => r.id === id);
    // URL 归一化比较:防尾斜杠差异导致的误配(如 .../cal 误配 .../calendar2)
    const ownerOf = (href: string): CalendarRoute | undefined =>
      deps.routes.find((r) => href.startsWith(r.url) || href.startsWith(r.url.replace(/\/$/, "") + "/"));

    interface PushJob {
      ev: CalendarEvent;
      route: CalendarRoute;
      ifMatch?: string;
      isNew: boolean;
      href?: string;
    }
    const deferredCalendars = new Set<string>();
    const toPush: PushJob[] = [];
    const toApply: CalendarEvent[] = [];
    const toDeleteRemote: { id: EventId; href: string; etag: string }[] = [];
    const dropLocally = new Set<EventId>();

    // ① 逐条本地日程做三方对账
    for (const ev of local) {
      const entry: JournalEntry | undefined = deps.journal.events[ev.id];
      const remoteItem = remoteByUid.get(ev.id);

      if (!entry) {
        if (remoteItem) {
          // 收养:服务器已有此 uid(v1 时代同步过)。内容一致 → 仅登记;不一致 → 本地版本优先推送
          const remoteFp = await contentFingerprint(remoteItem.event);
          journalPut(deps.journal, ev.id, {
            calendarId: ownerOf(remoteItem.href)?.id ?? "",
            href: remoteItem.href,
            etag: remoteItem.etag,
            pushedFingerprint: remoteFp,
            state: "synced",
          });
          summary.adopted++;
          if ((await contentFingerprint(ev)) !== remoteFp) {
            const route = ownerOf(remoteItem.href);
            if (route) toPush.push({ ev, route, href: remoteItem.href, ifMatch: remoteItem.etag, isNew: false });
          }
        } else {
          const route = pickRoute(ev);
          if (route) toPush.push({ ev, route, isNew: true });
          else summary.unmapped++;
        }
        continue;
      }

      const route = routeById(entry.calendarId);
      if (!route) continue; // Disabled or unknown calendar.
      if (remoteItem && !remoteItem.href.startsWith(route.url.replace(/\/$/, "") + "/")) {
        deps.notify(`日程「${ev.title}」在多个日历中重复,已跳过同步`);
        continue;
      }
      // Absence in an incremental report is not a deletion. A new href for the
      // same UID supersedes the tombstone of its old resource.
      const deleted = !remoteItem && (remote.complete.has(route.id) || remote.deletedHrefs.has(entry.href ?? ""));
      const changed = remoteItem && (remoteItem.etag !== entry.etag || remoteItem.href !== entry.href);
      const localDirty = (await contentFingerprint(ev)) !== entry.pushedFingerprint;
      let push = localDirty;
      if (localDirty && (deleted || changed)) {
        summary.conflicts++;
        const choice = await deps.askConflict({
          title: ev.title,
          mine: describe(ev),
          theirs: remoteItem ? describe(remoteItem.event) : t("sync.serverDeleted"),
        });
        if (!choice) { deferredCalendars.add(route.id); continue; }
        push = choice === "mine";
      }
      if (push) {
        // Only an explicit or fully verified deletion authorizes a create.
        toPush.push({ ev, route, href: remoteItem?.href, ifMatch: remoteItem?.etag ?? entry.etag, isNew: deleted });
      } else if (deleted) {
        dropLocally.add(ev.id);
        journalRemove(deps.journal, ev.id);
        summary.deleted++;
      } else if (remoteItem && changed) {
        toApply.push(remoteItem.event);
        journalPut(deps.journal, ev.id, {
          ...entry, href: remoteItem.href, etag: remoteItem.etag,
          pushedFingerprint: await contentFingerprint(remoteItem.event),
        });
        if (!localDirty) summary.pulled++; // User-resolved conflicts are counted separately.
      }
    }

    // ② 远端新增(本地与账本都没见过)
    for (const [id, item] of remoteByUid) {
      if (loadedIds.has(id) || deps.journal.events[id]) continue;
      toApply.push(item.event);
      journalPut(deps.journal, id, {
        calendarId: ownerOf(item.href)?.id ?? "",
        href: item.href,
        etag: item.etag,
        pushedFingerprint: await contentFingerprint(item.event),
        state: "synced",
      });
      summary.pulled++;
    }

    // ③ 本地已删除(账本仍在)→ 删除远端
    // 本轮刚拉取/收养(toApply)与待推送(toPush)的事件不在 loadedIds(加载先于收养),
    // 但绝不能被当"本地已删"清掉——否则 iPhone 上新建的日程会被下一轮同步当场吃掉。
    const touched = new Set<string>([...toApply.map((x) => x.id), ...toPush.map((j) => j.ev.id)]);
    for (const [id, entry] of Object.entries(deps.journal.events)) {
      if (loadedIds.has(id) || dropLocally.has(id) || touched.has(id)) continue;
      const remoteItem = remoteByUid.get(id);
      // 文件夹移动、iCloud 索引延迟和文件暂时缺失都不是删除指令。
      // 只有用户在插件内明确删除（pendingDelete）才允许删除云端。
      if (entry.state === "pendingDelete") {
        const href = remoteItem?.href ?? entry.href;
        if (href) toDeleteRemote.push({ id, href, etag: remoteItem?.etag ?? entry.etag ?? "" });
      } else if (remoteItem) {
        toApply.push(remoteItem.event);
        journalPut(deps.journal, id, { ...entry, href: remoteItem.href, etag: remoteItem.etag,
          pushedFingerprint: await contentFingerprint(remoteItem.event) });
        summary.pulled++;
      }

    }

    // 服务器已删除的事件:本地块真正移除(否则下轮无账本会被当新增复活)
    if (dropLocally.size) await deps.notes.removeByUids(dropLocally, read.originals);

    // ④ 先落盘"拉取/收养"(本地写),再发布服务器写
    // 分类跟随日历映射:日历配置了分类时,覆盖事件自带的 VEVENT CATEGORIES,
    // 保证"上课"日历下的事件始终显示为该日历的分类,不被历史 CATEGORIES 污染。
    // 覆盖后同步回写指纹,避免下一轮因指纹差异产生冗余推送
    for (const ev of toApply) {
      const entry = deps.journal.events[ev.id];
      const route = entry ? routeById(entry.calendarId) : undefined;
      const cat = route?.category?.trim();
      if (cat && ev.category !== cat) {
        ev.category = cat;
        if (entry) entry.pushedFingerprint = await contentFingerprint(ev);
      }
    }
    if (toApply.length) {
      summary.months.push(...await deps.notes.saveChanges(toApply, read));
    }

    // ⑤ PUBLISH:推回 + 删除(带节奏与 503 重试;单个失败不中断)
    let writes = 0;
    const pace = async () => {
      if (writes++ > 0) await deps.sleep(PACE_MS);
    };
    const putWith503 = async (auth: DavAuth, url: string, body: string, ifMatch?: string, isNew = false) => {
      const headers = { ...authHeaders(auth, { "Content-Type": "text/calendar; charset=utf-8" }), ...(isNew ? { "If-None-Match": "*" } : ifMatch ? { "If-Match": ifMatch } : {}) };
      let res = await deps.http({ url, method: "PUT", headers, body });
      for (const delay of RETRY_503) {
        if (res.status !== 503) break;
        await deps.sleep(delay);
        res = await deps.http({ url, method: "PUT", headers, body });
      }
      return res;
    };

    for (const job of toPush) {
      await pace();
      try {
        const entry = deps.journal.events[job.ev.id];
        const url = job.href ?? (job.isNew || !entry?.href ? resourceUrl(job.route.url, job.ev.id) : entry.href);
        const ics = buildSingleIcs(job.ev);
        const res = await putWith503(job.route.auth, url, ics, job.isNew ? undefined : job.ifMatch, job.isNew);
        if (res.status >= 200 && res.status < 300) {
          journalPut(deps.journal, job.ev.id, {
            calendarId: job.route.id,
            href: url,
            etag: firstHeader(res.headers, "etag") ?? `"${ics.length}"`,
            pushedFingerprint: await contentFingerprint(job.ev),
            state: "synced",
          });
          if (job.isNew) summary.created++;
          else summary.pushed++;
        } else if (res.status === 412 || res.status === 403) {
          // 条件写入被拒:etag 已过期(服务器端有变动)。拉取最新内容做指纹对比:
          // 一致 → 只是 etag 过期,更新账本即可;不一致 → 真冲突,按策略留给下轮
          const fresh = await deps.http({ url, method: "GET", headers: authHeaders(job.route.auth) });
          if (fresh.status >= 200 && fresh.status < 300) {
            const remoteEv = parseCalendarResource(fresh.text).find((event) => event.id === job.ev.id);
            if (!remoteEv) throw new Error("服务器资源的日程 UID 与本地不一致，已停止写入");
            const remoteFp = remoteEv ? await contentFingerprint(remoteEv) : "";
            const localFp = await contentFingerprint(job.ev);
            if (remoteFp === localFp) {
              journalPut(deps.journal, job.ev.id, {
                calendarId: job.route.id,
                href: url,
                etag: firstHeader(fresh.headers, "etag") ?? `"${fresh.text.length}"`,
                pushedFingerprint: localFp,
                state: "synced",
              });
              continue;
            }
            // 内容确实不同:服务器有别人的新版本,而 sync-token 增量已错过它 → 当场按策略解决
            const pick = await deps.askConflict({
              title: job.ev.title,
              mine: describe(job.ev),
              theirs: remoteEv ? describe(remoteEv) : t("sync.serverDeleted"),
            });
            if (!pick) { deferredCalendars.add(job.route.id); continue; }
            if (pick === "theirs" && remoteEv) {
              const loaded = await deps.notes.loadAll();
              await deps.notes.saveChanges([remoteEv], loaded);
              journalPut(deps.journal, job.ev.id, {
                calendarId: job.route.id,
                href: url,
                etag: firstHeader(fresh.headers, "etag") ?? `"${fresh.text.length}"`,
                pushedFingerprint: remoteFp,
                state: "synced",
              });
              summary.conflicts++;
              continue;
            }
            if (pick === "mine") {
              const freshEtag = firstHeader(fresh.headers, "etag");
              if (!freshEtag) throw new Error("服务器未提供日程版本，已保留本地修改并停止写入");
              const retry = await putWith503(job.route.auth, url, ics, freshEtag);
              if (retry.status >= 200 && retry.status < 300) {
                journalPut(deps.journal, job.ev.id, {
                  calendarId: job.route.id,
                  href: url,
                  etag: firstHeader(retry.headers, "etag") ?? `"${ics.length}"`,
                  pushedFingerprint: localFp,
                  state: "synced",
                });
                summary.pushed++;
                continue;
              }
            }
            summary.failed++;
            deps.notify(`「${job.ev.title}」冲突未解决,保留本地待同步`);
            continue;
          }
          // 服务器没有此资源(内容被拒或从未建成)→ 如实提示,不再谎称"下轮拉取"
          summary.failed++;
          deps.notify(fresh.status === 404 && res.status === 412
            ? `「${job.ev.title}」新建被拒(HTTP 412)，目标地址无资源，可能已存在于其他未同步日历；已保留本地，请检查日历归属`
            : `「${job.ev.title}」推送被拒(HTTP ${res.status}),内容未上传`);
        } else {
          summary.failed++;
          deps.notify(`「${job.ev.title}」推送失败(HTTP ${res.status})`);
        }
      } catch (e) {
        summary.failed++;
        deps.notify(`「${job.ev.title}」推送异常:${msg(e)}`);
      }
    }

    for (const del of toDeleteRemote) {
      await pace();
      try {
        // 用该日程所属日历的凭据(多日历账号可能不同);
        // 匹配不到启用日历(已停用/已移除)时不删除,保留账本条目,恢复同步后继续
        const route = ownerOf(del.href);
        if (!route) continue;
        const auth = route.auth;
        let res = await deps.http({
          url: del.href,
          method: "DELETE",
          headers: authHeaders(auth, del.etag ? { "If-Match": del.etag } : {}),
        });
        if (res.status === 403 || res.status === 412) {
          // etag 过期:GET 刷新后再删一次(仍失败则下轮再试)
          const fresh = await deps.http({ url: del.href, method: "GET", headers: authHeaders(auth) });
          const curEtag = fresh.status >= 200 && fresh.status < 300 ? firstHeader(fresh.headers, "etag") : undefined;
          if (curEtag && curEtag !== del.etag) {
            res = await deps.http({
              url: del.href,
              method: "DELETE",
              headers: authHeaders(auth, curEtag ? { "If-Match": curEtag } : {}),
            });
          }
        }
        if ((res.status >= 200 && res.status < 300) || res.status === 404) {
          journalRemove(deps.journal, del.id);
          await deps.notes.removeByUids(new Set([del.id]));
          summary.deleted++;
        } else {
          summary.failed++;
          deps.notify(`删除失败(HTTP ${res.status})`);
        }
      } catch (e) {
        summary.failed++;
        deps.notify(`删除异常:${msg(e)}`);
      }
    }

    for (const [id, token] of Object.entries(remote.tokens)) {
      if (deferredCalendars.has(id)) continue;
      if (token) {
        const url = deps.routes.find((r) => r.id === id)?.url ?? "";
        deps.journal.calendars[id] = { url, syncToken: token };
      } else if (remote.complete.has(id) && deps.journal.calendars[id]) {
        deps.journal.calendars[id].syncToken = "";
      }
    }

    await deps.saveJournal();
    return summary;
  }
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// ── multistatus 解析助手 ──

function localName(el: Element): string {
  return el.localName ?? el.tagName.replace(/^.*:/, "");
}

function parseSyncToken(doc: Document): string | null {
  for (const el of Array.from(doc.documentElement.children)) {
    if (el.namespaceURI === "DAV:" && localName(el) === "sync-token") return (el.textContent || "").trim() || null;
  }
  return null;
}

/** A Depth:0 property probe must describe the requested collection and a successful property. */
function parseCollectionSyncToken(xml: string, baseUrl: string): string | undefined {
  const doc = parseMultistatusDocument(xml);
  for (const response of Array.from(doc.documentElement.children)) {
    if (localName(response) !== "response") continue;
    const href = Array.from(response.children).find(el => localName(el) === "href")?.textContent?.trim();
    if (!href || !isCalendarCollection(href, baseUrl)) continue;
    for (const propstat of Array.from(response.children)) {
      if (localName(propstat) !== "propstat") continue;
      const status = Array.from(propstat.children).find(el => localName(el) === "status")?.textContent ?? "";
      if (!/^HTTP\/\S+\s+2\d\d\b/i.test(status.trim())) continue;
      for (const el of Array.from(propstat.getElementsByTagName("*"))) {
        if (el.namespaceURI === "DAV:" && localName(el) === "sync-token" && el.parentElement?.localName === "prop") return el.textContent?.trim() || undefined;
      }
    }
  }
  return undefined;
}

interface SyncChange {
  href: string;
  deleted: boolean;
}

function parseSyncChanges(doc: Document, baseUrl: string): SyncChange[] {
  const out: SyncChange[] = [];
  for (const el of Array.from(doc.getElementsByTagName("*"))) {
    if (localName(el) !== "response") continue;
    let href = "";
    let hasEtag = false;
    let status404 = false;
    for (const child of Array.from(el.getElementsByTagName("*"))) {
      const tag = localName(child);
      if (tag === "href" && !href) href = (child.textContent || "").trim();
      else if (tag === "getetag") hasEtag = true;
      else if (tag === "status" && child.parentElement === el && /^HTTP\/\S+\s+404\b/i.test((child.textContent || "").trim())) status404 = true;
    }
    if (href && isCalendarCollection(href, baseUrl)) continue;
    if (!href || (!hasEtag && !status404)) throw new Error("日历增量响应不完整");
    out.push({ href, deleted: status404 });
  }
  return out;
}

function parseMultistatusCalendarData(xml: string, baseUrl: string): RemoteItem[] {
  const doc = parseMultistatusDocument(xml);
  const out: RemoteItem[] = [];
  for (const el of Array.from(doc.getElementsByTagName("*"))) {
    if (localName(el) !== "response") continue;
    let href = "";
    let etag = "";
    let ics = "";
    for (const child of Array.from(el.getElementsByTagName("*"))) {
      const tag = localName(child);
      if (tag === "href" && !href) href = (child.textContent || "").trim();
      else if (tag === "getetag" && !etag) etag = (child.textContent || "").trim();
      else if (tag === "calendar-data" && !ics) ics = (child.textContent || "").trim();
    }
    // iCloud 也返回日历集合自身，其 calendar-data 为 404；它并非损坏的事件资源。
    if (href && isCalendarCollection(href, baseUrl)) continue;
    if (!href || !ics) throw new Error("日历资源内容不完整，已暂停同步以保留本地日程");
    const full = new URL(href, baseUrl).toString();
    for (const ev of parseCalendarResource(ics)) {
      out.push({ event: ev, href: full, etag });
    }
  }
  return out;
}

/** 解析失败不是删除：任一资源不完整时阻止本轮对账和写入。 */
function parseCalendarResource(text: string): CalendarEvent[] {
  const diagnostics = { skipped: 0 };
  const events = parseIcsToEvents(text, "", diagnostics);
  if (diagnostics.skipped || !events.length) throw new Error("日程解析失败，已暂停同步以保留本地日程");
  return events;
}

function parseMultistatusDocument(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length || !doc.documentElement || localName(doc.documentElement) !== "multistatus") {
    throw new Error("日历服务器返回了无效的 CalDAV 响应，已暂停同步以保留本地日程");
  }
  return doc;
}

/** 只忽略请求的日历集合本身；真实事件资源仍必须完整解析。 */
function isCalendarCollection(href: string, baseUrl: string): boolean {
  const resource = new URL(href, baseUrl);
  const calendar = new URL(baseUrl);
  return resource.origin === calendar.origin && resource.pathname.replace(/\/+$/, "") === calendar.pathname.replace(/\/+$/, "");
}
