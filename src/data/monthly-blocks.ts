import { parseMonthlyNote, type NoteBlock } from "./note-format";

// The cache owns only parser output, never CalendarEvents or caller-owned arrays.
// Still compare actual file contents on every read, including external edits with
// unchanged sizes/timestamps. Writes and conflict detection always use fresh text.
export class MonthlyBlocks {
  private readonly entries = new Map<string, { text: string; blocks: NoteBlock[]; cost: number }>();
  private size = 0;

  read(path: string, text: string): NoteBlock[] {
    const hit = this.entries.get(path);
    if (hit?.text === text) return hit.blocks;
    if (hit) this.drop(path);
    const { blocks } = parseMonthlyNote(text);
    // Charge per block as well as text, so many very short headings are bounded.
    const cost = text.length + blocks.length * 256;
    // Sequential scans beyond the budget must not evict every useful entry.
    if (blocks.length && this.size + cost <= 2_000_000 && this.entries.size < 128) {
      this.entries.set(path, { text, blocks, cost });
      this.size += cost;
    }
    return blocks;
  }

  drop(path: string): void {
    const old = this.entries.get(path);
    if (old) {
      this.size -= old.cost;
      this.entries.delete(path);
    }
  }

  prune(paths: string[]): void {
    const live = new Set(paths);
    for (const path of this.entries.keys()) if (!live.has(path)) this.drop(path);
  }
}
