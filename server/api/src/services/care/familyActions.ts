import type { AppDb } from "../../store/db.js";
import { analyzeHealthTrend } from "./healthTrend.js";
import type { MoodService } from "./mood.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ActionPriority = "now" | "today" | "later";
export type ActionKind = "safety" | "confirm" | "medication" | "health" | "mood" | "contact" | "story";

export type FamilyAction = {
  id: string;
  kind: ActionKind;
  priority: Priority;
  title: string;
  detail: string;
  /** 支撑这条建议的真实记录，一句中文，给家人看依据。 */
  basis: string;
  href: string;
  actionLabel: string;
};

type Priority = ActionPriority;

const PRIORITY_RANK: Record<Priority, number> = { now: 0, today: 1, later: 2 };

const ALERT_TITLE: Record<string, string> = {
  "geofence.exit": "离开了安全范围",
  help_home: "发来了找不到家的求助",
  fall_detected: "可能摔了一跤",
  cooling_off: "有一笔转账在冷静期",
  "scam.high": "遇到了高风险诈骗信息",
  "location.stale": "位置很久没更新"
};

function alertTitle(type: string): string {
  return ALERT_TITLE[type] ?? "有一条安全提醒";
}

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * 家人今日行动建议。
 * -----------------------------------------------------------------------------
 * 把家人端从「发生了什么」升级为「你该做什么」：只从真实记录聚合，
 * 每条给依据与一键跳转，按紧急程度排序，最多 5 条，避免制造焦虑。
 * 不下诊断、不替代医生或警方判断；无信号时给一条温和的陪伴提醒。
 */
export function createFamilyActionsService(db: AppDb, mood: MoodService) {
  async function list(elderId: string, now = Date.now()): Promise<FamilyAction[]> {
    const actions: FamilyAction[] = [];

    // 1. 安全告警：未处理的最优先，写明具体事件。
    const alerts = await db.safetyAlerts.listByElder(elderId, "open");
    if (alerts.length > 0) {
      const latest = alerts[0]!;
      actions.push({
        id: "safety-open",
        kind: "safety",
        priority: "now",
        title: "先确认一下长辈是否平安",
        detail: `有一条「${alertTitle(latest.type)}」还没处理，建议先打个电话问问。`,
        basis: `安全提醒还有 ${alerts.length} 条未处理，最新一条在 ${new Date(latest.createdAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}。`,
        href: "/family/care",
        actionLabel: "去看看"
      });
    }

    // 2. 待确认事项：涉及转账等高风险，必须优先处理。
    const pending = await db.familyConfirms.listPending(elderId);
    if (pending.length > 0) {
      actions.push({
        id: "confirm-pending",
        kind: "confirm",
        priority: "now",
        title: "有一件事等您确认",
        detail: "长辈发起了需要家人确认的请求，请先电话核实，再决定同不同意。",
        basis: `目前有 ${pending.length} 条待确认事项。`,
        href: "/family/care",
        actionLabel: "去确认"
      });
    }

    // 3. 用药：今天有计划却还没打卡，提醒一句就好。
    const meds = await db.medications.listByElder(elderId);
    const dueToday = meds.reduce((count, med) => count + med.schedule.length, 0);
    const logs = await db.medicationLogs.listByElder(elderId, startOfToday(), now);
    const taken = new Set(logs.filter((log) => log.status === "taken").map((log) => log.medicationId)).size;
    if (dueToday > 0 && taken < dueToday) {
      actions.push({
        id: "medication-today",
        kind: "medication",
        priority: "today",
        title: "提醒长辈按时吃药",
        detail: `今天还有 ${dueToday - taken} 次药没打卡，饭后打个电话提醒一下就好。`,
        basis: `今天计划 ${dueToday} 次，已记录服用 ${taken} 次。`,
        href: "/family/care",
        actionLabel: "看用药"
      });
    }

    // 4. 健康趋势：只取需要留意的异常，不带诊断语气。
    try {
      const from = now - 30 * DAY_MS;
      const vitals = await db.vitals.listByElder(elderId, from, now, 500);
      const healthLogs = await db.medicationLogs.listByElder(elderId, from, now);
      const trend = analyzeHealthTrend(vitals, healthLogs, now, 30);
      const warn = trend.insights.find((item) => item.level === "warn" || item.level === "urgent");
      if (warn) {
        actions.push({
          id: `health-${warn.id}`,
          kind: "health",
          priority: "today",
          title: warn.title,
          detail: warn.action,
          basis: warn.evidence[0] ?? warn.detail,
          href: "/family/profile",
          actionLabel: "看趋势"
        });
      }
    } catch {
      // 健康数据不足时跳过，不影响其他建议。
    }

    // 5. 情绪：连续低落才出现，措辞克制。
    const moodSummary = await mood.summary(elderId, 7, now).catch(() => null);
    if (moodSummary?.suggestContact) {
      actions.push({
        id: "mood-contact",
        kind: "mood",
        priority: "today",
        title: "打个电话问问近况",
        detail: "长辈这两天说话时低落的时候多一些，听听就好，不用急着讲道理。",
        basis: moodSummary.note,
        href: "/family",
        actionLabel: "发个消息"
      });
    }

    // 6. 陪伴：久未联系或久无新故事，给一条轻量建议。
    const lastFamilyMessage = (await db.familyMessages.listByElder(elderId, 1))[0];
    const daysSinceContact = lastFamilyMessage
      ? Math.floor((now - lastFamilyMessage.createdAt) / DAY_MS)
      : 999;
    const recentMemories = await db.memories.countByElderSince(elderId, now - 7 * DAY_MS);
    if (daysSinceContact >= 3) {
      actions.push({
        id: "contact",
        kind: "contact",
        priority: daysSinceContact >= 7 ? "today" : "later",
        title: "跟长辈聊两句",
        detail: "好几天没联系了，一句问候就能让长辈安心不少。",
        basis: lastFamilyMessage
          ? `上次站内消息是 ${daysSinceContact} 天前。`
          : "还没有通过站内消息联系过长辈。",
        href: "/family",
        actionLabel: "发个消息"
      });
    } else if (recentMemories === 0) {
      actions.push({
        id: "story",
        kind: "story",
        priority: "later",
        title: "录一段长辈的故事",
        detail: "这周还没有新回忆，问一个小时候的问题，录三分钟就够。",
        basis: "最近 7 天没有新增口述回忆。",
        href: "/family/care",
        actionLabel: "去看看"
      });
    }

    return actions
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
      .slice(0, 5);
  }

  /** 一句话总览，给卡片顶部用。 */
  function headline(actions: FamilyAction[]): string {
    const urgent = actions.filter((item) => item.priority === "now").length;
    if (urgent > 0) return `有 ${urgent} 件需要马上留意的事`;
    if (actions.length > 0) return `今天有 ${actions.length} 件可以做的事`;
    return "今天一切平稳，打个电话问问就好";
  }

  return { list, headline };
}

export type FamilyActionsService = ReturnType<typeof createFamilyActionsService>;
