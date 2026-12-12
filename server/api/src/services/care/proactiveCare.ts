import type { AppEvent } from "@eha/shared";
import type {
  AppDb,
  CareNudgeChannel,
  CareNudgeKind,
  CarePreferences,
  DbCareNudge,
  DbMedication
} from "../../store/db.js";
import type { createEventBus } from "../eventBus.js";
import type { createMemoryProfileService } from "../memory/profile.js";
import type { createWeatherService } from "../weather.js";
import type { MoodService } from "./mood.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** 一条待生成的关怀候选：类型、接收方、标题、正文、跳转。 */
type CareCandidate = {
  kind: CareNudgeKind;
  channel: CareNudgeChannel;
  title: string;
  content: string;
  href: string | null;
};

export type ProactiveCareConfig = {
  /** 两次巡检间隔；测试可缩短。 */
  tickMs: number;
  /** 距上次互动超过该时长视为闲置，触发陪伴。 */
  idleHours: number;
};

const DEFAULT_CONFIG: ProactiveCareConfig = {
  tickMs: 5 * 60 * 1000,
  idleHours: 8
};

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function isQuietHour(hour: number, prefs: CarePreferences): boolean {
  const { quietFrom, quietTo } = prefs;
  // 跨零点区间（默认 22→7）：hour >= 22 或 hour < 7。
  if (quietFrom > quietTo) return hour >= quietFrom || hour < quietTo;
  // 同日区间（例如 1→6）：hour >= from 且 hour < to。
  return hour >= quietFrom && hour < quietTo;
}

