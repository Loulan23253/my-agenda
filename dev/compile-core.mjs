import path from "node:path";
import { buildSync } from "esbuild";

export function compile(root) {
  const source = buildSync({
    stdin: { contents: 'export {expandOccurrences} from "./src/core/occurrences";export {dueReminders} from "./src/kernel/reminders";export {parseIcsToEvents} from "./src/sync/ical";export {applyInjection} from "./src/ui/inject";', resolveDir: root },
    write: false, minify: true, target: "es2020", platform: "node", format: "cjs", bundle: true,
    nodePaths: [path.resolve("node_modules")],
  });
  const mod = { exports: {} };
  new Function("module", source.outputFiles[0].text)(mod);
  return mod.exports;
}
