import type { AppDb, DbMoodSignal, Mood, MoodSummary } from "../../store/db.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 中文情绪线索词典。
 * 每条线索是「字面出现即算一个信号」，由 detectMood 统一处理否定与强度。
 * 刻意保持口语化——长辈说的是"心里堵得慌"，不是"我情绪低落"。
 */
const LOW_CUES = [
  "孤单", "孤独", "没人陪", "没人说话", "想孩子", "想念儿女", "心里空",
  "难过", "难受", "心里堵", "憋屈", "委屈", "想哭", "眼泪",
  "累", "好累", "没劲", "提不起劲", "没精神", "倦",
  "睡不着", "失眠", "睡不好", "半夜醒",
  "不开心", "高兴不起来", "没意思", "没趣", "无聊得慌",
  "身体不舒服", "疼", "难受得很", "吃不下", "没胃口",
  "老了不中用了", "拖累", "没人管", "不管我", "嫌我"
];

const UPLIFT_CUES = [
  "开心", "高兴", "高兴极了", "挺好", "很好", "不错", "舒坦", "舒服",
  "精神好", "有精神", "吃得好", "睡得好", "睡得香",
  "热闹", "有人陪", "有人说话", "笑了", "乐", "美滋滋",
  "走了一圈", "散了步", "锻炼了", "跳了舞", "下了棋",
  "谢谢", "谢谢你", "多亏", "帮了大忙", "踏实", "放心了"
];

/** 求助/风险信号：不改变情绪分，但会在线索里记录，供家人端留意。 */
const HELP_CUES = ["找不到家", "迷路", "被骗", "转钱", "转账", "陌生电话", "敲门", "摔了", "跌了", "晕"];

/** 否定词：出现在积极线索前会翻转含义，如「不开心」「没精神」。 */
const NEGATIONS = ["不", "没", "无", "别", "非"];

const MOOD_LABEL: Record<Mood, string> = { low: "低落", steady: "平稳", upbeat: "愉快" };

export type MoodDetection = {
  mood: Mood;
  score: number;
  cues: string[];
};

/** 判断线索在句中的位置是否被否定词修饰（取线索前最多 2 个字）。 */
function isNegated(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 2), index);
  return NEGATIONS.some((neg) => before.includes(neg));
}

function countOccurrences(text: string, cue: string, skipNegated = true): number {
  let count = 0;
  let from = 0;
  while (from <= text.length - cue.length) {
    const index = text.indexOf(cue, from);
    if (index < 0) break;
    // 消极线索跳过被否定的；积极线索要全数统计，交由调用方按否定翻转。
    if (!skipNegated || !isNegated(text, index)) count += 1;
    from = index + cue.length;
  }
  return count;
}

/**
 * 从一段长辈话语里识别情绪。
 * 规则明确、可解释：只统计命中的字面线索，默认平稳，不做心理推断。
 * 输出 score 范围为 -100~100，cues 为命中的线索词（供溯源，不直接展示给长辈）。
 */
export function detectMood(text: string): MoodDetection {
  const clean = text.trim();
  if (!clean) return { mood: "steady", score: 0, cues: [] };

  const cues: string[] = [];
  let lowHits = 0;
  let upHits = 0;

  for (const cue of LOW_CUES) {
    const hits = countOccurrences(clean, cue);
    if (hits > 0) {
      lowHits += hits;
      cues.push(cue);
    }
  }
  for (const cue of UPLIFT_CUES) {
    const total = countOccurrences(clean, cue, false);
    if (total === 0) continue;
    const plain = countOccurrences(clean, cue, true);
    const negated = total - plain;
    if (negated > 0) {
      // 积极词被否定（"不开心""没精神"）应算低落，而不是愉快。
      lowHits += negated;
      cues.push(`不${cue}`);
    }
    if (plain > 0) {
      upHits += plain;
      cues.push(cue);
    }
  }
  for (const cue of HELP_CUES) {
    if (clean.includes(cue)) cues.push(`求助:${cue}`);
  }

  // 口语里常把否定词和词根隔开（"没什么精神""没力气"），补一类间隔匹配。
  const gappedLow = [
    /没.{0,2}精神/, /没.{0,2}力气/, /不.{0,2}想动/, /没.{0,2}心思/
  ];
  for (const pattern of gappedLow) {
    if (pattern.test(clean)) {
      lowHits += 2;
      cues.push(pattern.source.replace(/\\.\{0,2\}/g, "…"));
    }
  }

  // 单条话语信号弱，权重保守：3 个低落线索才接近 -60。
  let score = upHits * 30 - lowHits * 22;
  score = Math.max(-100, Math.min(100, score));
  const mood: Mood = score <= -25 ? "low" : score >= 30 ? "upbeat" : "steady";
  return { mood, score, cues: cues.slice(0, 8) };
}

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function createMoodService(db: AppDb) {
  /** 记录一次对话的情绪信号；平稳且无线索时不入库，避免噪声淹没趋势。 */
  async function record(
    elderId: string,
    text: string,
    options: { source?: string; createdAt?: number } = {}
  ): Promise<DbMoodSignal | null> {
    const detected = detectMood(text);
    if (detected.mood === "steady" && detected.cues.length === 0) return null;
    return db.moodSignals.create({
      elderId,
      mood: detected.mood,
      score: detected.score,
      cues: detected.cues,
      source: options.source ?? "chat",
      ...(options.createdAt !== undefined ? { createdAt: options.createdAt } : {})
    });
  }

  /** 近 windowDays 天的情绪趋势；只给家人端看，措辞克制、不下诊断。 */
  async function summary(elderId: string, windowDays = 7, now = Date.now()): Promise<MoodSummary> {
    const days = Math.max(1, Math.min(30, windowDays));
    const since = now - days * DAY_MS;
    const signals = await db.moodSignals.listSince(elderId, since);
    if (signals.length === 0) {
      return {
        mood: "steady",
        lowRatio: 0,
        signals: 0,
        suggestContact: false,
        note: "最近还没有足够的聊天记录，没法判断心情。",
        windowDays: days
      };
    }

    const low = signals.filter((item) => item.mood === "low").length;
    const upbeat = signals.filter((item) => item.mood === "upbeat").length;
    const lowRatio = low / signals.length;

    // 连续低落：至少 2 条低落信号且占比过半，才建议联系。
    const suggestContact = low >= 2 && lowRatio >= 0.5;
    const mood: Mood = lowRatio >= 0.5 ? "low" : upbeat > low ? "upbeat" : "steady";

    let note: string;
    if (suggestContact) {
      note = `最近${days}天说话时，低落的时候多一些，方便的话打个电话问问。`;
    } else if (mood === "upbeat") {
      note = `最近${days}天聊天的口气挺轻快。`;
    } else {
      note = `最近${days}天心情比较平稳。`;
    }

    return { mood, lowRatio, signals: signals.length, suggestContact, note, windowDays: days };
  }

  /** 是否处于持续低落——供主动关怀调整语气与优先级。 */
  async function isFeelingLow(elderId: string, now = Date.now()): Promise<boolean> {
    const today = startOfDay(now);
    const signals = await db.moodSignals.listSince(elderId, today - 2 * DAY_MS);
    const low = signals.filter((item) => item.mood === "low").length;
    return low >= 2 && low / signals.length >= 0.4;
  }

  return { detect: detectMood, record, summary, isFeelingLow };
}

export type MoodService = ReturnType<typeof createMoodService>;