function greetingFor(hour: number): string {
  if (hour < 6) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function doseLabel(med: DbMedication): string {
  const first = med.schedule[0]?.time;
  return first ? `${first} 的${med.name}` : med.name;
}

/**
 * 主动关怀引擎。
 * -----------------------------------------------------------------------------
 * 两种触发：
 *   1) 定时巡检——按小时段选一种关怀（问候/用药/天气/故事/家人简报），当天同类只发一次；
 *   2) 闲置触发——距离最近一次对话或关怀超过阈值且已过上午，补一条陪伴。
 * 所有生成均走本地规则，不依赖模型密钥；Key 有效时可由上层补充润色，但缺省即可用。
 * 边界：总开关、安静时段、每日上限三道闸门，全部落在 care_preferences。
 */
export function createProactiveCareService(deps: {
  db: AppDb;
  eventBus: ReturnType<typeof createEventBus>;
  weather: ReturnType<typeof createWeatherService>;
  memoryProfile: ReturnType<typeof createMemoryProfileService>;
  mood?: MoodService;
  config?: Partial<ProactiveCareConfig>;
}) {
  const config = { ...DEFAULT_CONFIG, ...deps.config };
  let stopTimer: (() => void) | null = null;
  const inFlight = new Set<string>();

  function publish(elderId: string, nudge: DbCareNudge) {
    const event: AppEvent = {
      type: "care.nudge",
      ts: Date.now(),
      payload: {
        elderId,
        nudgeId: nudge.id,
        kind: nudge.kind,
        channel: nudge.channel,
        title: nudge.title,
        content: nudge.content
      }
    };
    deps.eventBus.publish(event);
  }

  async function saveAndPublish(
    elderId: string,
    candidate: CareCandidate,
    options: { traceId?: string; source?: DbCareNudge["source"] } = {}
  ): Promise<DbCareNudge> {
    const nudge = await deps.db.careNudges.create({
      id: `nudge_${elderId}_${candidate.kind}_${Date.now()}`,
      elderId,
      kind: candidate.kind,
      title: candidate.title,
      content: candidate.content,
      href: candidate.href,
      channel: candidate.channel,
      traceId: options.traceId ?? null,
      source: options.source ?? "rules"
    });
    publish(elderId, nudge);
    return nudge;
  }

  async function pendingMedications(elderId: string, now: number): Promise<DbMedication[]> {
    const meds = await deps.db.medications.listByElder(elderId);
    const dayStart = startOfDay(now);
    const logs = await deps.db.medicationLogs.listByElder(elderId, dayStart, now);
    const done = new Set(logs.filter((log) => log.status === "taken").map((log) => log.medicationId));
    const hour = new Date(now).getHours() + new Date(now).getMinutes() / 60;
    return meds.filter((med) => {
      if (done.has(med.id)) return false;
      // 只提醒时间点已到的药，不提前催促。
      return med.schedule.some((slot) => {
        const [hRaw, mRaw] = slot.time.split(":").map(Number);
        const h = hRaw ?? NaN;
        const m = mRaw ?? 0;
        return Number.isFinite(h) && h + m / 60 <= hour;
      });
    });
  }

  async function buildCandidates(elderId: string, now: number): Promise<CareCandidate[]> {
    const hour = new Date(now).getHours();
    const name = (await deps.db.elders.getById(elderId))?.displayName ?? "您";
    const candidates: CareCandidate[] = [];

    // 心情关怀优先：连续低落时先问一句，不催别的。只有真实对话信号才触发。
    if (deps.mood && await deps.mood.isFeelingLow(elderId, now).catch(() => false)) {
      candidates.push({
        kind: "greeting",
        channel: "elder",
        title: "想问问您",
        content: `${name}，这两天是不是有点闷？要是心里不方便跟家里说，跟我聊聊也行，我一直在。`,
        href: "/elder/chat"
      });
      candidates.push({
        kind: "family",
        channel: "family",
        title: "最近可以多关心一句",
        content: `${name}这两天说话时，低落的时候多一些。方便的话打个电话问问，不用急着讲道理。`,
        href: "/family"
      });
    }

    // 用药提醒优先级最高：到点未服才提醒，且不重复催促。
    const pending = await pendingMedications(elderId, now);
    if (pending.length > 0 && hour >= 7 && hour < 21) {
      candidates.push({
        kind: "medication",
        channel: "elder",
        title: "该吃药啦",
        content: `${name}，${doseLabel(pending[0]!)}还没打卡，记得按时服用，服用后点一下完成。`,
        href: "/elder/meds"
      });
    }

    // 天气关怀：温度 extremes 或降雨时才开口，避免天天说废话。
    try {
      const weather = await deps.weather.getToday("南京");
      const low = weather.loC ?? weather.tempC;
      const high = weather.hiC ?? weather.tempC;
      if (typeof low === "number" && low <= 5) {
        candidates.push({
          kind: "weather",
          channel: "elder",
          title: "今天有点冷",
          content: `${name}，今天最低约 ${Math.round(low)} 度，出门记得戴帽子围巾，室内也要保暖。`,
          href: "/elder/today"
        });
      } else if (typeof high === "number" && high >= 33) {
        candidates.push({
          kind: "weather",
          channel: "elder",
          title: "今天挺热",
          content: `${name}，今天最高约 ${Math.round(high)} 度，记得多喝水、避开正午出门。`,
          href: "/elder/today"
        });
      } else if (/雨/.test(weather.summary)) {
        candidates.push({
          kind: "weather",
          channel: "elder",
          title: "出门带伞",
          content: `${name}，今天有雨，出门别忘了带伞，走路慢一点。`,
          href: "/elder/today"
        });
      }
    } catch {
      // 天气接口不可用时静默跳过，不影响其它关怀。
    }

    // 故事回忆：有口述记忆时，鼓励长辈翻翻旧事。
    const profile = await deps.memoryProfile.get(elderId).catch(() => null);
    if (profile && profile.routines.length + profile.people.length > 0) {
      const topic = profile.people[0]?.name ?? profile.routines[0] ?? "过去的故事";
      candidates.push({
        kind: "story",
        channel: "elder",
        title: "聊聊从前",
        content: `${name}，有空可以讲讲和${topic}的故事，说出来我帮您记着，留给家里人慢慢看。`,
        href: "/elder/story"
      });
    }

    // 家人简报：把长辈的状态整理成一句可行动的建议，只发给家人端。
    if (pending.length > 0) {
      candidates.push({
        kind: "family",
        channel: "family",
        title: "今天可以打个电话",
        content: `${name}今天还有 ${pending.length} 次药没打卡，方便的话打个电话提醒一下。`,
        href: "/family/care"
      });
    }

    // 时段问候兜底：保证每个活跃时段都有一句温暖的话。
    if (candidates.length === 0) {
      candidates.push({
        kind: "greeting",
        channel: "elder",
        title: greetingFor(hour),
        content: `${name}，${hour < 11 ? "新的一天慢慢来" : hour < 18 ? "歇一会儿，喝口水" : "今天辛苦啦，早点休息"}。`,
        href: "/elder/today"
      });
    }

    return candidates;
  }

  /** 对单个长辈执行一次巡检；返回本次生成的关怀条数。 */
  async function runOnceFor(elderId: string, now = Date.now()): Promise<number> {
    if (inFlight.has(elderId)) return 0;
    inFlight.add(elderId);
    try {
      const prefs = await deps.db.carePreferences.get(elderId);
      if (!prefs.enabled) return 0;
      if (isQuietHour(new Date(now).getHours(), prefs)) return 0;

      const dayStart = startOfDay(now);
      const todayCount = await deps.db.careNudges.countSince(elderId, dayStart);
      if (todayCount >= prefs.dailyLimit) return 0;

      // 只对当天尚未出现过的类型生成，避免重复打扰。
      const candidates = await buildCandidates(elderId, now);
      let created = 0;
      for (const candidate of candidates) {
        if (todayCount + created >= prefs.dailyLimit) break;
        const already = await deps.db.careNudges.hasKindSince(elderId, candidate.kind, dayStart);
        if (already) continue;
        await saveAndPublish(elderId, candidate);
        created += 1;
      }
      return created;
    } finally {
      inFlight.delete(elderId);
    }
  }

  /** 闲置触发：长时间无互动时补一句陪伴，独立于定时巡检且不占时段去重。 */
  async function runIdleCheck(elderId: string, now = Date.now()): Promise<DbCareNudge | null> {
    const prefs = await deps.db.carePreferences.get(elderId);
    if (!prefs.enabled || isQuietHour(new Date(now).getHours(), prefs)) return null;
    const hour = new Date(now).getHours();
    if (hour < 9 || hour >= prefs.quietFrom) return null;

    const latestNudges = await deps.db.careNudges.listByElder(elderId, 1);
    const sessions = await deps.db.sessions.listByElder(elderId, 1);
    const lastActivity = Math.max(
      latestNudges[0]?.createdAt ?? 0,
      sessions[0]?.updatedAt ?? 0
    );
    if (now - lastActivity < config.idleHours * HOUR_MS) return null;

    const dayStart = startOfDay(now);
    if (await deps.db.careNudges.countSince(elderId, dayStart) >= prefs.dailyLimit) return null;
    if (await deps.db.careNudges.hasKindSince(elderId, "idle", dayStart)) return null;

    const name = (await deps.db.elders.getById(elderId))?.displayName ?? "您";
    return saveAndPublish(elderId, {
      kind: "idle",
      channel: "elder",
      title: "想您啦",
      content: `${name}，好久没聊天了，今天过得怎么样？跟我说说，我一直在。`,
      href: "/elder/chat"
    });
  }

  /** 手动触发生成一条（演示/联调用）：跳过时段去重，但仍遵守总开关与每日上限。 */
  async function generateNow(
    elderId: string,
    kind?: CareNudgeKind,
    now = Date.now()
  ): Promise<DbCareNudge | null> {
    const prefs = await deps.db.carePreferences.get(elderId);
    if (!prefs.enabled) return null;
    const dayStart = startOfDay(now);
    if (await deps.db.careNudges.countSince(elderId, dayStart) >= prefs.dailyLimit) return null;
    const candidates = await buildCandidates(elderId, now);
    const chosen = kind ? candidates.find((item) => item.kind === kind) : candidates[0];
    if (!chosen) return null;
    return saveAndPublish(elderId, chosen);
  }

  function start(): () => void {
    if (stopTimer) return stopTimer;
    const tick = () => {
      void (async () => {
        try {
          // 仅对已建档且有账号的长辈生成，避免垃圾数据。
          const elders = await deps.db.elders.listAll();
          const now = Date.now();
          for (const elder of elders) {
            await runOnceFor(elder.id, now);
            await runIdleCheck(elder.id, now);
          }
        } catch {
          // 巡检失败不影响服务存活，下一轮再试。
        }
      })();
    };
    const timer = setInterval(tick, config.tickMs);
    timer.unref?.();
    // 启动后延迟一小段时间首跑，避免与启动流程争抢数据库。
    const initial = setTimeout(tick, Math.min(15_000, config.tickMs));
    initial.unref?.();
    stopTimer = () => {
      clearInterval(timer);
      clearTimeout(initial);
      stopTimer = null;
    };
    return stopTimer;
  }

  return {
    start,
    runOnceFor,
    runIdleCheck,
    generateNow,
    buildCandidates,
    isQuietHour: (hour: number, prefs: CarePreferences) => isQuietHour(hour, prefs)
  };
}

export type ProactiveCareService = ReturnType<typeof createProactiveCareService>;
