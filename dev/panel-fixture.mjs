// Run a registered view on a memory-only host. No credentials, vault access or network.
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", { pretendToBeVisual: true });
const { window } = dom;
const { document } = window;
Object.assign(globalThis, { window, document });
function element(tag, opts = {}) {
  const node = document.createElement(tag);
  node.className = opts.cls ?? "";
  node.textContent = opts.text ?? "";
  for (const key of ["type", "value", "placeholder"]) if (key in opts) node[key] = opts[key];
  return node;
}
Object.assign(window.HTMLElement.prototype, {
  createEl(t, o) { const el = element(t, o); this.append(el); return el; },
  createDiv(o) { return this.createEl("div", o); },
  createSpan(o) { return this.createEl("span", o); },
  addClass(...names) { this.classList.add(...names); },
  removeClass(...names) { this.classList.remove(...names); },
  toggleClass(name, active) { this.classList.toggle(name, active); },
  setAttr(k, v) { this.setAttribute(k, v); },
  setText(s) { this.textContent = s; },
  empty() { this.replaceChildren(); },
  setCssProps(o) { for (const [k, v] of Object.entries(o)) this.style.setProperty(k, v); },
});
Object.assign(globalThis, { createDiv: o => element("div", o), createSpan: o => element("span", o) });
const noop = () => { };
const stub = { ...require("./obsidian-cjs-stub.cjs"), ItemView: class { contentEl = element("div"); async onClose() { } } };
export async function panel(file, events) {
  const mod = { exports: {} };
  const code = file ? fs.readFileSync(file, "utf8") : buildSync({
    entryPoints: ["src/main.ts"], bundle: true, platform: "node", format: "cjs", write: false, external: ["obsidian"],
  }).outputFiles[0].text;
  new Function("module", "exports", "require", code)(mod, mod.exports, id => id === "obsidian" ? stub : require(id));
  let factory;
  const plugin = Object.assign(new mod.exports.default(), {
    app: { vault: { on: noop }, workspace: { onLayoutReady: noop } },
    loadData: async () => ({ lang: "zh", folder: "Fixture" }), loadJournal: noop, addSettingTab: noop,
    registerInjectionControls: noop, registerView: (_, make) => { factory = make; },
    addRibbonIcon: noop, addCommand: noop, registerEvent: noop, register: noop, restartAutoSync: noop,
  });
  await plugin.onload();
  const view = factory({});
  view.tab = "month";
  view.anchor = new Date(2026, 11, 7, 12);
  view.ctx.today = () => new Date(view.anchor);
  view.ctx.loadEvents = async () => events;
  document.body.append(view.contentEl);
  await view.onOpen();
  return view;
}
export { window };
