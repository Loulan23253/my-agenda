import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
import { createRequire } from 'node:module';

// Production entry points, DOM interactions, and a simulated CalDAV service only.
// No account credentials, real vault writes, or network calls.
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'DOMParser']) (globalThis as any)[name] = dom.window[name];
const element = (tag: string, opts: any = {}) => {
  const el: any = document.createElement(tag);
  if (opts.cls) el.className = opts.cls;
  if (opts.text !== undefined) el.textContent = opts.text;
  for (const key of ['type', 'value', 'placeholder']) if (opts[key] !== undefined) el[key] = opts[key];
  return el;
};
const proto: any = dom.window.HTMLElement.prototype;
proto.createEl = function(tag: string, opts: any) { const child = element(tag, opts); this.append(child); return child; };
proto.createDiv = function(opts: any) { return this.createEl('div', opts); };
proto.createSpan = function(opts: any) { return this.createEl('span', opts); };
proto.empty = function() { this.replaceChildren(); };
proto.setText = function(text: string) { this.textContent = text; };
proto.addClass = function(...classes: string[]) { this.classList.add(...classes); };
proto.toggleClass = function(cls: string, on: boolean) { this.classList.toggle(cls, on); };
proto.setAttr = function(key: string, value: string) { this.setAttribute(key, value); };
const modals: any[] = [], notices: string[] = [];
class Modal {
  modalEl = element('div'); titleEl = this.modalEl.createDiv(); contentEl = this.modalEl.createDiv();
  setTitle(text: string) { this.titleEl.setText(text); }
  open() { document.body.append(this.modalEl); modals.push(this); (this as any).onOpen?.(); }
  close() { this.modalEl.remove(); (this as any).onClose?.(); }
}
const stub: any = {
  Modal, Notice: class { constructor(text: string) { notices.push(text); } },
  Plugin: class {}, PluginSettingTab: class { containerEl = element('div'); },
  ItemView: class { contentEl = element('div'); }, WorkspaceLeaf: class {}, TFile: class {}, TAbstractFile: class {},
  MarkdownRenderChild: class {}, MarkdownView: class {}, Setting: class {},
  requireApiVersion: () => false, setIcon: () => {}, editorInfoField: {},
  requestUrl: () => { throw Error('Network access is forbidden'); },
};
let pass = 0;
const eq = (label: string, got: unknown, want: unknown) => { assert.deepEqual(got, want, label); pass++; };
const settle = async () => { await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0)); };
const root = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'myagenda-stability-tests-'));
try {
  const file = path.join(tmp, 'production.cjs');
  await esbuild.build({ stdin: { contents: `export {default as Plugin} from './src/main.ts'; export {openEventEditor} from './src/ui/modals.ts'; export {QuickAddModal} from './src/ui/quick-add-modal.ts'; export {MonthlyNoteStore} from './src/data/note-store.ts'; export {SyncEngine} from './src/sync/engine.ts'; export * from './src/ui/inject.ts'; export * from './src/core/occurrences.ts'; export * from './src/l10n/strings.ts'; export {buildSingleIcs} from './src/sync/ics-build.ts';`, resolveDir: root }, bundle: true, platform: 'node', format: 'cjs', external: ['obsidian'], outfile: file, logLevel: 'silent' });
  const module: any = { exports: {} };
  new Function('require', 'module', 'exports', fs.readFileSync(file, 'utf8'))((id: string) => id === 'obsidian' ? stub : require(id), module, module.exports);
  const m: any = module.exports;
  m.setLang('en', 'en');
  const marker = '> [!todo]+ todo', diary = marker + '\n\n正文\n';
  const a = { eventId: 'a', instanceKey: '["a",""]', title: 'Same name', startTime: '09:00', endTime: '10:00', allDay: false };
  const b = { ...a, eventId: 'b', instanceKey: '["b",""]' };
  const inject = (source: string, items: any[], force = false) => m.applyInjection(source, { marker, items, force, preserveChecked: true }).content;
  const tasks = (source: string) => m.listInjectedTasks(source, marker);
  const first = inject(diary, [a]);
  const renamed = { ...a, title: 'Changed', startTime: '11:00' };
  eq('Rename and reschedule do not inject the same identity twice', tasks(inject(first, [renamed])).length, 1);
  eq('Automatic refresh preserves edits to existing task text', inject(first, [renamed]), first);
  const pair = inject(diary, [a, b]);
  eq('Separate events with the same label remain separate', tasks(pair).length, 2);
  eq('Same-label tasks have distinct action keys', new Set(tasks(pair).map((t: any) => t.key)).size, 2);
  eq('Restart does not duplicate same-label events', inject(pair, [a, b]), pair);
  const hidden = m.skipInjectedTask(pair, marker, tasks(pair)[1].key, [a, b]);
  eq('Skip targets the selected identity', tasks(hidden).map((t: any) => t.eventId), ['a']);
  eq('Skip survives a rename', tasks(inject(hidden, [a, { ...b, title: 'Changed B' }])).map((t: any) => t.eventId), ['a']);
  eq('Restore does not confuse same-label identities', tasks(m.restoreSkippedTask(hidden, marker, tasks(pair)[1].key)).length, 2);
  const checked = pair.replace('[ ] 09:00', '[x] 09:00');
  const rebuilt = inject(checked, [renamed, b], true);
  eq('Renamed event keeps its completion state', tasks(rebuilt).find((t: any) => t.eventId === 'a').row.includes('[x]'), true);
  eq('Completion does not leak to another event with the same title', tasks(rebuilt).find((t: any) => t.eventId === 'b').row.includes('[x]'), false);
  const edited = first.replace('09:00-10:00 Same name', '手动修改的任务文字');
  eq('User-edited task text is preserved without reinjection', inject(edited, [renamed]), edited);
  const legacy = `${marker}\n>>- [x] 09:00-10:00 Same name\n\n正文\n`;
  const migrated = inject(legacy, [a, b]);
  eq('One legacy row only represents one event', tasks(migrated).length, 1);
  eq('Legacy row and new event are idempotent in reverse order', inject(migrated, [b, a]), migrated);
  const hourly = [{ ...a, instanceKey: '["a","2026-12-09T09:00:00"]' }, { ...a, instanceKey: '["a","2026-12-09T10:00:00"]' }];
  const hourlyDiary = inject(diary, hourly);
  eq('Two instances of one recurring event retain distinct tasks', tasks(hourlyDiary).length, 2);
  eq('Same instance received twice is deduplicated', tasks(inject(diary, [a, a])).length, 1);
  const oldMarked = first.replace(/<!--ag2-item:[^>]+-->/, '<!--ag2-item:09%3A00%7CSame%20name-->');
  const oldHidden = m.skipInjectedTask(oldMarked, marker, tasks(oldMarked)[0].key, [a]);
  eq('Historical item keys remain restorable', m.restoreSkippedTask(oldHidden, marker, tasks(oldMarked)[0].key), oldMarked);

  let view: any; const commands = new Map();
  const plugin: any = new m.Plugin();
  plugin.app = { vault: { on: () => ({}) }, fileManager: {}, workspace: { onLayoutReady: () => {} } };
  Object.assign(plugin, { loadData: async () => ({}), loadJournal: async () => {}, registerInjectionControls: () => {}, addSettingTab: () => {}, registerView: (_: string, factory: any) => { view = factory({}); }, addRibbonIcon: () => {}, addCommand: (cmd: any) => commands.set(cmd.id, cmd), registerEvent: () => {}, register: () => {}, restartAutoSync: () => {} });
  await plugin.onload();
  const last = () => modals.at(-1);
  const dates = () => [...last().contentEl.querySelectorAll('input[type="datetime-local"]')];
  const save = () => last().contentEl.querySelector('.ag2-btn-primary').click();
  view.ctx.openEditor(null, '2026-12-09', '09:00', '11:30');
  eq('Real panel wiring preserves selected end time', dates()[1].value, '2026-12-09T11:30'); last().close();
  let saved: any;
  m.openEventEditor({}, null, '2026-12-31', (ev: any) => { saved = ev; }, undefined, {}, '23:30');
  eq('Late-night default rolls into the next year', dates()[1].value, '2027-01-01T00:30'); save(); await settle();
  eq('Saved overnight event has positive duration', new Date(saved.endsAt).getTime() - new Date(saved.startsAt).getTime(), 3600000);
  eq('Overnight event is visible on both days', m.expandOccurrences([saved], new Date('2026-12-31T00:00'), new Date('2027-01-02T00:00')).length, 2);
  m.openEventEditor({}, null, '2026-12-09', () => {}, undefined, {}, '23:00', '00:00');
  eq('Drag ending at midnight uses the following date', dates()[1].value, '2026-12-10T00:00'); last().close();
  let saves = 0;
  m.openEventEditor({}, null, '2026-12-09', () => { saves++; });
  dates()[1].value = '2026-12-09T08:00'; save(); await settle();
  eq('Invalid end time cannot be saved', saves, 0); eq('Invalid range keeps editor open', last().modalEl.isConnected, true);
  dates()[0].value = ''; save(); await settle(); eq('Missing start cannot be saved', saves, 0); last().close();
  for (const before of [true, false]) {
    m.openEventEditor({}, null, '2026-12-09', (ev: any) => { saved = ev; });
    const select = last().contentEl.querySelector('select');
    if (before) { select.value = 'weekly'; select.dispatchEvent(new window.Event('change')); }
    dates()[0].value = '2026-12-11T09:00'; dates()[0].dispatchEvent(new window.Event('change'));
    if (!before) { select.value = 'weekly'; select.dispatchEvent(new window.Event('change')); }
    const originalEnd = dates()[1].value;
    save(); await settle();
    eq('An earlier end remains visible for correction', [last().modalEl.isConnected, dates()[1].value], [true, originalEnd]);
    dates()[1].value='2026-12-11T10:00'; dates()[1].dispatchEvent(new window.Event('change'));
    save(); await settle(); eq('Weekly preset follows the edited date regardless of input order', saved.repeats.rule, 'FREQ=WEEKLY;BYDAY=FR');
    eq('Explicit end correction survives save', saved.endsAt, '2026-12-11T10:00:00');
  }
  const custom = { ...saved, repeats: { rule: 'FREQ=WEEKLY;BYDAY=MO,WE' } };
  m.openEventEditor({}, custom, '2026-12-11', (ev: any) => { saved = ev; });
  dates()[1].value = '2026-12-12T10:00'; dates()[0].value = '2026-12-12T09:00'; dates()[0].dispatchEvent(new window.Event('change')); save(); await settle();
  eq('Custom recurrence is not rewritten as a preset', saved.repeats.rule, custom.repeats.rule);
  let rejectEditor: any;
  const failedEditor = new Promise((_, reject) => { rejectEditor = reject; });
  m.openEventEditor({}, null, '2026-12-09', () => { saves++; return failedEditor; });
  const regular = last(); regular.contentEl.querySelector('.ag2-f-title').value = 'Keep my draft'; const count = saves;
  save(); save(); eq('Normal editor prevents duplicate submission', saves - count, 1);
  rejectEditor(Error('disk failed')); await settle();
  eq('Failed normal save retains draft and modal', [regular.contentEl.querySelector('.ag2-f-title').value, regular.modalEl.isConnected], ['Keep my draft', true]); regular.close();
  m.openEventEditor({}, saved, '2026-12-09', () => {}, () => { throw Error('Must not delete'); });
  const parent = last(), noticeCount = notices.length; parent.contentEl.querySelector('.ag2-danger').click(); last().close(); await settle();
  eq('Cancelling deletion keeps editor open', parent.modalEl.isConnected, true); eq('Cancelling deletion is not reported as a failed save', notices.length, noticeCount); parent.close();

  let rejectWrite: any, resolveWrite: any; const written: any[] = [];
  let pending: Promise<void> = new Promise((_, reject) => { rejectWrite = reject; });
  plugin.saveEventsList = (events: any[]) => { written.push(events[0]); return pending; };
  commands.get('quick-add').callback(); const quick = last(), input = quick.contentEl.querySelector('input');
  input.value = '明天9点开会'; input.dispatchEvent(new window.Event('input'));
  const quickSave = quick.contentEl.querySelector('.ag2-btn-primary'), beforeNotices = notices.length;
  quickSave.click(); quickSave.click(); input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' })); await settle();
  eq('Quick add waits for the real plugin save', quick.modalEl.isConnected, true);
  eq('Quick add has no premature success notice', notices.length, beforeNotices);
  eq('Click and Enter cannot submit twice', written.length, 1);
  rejectWrite(Error('disk failed')); await settle();
  eq('Quick add failure keeps input', input.value, '明天9点开会'); eq('Quick add failure keeps modal', quick.modalEl.isConnected, true);
  eq('Quick add can retry after failure', quickSave.disabled, false);
  pending = new Promise(resolve => { resolveWrite = resolve; }); quickSave.click(); await settle();
  eq('Retry keeps the same event identity', written[1].id, written[0].id); resolveWrite(); await settle();
  eq('Successful quick add closes after disk write', quick.modalEl.isConnected, false);
  eq('Success is announced after disk write', notices.at(-1), m.t('quickadd.saved', { title: written[1].title }));

  const route = { id: 'c', url: 'https://example.invalid/c/', name: 'Test', category: '', auth: { user: 'test', pass: 'test' } };
  const old = { id: 'e', title: 'Before', startsAt: '2026-12-09T09:00:00', endsAt: '2026-12-09T10:00:00', isAllDay: false };
  const fresh = { ...old, title: 'During snapshot' };
  const xml = (text: string) => `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${text}</d:multistatus>`;
  const probe = (token: string, href = route.url, status = 200) => xml(`<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:sync-token>${token}</d:sync-token></d:prop><d:status>HTTP/1.1 ${status} Result</d:status></d:propstat></d:response>`);
  const resource = (ev: any, etag: string, body = true) => `<d:response><d:href>${route.url}e.ics</d:href><d:propstat><d:prop><d:getetag>${etag}</d:getetag>${body ? `<c:calendar-data><![CDATA[${m.buildSingleIcs(ev)}]]></c:calendar-data>` : ''}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const response = (text: string, status = 207) => ({ text, status, headers: {} });
  const fixture = () => {
    const files = new Map<string, string>(), journal = { version: 2, calendars: {} as any, events: {} as any };
    const notes = new m.MonthlyNoteStore({ readText: async (p: string) => files.get(p) ?? null, writeText: async (p: string, value: string) => { files.set(p, value); }, ensureDir: async () => {}, listFiles: async () => [...files.keys()], remove: async (p: string) => { files.delete(p); } }, 'Agenda');
    const calls: any[] = [];
    const run = (http: any) => new m.SyncEngine({ notes, journal, routes: [route], http: async (opts: any) => { calls.push(opts); return http(opts); }, saveJournal: async () => {}, askConflict: async () => null, notify: () => {}, sleep: async () => {} }).run();
    return { journal, notes, calls, run };
  };
  const f = fixture();
  await f.run((opts: any) => response(opts.method === 'PROPFIND' ? probe('before-snapshot') : xml(resource(old, 'v1'))));
  eq('Cursor is obtained before the full snapshot', f.calls.map(c => c.method), ['PROPFIND', 'REPORT']);
  eq('Full scan persists the pre-snapshot cursor', f.journal.calendars.c.syncToken, 'before-snapshot');
  eq('Initial snapshot preserves event content', (await f.notes.loadAll()).events[0].title, 'Before');
  f.calls.length = 0;
  await f.run((opts: any) => response(opts.body.includes('sync-collection') ? xml(resource(fresh, 'v2', false) + '<d:sync-token>after-change</d:sync-token>') : xml(resource(fresh, 'v2'))));
  eq('Subsequent sync uses incremental discovery', f.calls[0].body.includes('sync-collection'), true);
  eq('Changes during the snapshot are pulled on the next sync', (await f.notes.loadAll()).events[0].title, 'During snapshot');
  eq('Incremental cursor advances after applying changes', f.journal.calendars.c.syncToken, 'after-change');
  for (const unsupported of [response('', 403), response('invalid xml'), response(probe('bad', 'https://example.invalid/other/')), response(probe('bad', route.url, 404))]) {
    const x = fixture(); await x.run((opts: any) => opts.method === 'PROPFIND' ? unsupported : response(xml(resource(old, 'v1'))));
    eq('Unsupported or invalid token probes do not prevent full sync', (await x.notes.loadAll()).events[0].title, 'Before');
    eq('Untrusted token is not saved', x.journal.calendars.c?.syncToken, undefined);
  }
  const broken = fixture(), snapshot = JSON.stringify(broken.journal);
  await assert.rejects(broken.run((opts: any) => response(opts.method === 'PROPFIND' ? probe('unsafe') : xml(resource(old, 'v1', false)))), /不完整/); pass++;
  eq('Incomplete full snapshot cannot advance a new cursor', JSON.stringify(broken.journal), snapshot);
  const invalid = fixture(); invalid.journal.calendars.c = { url: route.url, syncToken: 'expired' };
  await invalid.run((opts: any) => opts.body.includes('sync-collection') ? response('', 403) : response(opts.method === 'PROPFIND' ? probe('replacement') : xml(resource(old, 'v1'))));
  eq('Expired token can recover into a new incremental cursor', invalid.journal.calendars.c.syncToken, 'replacement');
  const pendingConflict = fixture(); await pendingConflict.notes.writeMonth('2026-12', [{ ...old, title: 'Local draft' }]);
  pendingConflict.journal.events.e = { calendarId: 'c', href: route.url + 'e.ics', etag: 'old', pushedFingerprint: 'dirty', state: 'synced' };
  await pendingConflict.run((opts: any) => response(opts.method === 'PROPFIND' ? probe('deferred') : xml(resource(fresh, 'new'))));
  eq('Dismissed conflict does not advance snapshot cursor', pendingConflict.journal.calendars.c, undefined);
  eq('Dismissed conflict preserves local draft', (await pendingConflict.notes.loadAll()).events[0].title, 'Local draft');
  console.log(`Stability regression tests: ${pass} passed, 0 failed`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); dom.window.close(); }
