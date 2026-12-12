/**
 * 自然语言快速添加解析器:纯函数、零 Obsidian 依赖(可在 Node 中直接自测)。
 *
 * 思路:对输入按「日期 → 全天 → 时刻 → 时长」的优先级扫描短语,命中即从原文
 * 中"消费"掉(记录区间),剩余文本经清理后作为标题。含 ASCII 数字/字母的短语
 * 要求匹配点落在词边界附近(紧邻字符不能是 [0-9A-Za-z]),避免误伤标题文字。
 */

import { addDays, dateKey, startOfDay } from "../kernel/dates";

export interface QuickAddParse {
  /** YYYY-MM-DD(无日期短语时默认今天)。 */
  dateKey: string;
  /** HH:MM;无时刻短语 → undefined(全天)。 */
  startHHMM?: string;
  /** Explicit schedule-position ISO date that could not be used. Never save this parse. */
  rejectedScheduleDate?: string;
  /** An explicit range cannot start at end-of-day 24:00; do not use a fallback date/time. */
  rejectedEndOfDayStart?: true;
  /** 有时刻且识别出时长时提供;未提供时调用方默认 60。 */
  durationMin?: number;
  allDay: boolean;
  /** 剩余文本(清理分隔符后);为空时 parseQuickAdd 返回 null。 */
  title: string;
  /** 命中的日期/时刻/时长短语(调试与预览用)。 */
  hits: string[];
  /** @地点 短语提取(可选)。 */
  place?: string;
  /** #分类 短语提取(可选)。 */
  category?: string;
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                             */
/* ------------------------------------------------------------------ */

const ASCII_WORD = /[0-9A-Za-z]/;

/** 已消费的原文区间(半开区间 [start, end))。 */
interface Span {
  start: number;
  end: number;
}

/** 汉字数字 → 数值(支持 1–99 的常用写法:三、十、十二、二十三)。 */
function cjkNum(s: string): number | null {
  const u: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const d = (c: string): number | null => u[c] ?? null;
  if (s.length === 1) return s === "十" ? 10 : d(s);
  if (s.length === 2) {
    if (s[0] === "十") { const x = d(s[1]); return x == null ? null : 10 + x; }
    if (s[1] === "十") { const t = d(s[0]); return t == null ? null : t * 10; }
    return null;
  }
  if (s.length === 3 && s[1] === "十") {
    const t = d(s[0]);
    const x = d(s[2]);
    return t == null || x == null ? null : t * 10 + x;
  }
  return null;
}

function parseNumToken(tok: string): number | null {
  if (/^\d{1,2}$/.test(tok)) return Number.parseInt(tok, 10);
  return cjkNum(tok);
}

/**
 * 在 s 中找出第一个满足以下条件的匹配并标记为已消费:
 * 1) 不与已消费区间重叠;
 * 2) 词边界成立——若匹配首/尾是 ASCII 字母数字,其紧邻外侧字符不得也是字母数字;
 * 3) 可选的 check 通过(用于"去年""第 N 点"等上下文否决)。
 */
function takeMatch(
  s: string,
  re: RegExp,
  taken: Span[],
  check?: (m: RegExpExecArray, start: number) => boolean,
): RegExpExecArray | null {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  for (let m = g.exec(s); m !== null; m = g.exec(s)) {
    if (m[0].length === 0) {
      g.lastIndex++;
      continue;
    }
    const start = m.index;
    const end = start + m[0].length;
    const overlap = taken.some((t) => start < t.end && end > t.start);
    const first = m[0][0];
    const last = m[0][m[0].length - 1];
    const bounded =
      !(start > 0 && ASCII_WORD.test(first) && ASCII_WORD.test(s[start - 1])) &&
      !(end < s.length && ASCII_WORD.test(last) && ASCII_WORD.test(s[end]));
    if (!overlap && bounded && (!check || check(m, start))) {
      taken.push({ start, end });
      return m;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 日期短语                                                            */
/* ------------------------------------------------------------------ */

const DOW_ORD: Record<string, number> = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6 };

function findDate(input: string, now: Date, taken: Span[]): { key: string; hit: string } | null {
  const base = startOfDay(now);
  const valid = (y: number, mo: number, d: number): boolean => {
    const dt = new Date(y, mo - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
  };
  const fromYMD = (y: number, mo: number, d: number): string => dateKey(new Date(y, mo - 1, d));
  // MM-DD 不得被数字或连字符夹住(否则会咬进 2026-10-01 / 10-01-2)
  const noDashAround = (m: RegExpExecArray, start: number): boolean => {
    const end = start + m[0].length;
    return (
      !(start > 0 && /[0-9-]/.test(input[start - 1])) &&
      !(end < input.length && /[0-9-]/.test(input[end]))
    );
  };

  // 1) YYYY-MM-DD / YYYY年M月D日
  let m = takeMatch(input, /(\d{4})[-年](\d{1,2})[-月](\d{1,2})日?/, taken, (mm) =>
    valid(+mm[1], +mm[2], +mm[3]),
  );
  if (m) return { key: fromYMD(+m[1], +m[2], +m[3]), hit: m[0] };

  // 2) MM-DD(年份取 now)
  m = takeMatch(input, /(\d{1,2})-(\d{1,2})/, taken, (mm, start) =>
    valid(now.getFullYear(), +mm[1], +mm[2]) && noDashAround(mm, start),
  );
  if (m) return { key: fromYMD(now.getFullYear(), +m[1], +m[2]), hit: m[0] };

  // 3) (明年|今年)?M月D日;"去年"前缀不命中
  m = takeMatch(input, /(明年|今年)?\s*(\d{1,2})月\s*(\d{1,2})日/, taken, (mm, start) => {
    if (start >= 2 && input.slice(start - 2, start) === "去年") return false;
    if (start > 0 && /\d/.test(input[start - 1])) return false;
    const y = mm[1] === "明年" ? now.getFullYear() + 1 : now.getFullYear();
    return valid(y, +mm[2], +mm[3]);
  });
  if (m) {
    const y = m[1] === "明年" ? now.getFullYear() + 1 : now.getFullYear();
    return { key: fromYMD(y, +m[2], +m[3]), hit: m[0] };
  }

  // 4) 大后天(先于"后天")/后天(前邻"明"时跳过,如"明后天")/明天/今天
  const rel: { re: RegExp; off: number; guard?: (start: number) => boolean }[] = [
    { re: /大后天/, off: 3 },
    { re: /后天/, off: 2, guard: (s) => !(s > 0 && input[s - 1] === "明") },
    { re: /明天/, off: 1 },
    { re: /今天/, off: 0 },
  ];
  for (const { re, off, guard } of rel) {
    const mm = takeMatch(input, re, taken, guard ? (_mm, start) => guard(start) : undefined);
    if (mm) return { key: dateKey(addDays(base, off)), hit: mm[0] };
  }

  // 5) 下(周|礼拜|星期)X → 下一周的该星期
  const todayOrd = (now.getDay() + 6) % 7; // 周一=0 … 周日=6
  m = takeMatch(input, /下\s*(?:周|礼拜|星期)\s*([一二三四五六日天])/, taken);
  if (m) {
    const delta = (DOW_ORD[m[1]] ?? 0) - todayOrd + 7;
    return { key: dateKey(addDays(base, delta)), hit: m[0] };
  }

  // 6) (本|这)?(周|礼拜|星期)X → 本周该星期;已过(周一为首)则顺延下周。
  //    紧邻前缀为 上/下/每 时否决(上周五/每周五例会不是单次日程)。
  m = takeMatch(input, /[本这]?\s*(?:周|礼拜|星期)\s*([一二三四五六日天])/, taken, (_mm, start) => {
    const prev = start > 0 ? input[start - 1] : "";
    return prev !== "上" && prev !== "下" && prev !== "每";
  });
  if (m) {
    let delta = (DOW_ORD[m[1]] ?? 0) - todayOrd;
    if (delta < 0) delta += 7;
    return { key: dateKey(addDays(base, delta)), hit: m[0] };
  }

  // 7) 轻量英文:today / tomorrow
  m = takeMatch(input, /\b(today|tomorrow)\b/i, taken);
  if (m) return { key: dateKey(addDays(base, /^tomo/i.test(m[1]) ? 1 : 0)), hit: m[0] };

  return null;
}

/* ------------------------------------------------------------------ */
/* 时刻短语                                                            */
/* ------------------------------------------------------------------ */

const RE_TIME_ZH =
  /(?:(上午|早上|凌晨|中午|下午|傍晚|晚上)\s*)?(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*(?:[点时]\s*(半|(\d{1,2})\s*分?)?|[:：]\s*(\d{2}))/;
const RE_TIME_EN = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;

// The ordinary parser searches the whole input by syntax priority. The date
// guard must instead ask whether a clock starts at one specific position.
const RE_LEADING_TIME_ZH = new RegExp("^(?:" + RE_TIME_ZH.source + ")", RE_TIME_ZH.flags);
const RE_LEADING_TIME_EN = new RegExp("^(?:" + RE_TIME_EN.source + ")", RE_TIME_EN.flags);

function findTime(input: string, taken: Span[], leadingOnly = false): { hhmm: string; hit: string } | null {
  const p2 = (n: number): string => String(n).padStart(2, "0");

  let m = takeMatch(input, leadingOnly ? RE_LEADING_TIME_ZH : RE_TIME_ZH, taken, (mm, start) => {
    if (start > 0 && input[start - 1] === "第") return false; // "第3点意见"不是时刻
    const h = parseNumToken(mm[2]);
    if (h == null || h < 0 || h > 23) return false;
    let min = 0;
    if (mm[3] === "半") min = 30;
    else if (mm[4]) min = +mm[4];
    else if (mm[5]) min = +mm[5];
    return min >= 0 && min <= 59;
  });
  if (m) {
    let h = parseNumToken(m[2]) as number;
    const min = m[3] === "半" ? 30 : m[4] ? +m[4] : m[5] ? +m[5] : 0;
    const part = m[1];
    // 下午/傍晚/晚上且小时 < 12 → +12;中午且小时 0 → 12;凌晨/上午/早上不加
    if (part && (part === "下午" || part === "傍晚" || part === "晚上") && h < 12) h += 12;
    if (part === "中午" && h === 0) h = 12;
    return { hhmm: `${p2(h)}:${p2(min)}`, hit: m[0] };
  }

  // 轻量英文:3pm / 10:30am
  m = takeMatch(input, leadingOnly ? RE_LEADING_TIME_EN : RE_TIME_EN, taken, (mm) => +mm[1] <= 23 && (!mm[2] || +mm[2] <= 59));
  if (m) {
    let h = +m[1];
    const min = m[2] ? +m[2] : 0;
    const ap = m[3].toLowerCase();
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    return { hhmm: `${p2(h)}:${p2(min)}`, hit: m[0] };
  }

  return null;
}

// The general scanner takes the bare colon clock before the English matcher can
// see a spaced suffix ("3:30 pm" became 03:30 with "pm" in the title). Extend
// only that already-selected, opening single clock; compact times, range syntax
// and clocks found inside prose stay on their established paths.
function completeSpacedMeridiem(s: string, start: number, span: Span, tm: { hhmm: string; hit: string }): boolean {
  if (span.start !== start || !/^(?:0?[1-9]|1[0-2]):[0-5]\d$/.test(tm.hit)) return false;
  const suffix = /^\s+(am|pm)(?=\s|$)/i.exec(s.slice(span.end));
  if (!suffix) return false;
  const tail = s.slice(span.end + suffix[0].length).trimStart();
  // An isolated or clock-shaped continuation may be an unsupported range.
  // 到/至 also begin ordinary titles (到机场, 到三楼, 至善讲堂).
  const next = /^(?:至|到)\s*(.*)$/s.exec(tail)?.[1];
  if (/^[-–—~～]/.test(tail) || (next !== undefined && (!next ||
      /^(?:(?:上午|早上|凌晨|中午|下午|傍晚|晚上)\s*)?(?:\d+|[一二两三四五六七八九十]+)(?:\s*(?:[:：点时]|[ap]m\b)|(?=\s|$))/i.test(next)))) return false;
  const h = Number(tm.hhmm.slice(0, 2)) % 12 + (suffix[1].toLowerCase() === "pm" ? 12 : 0);
  span.end += suffix[0].length;
  tm.hit += suffix[0];
  tm.hhmm = String(h).padStart(2, "0") + tm.hhmm.slice(2);
  return true;
}

// Both endpoints must name their clock system (am/pm or complete H:MM).
// Use literal title handling for a meridiem, 24:00, or a quoted work after
// a clock range. Otherwise keep the established colon-clock grammar.
const SUFFIXED_CLOCK = "(?:0?[1-9]|1[0-2])(?::[0-5]\\d)?\\s*(?:am|pm)";
const COLON_CLOCK = "(?:(?:[01]?\\d|2[0-3]):[0-5]\\d|24:00)(?!\\s*(?:am|pm)\\b)";
const CLOCK_FIELD = "(?:" + SUFFIXED_CLOCK + "|" + COLON_CLOCK + ")";
const EXPLICIT_RANGE = new RegExp("^(" + CLOCK_FIELD + ")\\s*(?:[-–—~～]|至|到)\\s*(" + CLOCK_FIELD + ")(?=\\s|$)", "i");
function openingRangeFields(input: string): RegExpExecArray | null {
  const m = EXPLICIT_RANGE.exec(input);
  if (!m || /^\s*(?:[-–—~～]|至|到)\s*(?:\d|[一二两三四五六七八九十]|上午|早上|凌晨|中午|下午|傍晚|晚上)/.test(input.slice(m[0].length))) return null;
  return m;
}
const specialClock = (clock: string) => clock === "24:00" || /(?:am|pm)$/i.test(clock);
function leadingExplicitRange(input: string): { start: string; minutes: number; hit: string; endOfDayStart: boolean } | null {
  const m = openingRangeFields(input);
  if (!m) return null;
  // 明天 9:00-10:00 《后天》 schedules tomorrow. The film title is not a date.
  if (!specialClock(m[1]) && !specialClock(m[2]) && !/《[^《》]+》/.test(input.slice(m[0].length))) return null;
  const minutes = (field: string): number => {
    const [, h, mm, ap] = /^(\d+)(?::(\d+))?\s*(am|pm)?$/i.exec(field)!;
    return (ap ? +h % 12 + (ap.toLowerCase() === "pm" ? 12 : 0) : +h) * 60 + Number(mm ?? 0);
  };
  const a = minutes(m[1]), b = minutes(m[2]);
  const start = String(Math.floor(a / 60)).padStart(2, "0") + ":" + String(a % 60).padStart(2, "0");
  // Ending 24:00 denotes the next civil midnight. Starting 24:00 would
  // shift the supplied scheduling date; the modal instead asks for a correction.
  return { start, minutes: b > a ? b - a : b - a + 1440, hit: m[0], endOfDayStart: a === 1440 };
}

// The date scanner runs first and may take the middle of 09:05-10:00 as
// May 10. Shield that exact overlap only for a complete opening pair. Do not
// change how ordinary ranges, titles, or real standalone dates are parsed.
function falseDateInOpeningClockRange(s: string, now: Date, span: Span): boolean {
  if (!/^\d{2}-\d{1,2}$/.test(s.slice(span.start, span.end)) || !/[:：]/.test(s.charAt(span.end))) return false;
  const hour = /(\d{1,2}[:：])$/.exec(s.slice(Math.max(0, span.start - 3), span.start));
  if (!hour) return false;
  const start = span.start - hour[1].length;
  if (start > 0 && !/\s/.test(s[start - 1])) return false;
  // Ordinary clocks already accept either colon. Normalize only to recognize
  // the range's shape here; the original text still goes to the ordinary parser.
  const m = openingRangeFields(s.slice(start).replace(/：/g, ":"));
  if (!m || specialClock(m[1]) || specialClock(m[2])) return false;
  const prefix = s.slice(0, start).trimEnd().replace(/(?:^|\s+)全天$/, "");
  if (!prefix) return true;
  const head: Span[] = [];
  return !!findDate(prefix, now, head) && head[0].start === 0 && head[0].end === prefix.length;
}

/** Only classify a clock token here, never choose the event's actual time. */
function startsWithScheduleClock(input: string): boolean {
  if (leadingExplicitRange(input)) return true;
  const clock = findTime(input, [], true);
  if (!clock) return false;
  const hit = clock.hit.trimEnd(), after = input.slice(hit.length);
  if (!after || /^\s/.test(after)) return true;
  // As in adjacentHalfHour, the clock grammar can consume the separate 半 as
  // minutes. The date role is already clear before that standalone duration.
  if (/[点时]\s+半$/.test(hit) && /^个?小时(?=\s|$)/.test(after)) return true;
  const sep = /^(?:[-–—~～]|至|到)\s*/.exec(after);
  if (!sep) return false;
  const tail = after.slice(sep[0].length), end = findTime(tail, [], true);
  return end != null && /^(?:\s|$)/.test(tail.slice(end.hit.trimEnd().length));
}

/* ------------------------------------------------------------------ */
/* 时长短语                                                            */
/* ------------------------------------------------------------------ */

const RE_DUR_HOUR =
  /(一个半|半|\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3})\s*个?\s*(半)?\s*个?\s*小时(?:\s*(半|\d{1,2})\s*分?)?/;
const RE_DUR_H = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)(?![a-z])/i;
const RE_DUR_MIN = /(\d+)\s*(?:分钟|分|min(?:ute)?s?|m)(?![a-z])/i;

function durHours(tok: string): number | null {
  if (tok === "一个半") return 1.5;
  if (tok === "半") return 0.5;
  if (/^\d/.test(tok)) return Number.parseFloat(tok);
  return cjkNum(tok);
}

function findDuration(input: string, taken: Span[]): { min: number; hit: string } | null {
  // N小时 / 一个半小时 / 半小时 / N小时半 / N小时M分 / 1.5h
  let m = takeMatch(input, RE_DUR_HOUR, taken, (mm) => {
    const base = durHours(mm[1]);
    if (base == null) return false;
    if (base + (mm[2] === "半" ? 0.5 : 0) > 24) return false;
    return !(mm[3] && mm[3] !== "半" && +mm[3] > 59);
  });
  if (m) {
    const base = (durHours(m[1]) as number) + (m[2] === "半" ? 0.5 : 0);
    const extra = m[3] === "半" ? 30 : m[3] ? +m[3] : 0;
    return { min: Math.round(base * 60) + extra, hit: m[0] };
  }
  // 1h / 1.5h / 2hours
  m = takeMatch(input, RE_DUR_H, taken);
  if (m) return { min: Math.round(Number.parseFloat(m[1]) * 60), hit: m[0] };
  // 45分钟 / 30分 / 30min / 30m
  m = takeMatch(input, RE_DUR_MIN, taken);
  if (m) return { min: +m[1], hit: m[0] };
  return null;
}

/* ------------------------------------------------------------------ */
/* 标题清理                                                            */
/* ------------------------------------------------------------------ */

const PUNCT = "\\s,，。.、;；:：!！?？·•…—–~\\-()（）\\[\\]【】《》“”‘’\"'`";
const LEAD_PUNCT_RE = new RegExp("^[" + PUNCT + "]+");
const TRAIL_PUNCT_RE = new RegExp("[" + PUNCT + "]+$");
const TRAIL_CONN_RE = /(?:^|\s)(开个|安排|去|开|于|在)$/;

/**
 * 开头连接词剥离长度;返回 0 表示不剥离。
 * 于/在(介词)开头即剔;开个/开/安排/去 仅当后随空白(或整串)才剔,
 * 以保护"开会/开会式"这类以"开"开头的正常标题。
 */
function leadConnectorLen(s: string): number {
  const strong = s.startsWith("于") || s.startsWith("在");
  const cands = ["开个", "安排", "去", "开", "于", "在"];
  for (const w of cands) {
    if (!s.startsWith(w)) continue;
    const rest = s.slice(w.length);
    if (!rest) return w.length;
    if (strong || /^\s/.test(rest)) return w.length;
    return 0; // 命中前缀但不满足剥离条件,不再尝试更短前缀
  }
  return 0;
}

function cleanTitle(input: string, taken: Span[]): string {
  // 已消费区间替换为空格,避免"周五18:30健身"式的粘连
  let out = "";
  for (let i = 0; i < input.length; ) {
    const t = taken.find((x) => i >= x.start && i < x.end);
    if (t) {
      out += " ";
      i = t.end;
      continue;
    }
    out += input[i++];
  }
  out = out.replace(/[ \t]+/g, " ").trim();
  for (;;) {
    const prev = out;
    out = out.replace(LEAD_PUNCT_RE, "").replace(TRAIL_PUNCT_RE, "").trim();
    const lead = leadConnectorLen(out);
    if (lead > 0) out = out.slice(lead).trim();
    const tm = out.match(TRAIL_CONN_RE);
    if (tm && tm.index !== undefined) out = out.slice(0, tm.index).trim();
    if (out === prev || !out) break;
  }
  return out;
}

// When a complete field is removed, do not treat newly exposed title edges
// (于谦, parentheses, quotation marks, deliberate spacing) as filler.
function literalRemainder(s: string, taken: Span[]): string {
  const spans = [...taken].sort((a, b) => a.start - b.start);
  const fragments: string[] = [];
  let pos = 0;
  for (const span of spans) {
    if (span.start > pos) fragments.push(s.slice(pos, span.start));
    pos = Math.max(pos, span.end);
  }
  fragments.push(s.slice(pos));
  return fragments.map(f => f.trim()).filter(Boolean).join(" ");
}

// Only the fallback below treats quoted or bracketed title text as literal; do
// not change how the pre-existing grammar parses dates, times or durations.
function inQuickAddQuote(s: string, until: number): boolean {
  const pairs: Record<string, string> = { "《": "》", "“": "”", "‘": "’", "「": "」",
    "『": "』", "【": "】", "[": "]", "（": "）", "(": ")", "'": "'", '"': '"', "`": "`" };
  const stack: string[] = [];
  for (let i = 0; i < until; ++i) {
    const c = s[i];
    if (c === "'" && ASCII_WORD.test(s[i - 1] ?? "") && ASCII_WORD.test(s[i + 1] ?? "")) continue;
    if (c === stack[stack.length - 1]) stack.pop();
    else if (pairs[c]) stack.push(pairs[c]);
  }
  return stack.length > 0;
}

/**
 * An hour-duration match can start inside the clock's minute digits ("00:30 半小时"),
 * overlap the already-consumed clock, and skip the real duration when rejected.
 * A Chinese clock may instead have consumed the separate 半 as its own :30.
 * Recover only a complete, whitespace-delimited token next to a *parsed* clock.
 * Never remove the only possible title, or steal text from metadata.
 */
function adjacentHalfHour(
  s: string, taken: Span[], clock: Span, hit: string,
): { title: string; clockHit: string; hourOnTheDot: boolean; durationHit: string } | null {
  const stolen = /[点时](\s+半)$/.exec(hit)?.[1] ?? "";
  const clockEnd = clock.end - stolen.length;
  const token = /^\s+(半个?小时)(?=\s|$)/.exec(s.slice(clockEnd));
  if (!token || inQuickAddQuote(s, clock.start)) return null;
  const end = clockEnd + token[0].length;
  if (taken.some(t => t !== clock && t.start < end && t.end > clock.start)) return null;
  // Recovering a duration can expose a previously interior title edge. The
  // legacy cleaner would now mistake 于 in 于谦 or a real closing 》 for syntax.
  // Remove only claimed spans and preserve the literal text between them.
  const title = literalRemainder(s, taken.map(t => t === clock ? { start: clock.start, end } : t));
  // A bare legacy connector is ambiguous filler, not evidence of a second title.
  if (/^(?:于|在|去|开|开个|安排)$/.test(title)) return null;
  return /[\p{L}\p{N}\p{S}]/u.test(title) ? { title, clockHit: s.slice(clock.start, clockEnd).trim(),
    hourOnTheDot: !!stolen, durationHit: token[1] } : null;
}

/* ------------------------------------------------------------------ */
/* 主入口                                                              */
/* ------------------------------------------------------------------ */

/** 解析自然语言快速添加输入;无法得到非空标题时返回 null。 */
export function parseQuickAdd(input: string, now: Date): QuickAddParse | null {
  const s = (input ?? "").trim();
  if (!s) return null;

  const taken: Span[] = [];
  const hits: string[] = [];

  let d = findDate(s, now, taken);
  if (d && falseDateInOpeningClockRange(s, now, taken[0])) {
    const spans = [taken[0]];
    d = findDate(s, now, spans);
    taken.splice(0, taken.length, ...spans.slice(1));
  }
  // A trailing quoted/archive date must not outrank a complete leading date
  // immediately before an explicit range (e.g. 明天 9am-5pm 查《2031-11-21》).
  if (d && taken[0].start !== 0) {
    const pre = /^(.+?)\s+(?:全天\s+)?(?=\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}\s*(?:[-–—~～]|至|到))/i.exec(s);
    if (pre && leadingExplicitRange(s.slice(pre[0].length))) {
      const spans: Span[] = [], headDate = findDate(pre[1], now, spans);
      if (headDate && spans[0].start === 0 && spans[0].end === pre[1].length) {
        d = headDate;
        taken.splice(0, taken.length, ...spans);
      }
    }
  }

  // Only the first scheduling field is eligible, never a range inside prose.
  const dateSpan = d ? taken[0] : undefined;
  const gap = dateSpan?.start === 0 ? /^\s+/.exec(s.slice(dateSpan.end)) : null;
  const schedulePos = dateSpan && gap ? dateSpan.end + gap[0].length : 0;
  const prefix = /^全天\s+/.exec(s.slice(schedulePos));
  const rangePos = schedulePos + (prefix?.[0].length ?? 0);
  const explicitRange = leadingExplicitRange(s.slice(rangePos));
  // In a clock-first field like 09:11-12:03pm, 11-12 is NOT November 12.
  // Ignore any date match inside the range, then apply ordinary date priority
  // to the rest (preserve a legitimate trailing scheduling date).
  if (explicitRange && dateSpan && dateSpan.start >= rangePos &&
      (dateSpan.start < rangePos + explicitRange.hit.length || s.includes("《"))) {
    const spans = [{ start: rangePos, end: rangePos + explicitRange.hit.length }];
    // Preserve offsets for the title while allowing a real trailing date after it.
    const schedule = s.replace(/《[^《》]+》/g, text => "＿".repeat(text.length));
    d = findDate(schedule, now, spans);
    taken.splice(0, taken.length, ...spans.slice(1));
  }
  const resolvedDate = d ? taken[0] : undefined;
  // A clock in first place may have a title quoting a date, or a date in a tag.
  if (explicitRange && resolvedDate && resolvedDate.start > rangePos &&
      (inQuickAddQuote(s, resolvedDate.start) || /(?:^|\s)[@#]\S*$/.test(s.slice(0, resolvedDate.start)))) {
    d = null;
    taken.pop();
  }
  if (d) hits.push(d.hit.trim());
  // Standalone 全天 still overrides the range; quoted 全天 and 全天候 are titles.
  const allday = takeMatch(s, /全天/, taken, explicitRange ? (m, i) =>
    (i === 0 || /\s/.test(s[i - 1])) && (i + m[0].length === s.length || /\s/.test(s[i + m[0].length])) &&
    !inQuickAddQuote(s, i) : undefined);
  if (allday) hits.push(allday[0].trim());

  if (explicitRange) taken.push({ start: rangePos, end: rangePos + explicitRange.hit.length });
  const tm = explicitRange ? { hhmm: explicitRange.start, hit: explicitRange.hit } : findTime(s, taken);
  const clock = tm ? taken[taken.length - 1] : undefined;
  const spacedMeridiem = !!(tm && clock && !explicitRange && completeSpacedMeridiem(s, schedulePos, clock, tm));
  const clockHitIndex = hits.length;
  if (tm) hits.push(tm.hit.trim());

  // 时刻范围「14:00-15:30 / 晚上11点到凌晨1点」:结束时刻紧跟起点 → 直接得时长(跨午夜自动进位)
  let rangeMin: number | undefined = explicitRange?.minutes;
  if (tm && !explicitRange) {
    const tmEnd = taken[taken.length - 1].end;
    const sep = /^\s*(?:[-–—~～]|至|到)\s*/.exec(s.slice(tmEnd));
    if (sep) {
      const sub = s.slice(tmEnd + sep[0].length);
      const mEnd = /^(?:(上午|早上|凌晨|中午|下午|傍晚|晚上)\s*)?(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*(?:[点时]\s*(半|(\d{1,2})\s*分?)?|[:：]\s*(\d{2}))/.exec(sub);
      if (mEnd) {
        let h = parseNumToken(mEnd[2]);
        const minRaw = mEnd[3] === "半" ? 30 : mEnd[4] ? +mEnd[4] : mEnd[5] ? +mEnd[5] : 0;
        if (h != null && h >= 0 && h <= 23 && minRaw >= 0 && minRaw <= 59) {
          const part = mEnd[1];
          if (part && (part === "下午" || part === "傍晚" || part === "晚上") && h < 12) h += 12;
          if (part === "中午" && h === 0) h = 12;
          const [sh, sm] = tm.hhmm.split(":").map(Number);
          let diff = h * 60 + minRaw - (sh * 60 + sm);
          if (diff <= 0) diff += 1440;
          rangeMin = diff;
          taken.push({ start: tmEnd, end: tmEnd + sep[0].length + mEnd[0].length });
          hits.push(s.slice(tmEnd, tmEnd + sep[0].length + mEnd[0].length).trim());
        }
      }
    }
  }

  const dur = rangeMin === undefined ? findDuration(s, taken) : null;
  if (dur) hits.push(dur.hit.trim());

  // @地点 / #分类:任一未消费位置命中即提取并从标题剔除
  let place: string | undefined;
  let category: string | undefined;
  const findTags = (sym: string): string | undefined => {
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== sym) continue;
      if (explicitRange && (inQuickAddQuote(s, i) ||
        (i > 0 && !/\s/.test(s[i-1]) && !/(?:^|\s)[@#]\S*$/.test(s.slice(0, i))))) continue;
      if (taken.some((x) => i >= x.start && i < x.end)) continue;
      let end = i + 1;
      while (end < s.length && !/\s/.test(s[end]) && s[end] !== "@" && s[end] !== "#") end++;
      const word = s.slice(i + 1, end).trim();
      if (!word) continue;
      taken.push({ start: i, end });
      return word;
    }
    return undefined;
  };
  place = findTags("@");
  category = findTags("#");

  const half = tm && clock && !allday && rangeMin === undefined && !dur
    ? adjacentHalfHour(s, taken, clock, tm.hit) : null;
  if (half) {
    hits[clockHitIndex] = half.clockHit;
    hits.push(half.durationHit);
  }
  // Only a standalone leading date + an actual clock/all-day token clearly
  // requests this date. Never turn that request into an event on a fallback
  // date. Leave dates quoted or embedded in ordinary titles to the old grammar.
  const head = /^(\d{4}-\d{2}-\d{2})\s+/.exec(s);
  let rejectedScheduleDate: string | undefined;
  if (head) {
    // ISO construction preserves 0000–0099. Midnight may shift forward
    // within a valid day; only a different civil date is a failure.
    const [y, mo, day] = head[1].split("-").map(Number);
    const local = new Date(head[1] + "T00:00:00");
    if (local.getFullYear() !== y || local.getMonth() + 1 !== mo || local.getDate() !== day) {
      const tail = s.slice(head[0].length);
      if (/^全天(?=\s|$)/.test(tail) || startsWithScheduleClock(tail)) rejectedScheduleDate = head[1];
    }
  }

  const startHHMM = allday ? undefined : half?.hourOnTheDot ? tm!.hhmm.slice(0, 3) + "00" : tm?.hhmm;
  const dmin = rangeMin ?? dur?.min ?? (half ? 30 : undefined);
  const durationMin = tm && !allday && dmin !== undefined ? dmin : undefined;
  const literalTitle = !!explicitRange || spacedMeridiem;
  const title = literalTitle ? literalRemainder(s, taken) : half?.title ?? cleanTitle(s, taken);
  if (!title || (literalTitle && !/[\p{L}\p{N}\p{S}]/u.test(title)) ||
      (spacedMeridiem && /^(?:于|在|去|开|开个|安排)$/.test(title))) return null;

  return {
    dateKey: d ? d.key : dateKey(startOfDay(now)),
    ...(explicitRange?.endOfDayStart && !allday ? { rejectedEndOfDayStart: true as const } : {}),
    ...(rejectedScheduleDate ? { rejectedScheduleDate } : {}),
    startHHMM,
    durationMin,
    allDay: !startHHMM,
    title,
    hits,
    place,
    category,
  };
}
