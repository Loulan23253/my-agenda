import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'MutationObserver']) (globalThis as any)[name] = dom.window[name];
let pass = 0;
const eq = (message: string, actual: unknown, expected: unknown) => { assert.deepEqual(actual, expected, message); pass++; };
const settle = async () => { await new Promise(resolve => setTimeout(resolve, 0)); await new Promise(resolve => setTimeout(resolve, 0)); };
const element = (tag: string, options: any = {}) => {
  const el: any = document.createElement(tag);
  if (options.cls) el.className = options.cls;
  if (options.text !== undefined) el.textContent = options.text;
  for (const name of ['type', 'value', 'placeholder']) if (options[name] !== undefined) el[name] = options[name];
  for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, String(value));
  return el;
};
const proto: any = dom.window.HTMLElement.prototype;
proto.createEl = function(tag: string, options: any) { const child = element(tag, options); this.append(child); return child; };
proto.createDiv = function(options: any) { return this.createEl('div', options); };
proto.createSpan = function(options: any) { return this.createEl('span', options); };
proto.empty = function() { this.replaceChildren(); };
proto.setText = function(value: string) { this.textContent = value; };
proto.addClass = function(...classes: string[]) { this.classList.add(...classes); };
proto.removeClass = function(...classes: string[]) { this.classList.remove(...classes); };
proto.toggleClass = function(cls: string, value: boolean) { this.classList.toggle(cls, value); };
proto.setAttr = function(name: string, value: string) { this.setAttribute(name, value); };
proto.setCssProps = function(props: Record<string, string>) { for (const [key, value] of Object.entries(props)) this.style.setProperty(key, value); };
(globalThis as any).createDiv = (options: any) => element('div', options);
(globalThis as any).createSpan = (options: any) => element('span', options);
const notices: string[] = []; const modals: any[] = [];
let modernApi = false;
class Modal {
  app: any; modalEl = element('div'); titleEl = this.modalEl.createDiv(); contentEl = this.modalEl.createDiv();
  constructor(app: any) { this.app = app; }
  open() { document.body.append(this.modalEl); modals.push(this); (this as any).onOpen?.(); }
  close() { this.modalEl.remove(); (this as any).onClose?.(); }
}
class Setting {
  settingEl: any; nameEl: any; descEl: any; controlEl: any;
  constructor(parent: any) { this.settingEl = parent.createDiv({ cls: 'setting-item' }); this.nameEl = this.settingEl.createDiv({cls:'setting-item-name'}); this.descEl = this.settingEl.createDiv(); this.controlEl = this.settingEl.createDiv(); }
  setName(value: string) { this.nameEl.textContent = value; return this; }
  setDesc(value: string) { this.descEl.textContent = value; return this; }
  setHeading() { return this; } setClass() { return this; }
  addText(callback: any) { const input = this.controlEl.createEl('input'); const c = { inputEl: input, setValue(value: string) { input.value = value; return this; }, setPlaceholder(value: string) { input.placeholder = value; return this; }, onChange(fn: any) { input.addEventListener('input', () => void fn(input.value)); return this; } }; callback(c); return this; }
  addDropdown(callback: any) { const select = this.controlEl.createEl('select'); const c = { addOption(value: string, text: string) { select.createEl('option', {value,text}); return this; }, setValue(value: string) { select.value = value; return this; }, onChange(fn: any) { select.addEventListener('change', () => void fn(select.value)); return this; } }; callback(c); return this; }
  addToggle(callback: any) { const input = this.controlEl.createEl('input', {type:'checkbox'}); callback({ setValue(value: boolean) { input.checked = value; return this; }, onChange(fn: any) { input.addEventListener('change', () => void fn(input.checked)); return this; } }); return this; }
  addButton(callback: any) { const button = this.controlEl.createEl('button'); const c = { setButtonText(value: string) { button.textContent = value; return this; }, setDisabled(value: boolean) { button.disabled = value; return this; }, setCta() {return this;}, onClick(fn: any) {button.addEventListener('click',()=>void fn());return this;} }; callback(c); return this; }
  addExtraButton(callback: any) { const button = this.controlEl.createEl('button'); const c = { setIcon(value: string) { button.dataset.icon = value; return this; }, setTooltip(value: string) {button.title = value;return this;}, onClick(fn: any) {button.addEventListener('click',()=>void fn());return this;} }; callback(c); return this; }
}
const stub: any = {
  Modal, Setting, requireApiVersion: () => modernApi, getLanguage: () => 'de',
  Notice: class { constructor(message: string) { notices.push(message); } },
  Plugin: class {}, PluginSettingTab: class { app: any; containerEl = element('div'); updates = 0; constructor(app: any) {this.app=app;} update() {this.updates++;} },
  ItemView: class { contentEl=element('div'); async onClose() {} }, WorkspaceLeaf: class {}, TFile: class {}, TAbstractFile: class {}, MarkdownRenderChild: class {}, MarkdownView: class {},
  setIcon(el: any) {el.createSpan();}, editorInfoField: {}, requestUrl() {throw Error('Unexpected network request');},
};
const root = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'myagenda-issue-tests-'));
try {
  const file = path.join(tmp,'suite.cjs');
  await esbuild.build({ stdin: { contents: 'export {default as Plugin} from "./src/main.ts";export {SettingsTab} from "./src/kernel/settings-tab.ts";export {AgendaPanelView} from "./src/ui/panel.ts";export * from "./src/kernel/dates.ts";export * from "./src/kernel/settings.ts";export * from "./src/kernel/sync-config.ts";export * from "./src/l10n/strings.ts";', resolveDir: root }, bundle:true,platform:'node',format:'cjs',external:['obsidian'],outfile:file,logLevel:'silent' });
  const module: any = {exports:{}}; new Function('require','module','exports',fs.readFileSync(file,'utf8'))((id: string)=>id==='obsidian'?stub:require(id),module,module.exports);
  const m: any = module.exports;
  const settings = (changes: any = {}) => ({...m.DEFAULTS,calendars:[],categoryColors:{},syncHistory:[],...changes});
  const date = new Date(2026,10,20); const timestamp = date.getTime();
  eq('English month',m.formatTitle('month',date,'en'),'November 2026');
  eq('English day',m.formatTitle('day',date,'en'),'November 20, 2026');
  eq('English statistics',m.formatTitle('stats',date,'en'),'November 2026');
  eq('Chinese day stays Chinese',m.formatTitle('day',date,'zh'),'2026年11月20日');
  eq('German day',m.formatTitle('day',date,'de-DE'),'20. November 2026');
  eq('Week starts Monday',m.formatTitle('week',date,'en',1),'Nov 16 – Nov 22');
  eq('Week starts Sunday',m.formatTitle('week',date,'en',0),'Nov 15 – Nov 21');
  eq('Formatting does not change event dates',date.getTime(),timestamp);
  eq('Auto supports German dates',m.resolveDateLocale(settings(),'de-DE'),'de-DE');
  eq('Explicit English wins over German app',m.resolveDateLocale(settings({lang:'en'}),'de'),'en');
  eq('Invalid locale falls back safely',m.resolveDateLocale(settings(),'!invalid'),'en');
  eq('German UI text remains English fallback',m.resolveLang(settings(),'de'),'en');
  eq('German weekday labels',m.weekdayLabels('de-DE')[0],'So');
  const valid = settings({provider:'caldav',user:'test',password:'fixture',calendars:[{id:'c',name:'Personal',url:'https://calendar.example.com/personal/',category:'Personal',enabled:true}]});
  for (const [data,issue] of [[settings(),'notice.noProvider'],[settings({provider:'icloud'}),'notice.needCreds'],[settings({provider:'caldav',user:'x',password:'y'}),'notice.needCalendars'],[settings({provider:'ics'}),'notice.needIcsUrl'],[settings({provider:'ics',icsUrl:'not a URL'}),'notice.invalidSyncUrl'],[valid,null],[{...valid,calendars:valid.calendars.map((c:any)=>({...c,enabled:false}))},'notice.needCalendars']]) eq('Specific sync setup validation',m.syncConfigurationIssue(data),issue);
  m.setLang('en','en'); let opened = 0;
  const plugin: any = Object.create(m.Plugin.prototype); Object.assign(plugin,{settings:settings(),syncInFlight:false,openSyncSettings(){opened++;},refreshPanels(){}});
  await plugin.syncNow(); eq('Manual sync opens setup',opened,1); eq('Manual sync explains local-only mode',notices.at(-1),m.t('notice.noProvider'));
  const noticeCount = notices.length; await plugin.syncNow(true, false); eq('Saving local events does not prompt setup',opened,1); await plugin.syncNow(false); eq('Automatic sync never opens setup',opened,1); eq('Automatic sync has no repeated setup notices',notices.length,noticeCount);
  const view: any = Object.create(m.AgendaPanelView.prototype); Object.assign(view,{contentEl:element('div'),tab:'day',anchor:date,searchQuery:'',searchFocused:false,hiddenCats:new Set(),ctx:{settings:()=>settings(),provider:()=> 'none',today:()=>new Date(2026,10,1),syncStatus:()=> 'idle',pendingLocal:()=>0,loadEvents:async()=>[],syncNow:()=>{opened++;}}});
  document.body.append(view.contentEl); await view.render(); await settle();
  eq('Actual panel has English day heading',view.contentEl.querySelector('.ag2-largetitle').textContent,'November 20, 2026');
  eq('Unconfigured sync button offers setup',view.contentEl.querySelector('.ag2-syncbtn').textContent,m.t('panel.configureSync'));
  view.contentEl.querySelector('.ag2-syncbtn').click(); eq('Setup button remains clickable',opened,2);
  view.contentEl.querySelector('.ag2-syncbtn').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter'}));eq('Keyboard can open setup',opened,3);
  m.setLang('en','de-DE');view.tab='stats';await view.render();await settle();eq('Actual statistics title follows German locale',view.contentEl.querySelector('.ag2-largetitle').textContent,'November 2026');
  view.tab='month';view.anchor=new Date(2026,9,20);await view.render();await settle();eq('Actual month title follows German locale',view.contentEl.querySelector('.ag2-month-name').textContent,'Oktober');
  view.tab='week';view.anchor=date;await view.render();await settle();eq('Week grid weekdays follow German locale',view.contentEl.querySelector('.ag2-grid-colhead').textContent,'Mo 16');
  m.setLang('en');let saves=0;let failSave=false;let linked=false;let discoveries=0;let setupOpens=0;
  const host = element('div'); const account: any = {register() {}, settings:settings({provider:'caldav'}),manifest:{version:'test'},saveSettings:async()=>{if(failSave)throw Error('save failed');saves++;},refreshPanels(){},calendarHasSyncHistory:()=>linked,discover(){discoveries++;},openSyncSettings(){setupOpens++;}};
  const tab: any = new m.SettingsTab({},account);tab.renderSyncSetup(host);
  const button = (container: any, text: string) => [...container.querySelectorAll('button')].find((b:any)=>b.textContent===text) as HTMLButtonElement;
  const field = (container: any, name: string) => [...container.querySelectorAll('.setting-item')].find((e:any)=>e.querySelector('.setting-item-name').textContent===name)?.querySelector('input') as HTMLInputElement;
  const input = (el: HTMLInputElement,value: string) => {el.value=value;el.dispatchEvent(new dom.window.Event('input'));};
  button(host,m.t('settings.addCalendar')).click();let modal=modals.at(-1);
  eq('CalDAV add opens connection editor',!!modal.contentEl.querySelector('input'),true);
  button(modal.contentEl,m.t('editor.save')).click();await settle();eq('Empty name never creates a calendar',account.settings.calendars.length,0);
  input(field(modal.contentEl,m.t('settings.calendarName')),'Personal');input(field(modal.contentEl,m.t('settings.calUrl')),'bad');button(modal.contentEl,m.t('editor.save')).click();await settle();eq('Invalid URL never creates a calendar',account.settings.calendars.length,0);
  input(field(modal.contentEl,m.t('settings.calUrl')),'https://calendar.example.com/personal/');input(field(modal.contentEl,m.t('editor.field.category')),'Private');button(modal.contentEl,m.t('editor.save')).click();await settle();
  eq('Added calendar is enabled',account.settings.calendars[0].enabled,true);eq('Added calendar keeps URL',account.settings.calendars[0].url,'https://calendar.example.com/personal/');eq('Added calendar keeps category',account.settings.calendars[0].category,'Private');eq('Configuration never discovers or syncs automatically',discoveries,0);
  const calendar=account.settings.calendars[0];const savedId=calendar.id;const before=JSON.stringify(calendar);
  host.querySelector('button[data-icon=pencil]').click();modal=modals.at(-1);input(field(modal.contentEl,m.t('settings.calendarName')),'Changed');button(modal.contentEl,m.t('editor.cancel')).click();eq('Cancel preserves connection',JSON.stringify(calendar),before);
  host.querySelector('button[data-icon=pencil]').click();modal=modals.at(-1);input(field(modal.contentEl,m.t('settings.calendarName')),'Renamed');button(modal.contentEl,m.t('editor.save')).click();await settle();eq('Edit preserves stable calendar identity',calendar.id,savedId);eq('Edit saves name',calendar.name,'Renamed');
  linked=true;host.querySelector('button[data-icon=pencil]').click();modal=modals.at(-1);eq('Linked calendar URL is protected',field(modal.contentEl,m.t('settings.calUrl')).readOnly,true);input(field(modal.contentEl,m.t('settings.calUrl')),'https://another.example.com/');button(modal.contentEl,m.t('editor.save')).click();await settle();eq('Linked URL cannot redirect existing event resources',calendar.url,'https://calendar.example.com/personal/');
  button(host,m.t('settings.addCalendar')).click();modal=modals.at(-1);input(field(modal.contentEl,m.t('settings.calendarName')),'Other');input(field(modal.contentEl,m.t('settings.calUrl')),calendar.url);button(modal.contentEl,m.t('editor.save')).click();await settle();eq('Duplicate URL is rejected',account.settings.calendars.length,1);button(modal.contentEl,m.t('editor.cancel')).click();
  const configBefore=JSON.stringify(account.settings);button(host,m.t('settings.addCalendar')).click();modal=modals.at(-1);input(field(modal.contentEl,m.t('settings.calendarName')),'Failed');input(field(modal.contentEl,m.t('settings.calUrl')),'https://calendar.example.com/failed/');failSave=true;button(modal.contentEl,m.t('editor.save')).click();await settle();eq('Failed settings write rolls back new connection',JSON.stringify(account.settings),configBefore);failSave=false;modal.close();
  modernApi=true;const definitions=tab.getSettingDefinitions().flatMap((group:any)=>group.items||[]);const caldav=definitions.find((entry:any)=>entry.name===m.t('settings.addCalendar'));eq('Modern settings expose CalDAV management',caldav.visible(),true);const setting=new Setting(element('div'));caldav.render(setting);button(setting.settingEl,m.t('panel.configureSync')).click();eq('Modern settings open shared setup',setupOpens,1);
  await tab.setControlValue('provider','none');eq('Modern provider change persists',account.settings.provider,'none');eq('Modern provider visibility refreshes',tab.updates,1);eq('Provider getter stays read-only',tab.getControlValue('provider'),'none');
  eq('Missing URL is not valid',m.isCalendarUrl(''),false);eq('Non HTTP calendar URL is rejected',m.isCalendarUrl('file:///calendar.ics'),false);
  await view.onClose();console.log(`Issue regression tests: ${pass} passed, 0 failed`);
} finally {fs.rmSync(tmp,{recursive:true,force:true});dom.window.close();}
