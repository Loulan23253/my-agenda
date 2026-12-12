// In-memory file adapter: timings include parsing and merge, not device I/O.
import { buildSync } from "esbuild";
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import path from "node:path";
if (!process.argv[2]) throw Error("node dev/benchmark-store.mjs <previous source>");
function build(root) {
  const bundle = buildSync({
    entryPoints: [path.resolve(root, "src/data/note-store.ts")],
    bundle: true, write: false, minify: true, format: "cjs", platform: "node", target: "es2020"
  });
  const mod = { exports: {} };
  new Function("module", bundle.outputFiles[0].text)(mod);
  return mod.exports.MonthlyNoteStore;
}
const versions = [build(process.argv[2]), build(".")];
for (const [months, perMonth] of [[33, 5], [60, 50]]) {
  const files = new Map();
  for (let i = 0; i < months; i++) {
    const month = new Date(Date.UTC(2023, i, 1)).toISOString().slice(0, 7);
    const contents = Array.from({ length: perMonth }, (_, j) => [
      "## Meeting " + j, "- id:: " + i + "-" + j, "- starts:: " + month + "-11T10:00:00", "- ends:: " + month + "-11T11:00:00",
      "- remind:: 10,30", "- category:: Test", j % 4 === 0 ? "- repeat:: FREQ=WEEKLY" : "", "", "Fixture", "",
    ].join("\n")).join("\n");
    files.set("Test/" + month + ".md", contents);
  }
  const [key] = files.keys(), original = files.get(key);
  const io = { listFiles: async () => [...files.keys()], readText: async p => files.get(p) };
  const stores = versions.map(C => new C(io, "Test"));
  for (const mode of ["new", "same", "one changed"]) {
    const run = async (v, i) => {
      if (mode === "one changed") files.set(key, original.replace("Meeting 0", "Meeting " + (i % 2 ? "A" : "B")));
      return (mode === "new" ? new versions[v](io, "Test") : stores[v]).loadAll();
    };
    for (let i = 0; i < 3; i++) assert.deepStrictEqual(await run(0, i), await run(1, i));
    const raw = [[], []], calls = perMonth === 5 ? 12 : 4;
    for (let i = 0; i < 9; i++) for (const v of [i % 2, 1 - i % 2]) {
      let last;
      const start = performance.now();
      for (let j = 0; j < calls; j++) last = await run(v, j);
      raw[v].push((performance.now() - start) / calls);
      assert.equal(last.events.length, months * perMonth);
      if (mode === "one changed") assert.equal(last.events[0].title, "Meeting A");
    }
    const [baseMs, newMs] = raw.map(a => [...a].sort((a, b) => a - b)[4]);
    console.log(JSON.stringify({ months, perMonth, mode, baseMs, newMs, speedup: baseMs / newMs, raw }));
  }
}
