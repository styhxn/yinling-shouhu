import type { AppDb } from "../../store/db.js";
import { analyzeHealthTrend } from "../care/healthTrend.js";
import { buildGrowthProfile } from "../safety/antiFraudGrowth.js";
import type { AddressService } from "../location/address.js";

const LIVE_WINDOW_MS = 10 * 60 * 1000;

const ALERT_LABELS: Record<string, string> = {
  "geofence.exit": "离开安全范围",
  "geofence.enter": "回到安全范围",
  "location.stale": "位置长时间未更新",
  help_home: "找不到家求助",
  cooling_off: "转账冷静期",
  "fall.detected": "疑似跌倒"
};

function alertLabel(type?: string) {
  return (type ? ALERT_LABELS[type] : undefined) ?? "安全提醒";
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function createFamilyService(db: AppDb, address: AddressService) {
  async function summary(elderId: string) {
    const elder = await db.elders.getById(elderId);
    if (!elder) throw new Error("not_found");

    const location = await db.locations.latest(elderId);
    let resolved: Awaited<ReturnType<AddressService["reverse"]>> = null;
    if (location && location.source !== "demo") {
      try {
        resolved = await address.reverse(location);
      } catch {
        resolved = null;
      }
    }
    const medications = await db.medications.listByElder(elderId);
    const logs = await db.medicationLogs.listByElder(elderId, startOfToday(), Date.now());
    const dueToday = medications.reduce((count, med) => count + med.schedule.length, 0);
    const takenKeys = new Set(
      logs
        .filter((log) => log.status === "taken")
        .map((log) => `${log.medicationId}|${log.scheduledTime ?? ""}`)
    );
    const loggedKeys = new Set(
      logs.map((log) => `${log.medicationId}|${log.scheduledTime ?? ""}`)
    );
    const taken = Math.min(takenKeys.size, dueToday);
    const logged = Math.min(loggedKeys.size, dueToday);
    const adherencePct =
      dueToday > 0 && logged > 0 ? Math.min(100, Math.round((taken / dueToday) * 100)) : null;
    const alerts = await db.safetyAlerts.listByElder(elderId, "open");
    const pending = await db.familyConfirms.listPending(elderId);
    const memoryCount = await db.memories.countByElder(elderId);
    const roleplaySessions = await db.roleplaySessions.listByElder(elderId, 20);
    const antiFraudGrowth = buildGrowthProfile(elderId, roleplaySessions);

    return {
      elder: {
        id: elder.id,
        displayName: elder.displayName,
        birthYear: elder.birthYear
      },
      location: location
        ? {
            lat: location.lat,
            lng: location.lng,
            accuracy: location.accuracy,
            source: location.source,
            address: resolved?.address ?? null,
            live:
              location.source !== "demo" &&
              Date.now() - location.ts <= LIVE_WINDOW_MS,
            ts: location.ts
          }
        : null,
      medications: {
        items: medications.length,
        dueToday,
        taken,
        logged,
        adherencePct
      },
      alerts: {
        open: alerts.length,
        items: alerts.slice(0, 3)
      },
      pendingConfirms: pending.length,
      memoryCount,
      antiFraudGrowth: {
        attempts: antiFraudGrowth.attempts,
        averageScore: antiFraudGrowth.averageScore,
        level: antiFraudGrowth.level,
        weakest: antiFraudGrowth.weakest?.name ?? null,
        recommendedReason: antiFraudGrowth.recommendedReason
      }
    };
  }

  async function weeklyReport(elderId: string) {
    const elder = await db.elders.getById(elderId);
    if (!elder) throw new Error("not_found");

    const to = Date.now();
    const from = to - 7 * 24 * 60 * 60 * 1000;
    const medications = await db.medications.listByElder(elderId);
    const logs = await db.medicationLogs.listByElder(elderId, from, to);
    const alerts = (await db.safetyAlerts.listByElder(elderId)).filter(
      (alert) => alert.createdAt >= from
    );
    const memoryCount = await db.memories.countByElderSince(elderId, from);
    const pending = await db.familyConfirms.listPending(elderId);
    const vitals = await db.vitals.listByElder(elderId, from, to, 500);
    const healthTrend = analyzeHealthTrend(vitals, logs, to, 7);
    const growthSessions = await db.roleplaySessions.listByElder(elderId, 20);
    const growth = buildGrowthProfile(elderId, growthSessions, to);

    const scheduled = medications.reduce((count, med) => count + med.schedule.length, 0) * 7;
    const takenKeys = new Set(
      logs
        .filter((log) => log.status === "taken")
        .map((log) => `${log.medicationId}|${log.scheduledTime ?? ""}|${new Date(log.ts).toDateString()}`)
    );
    const skippedKeys = new Set(
      logs
        .filter((log) => log.status === "skipped")
        .map((log) => `${log.medicationId}|${log.scheduledTime ?? ""}|${new Date(log.ts).toDateString()}`)
    );
    const lateKeys = new Set(
      logs
        .filter((log) => log.status === "late")
        .map((log) => `${log.medicationId}|${log.scheduledTime ?? ""}|${new Date(log.ts).toDateString()}`)
    );
    const logged = new Set(
      logs.map((log) => `${log.medicationId}|${log.scheduledTime ?? ""}|${new Date(log.ts).toDateString()}`)
    ).size;
    const taken = Math.min(takenKeys.size, scheduled);
    const skipped = skippedKeys.size;
    const late = lateKeys.size;
    const adherencePct =
      scheduled > 0 && logged > 0 ? Math.min(100, Math.round((taken / scheduled) * 100)) : null;

    const sections = [
      {
        title: "用药",
        content:
          logged === 0
            ? "本周暂无用药记录。"
            : `本周计划 ${scheduled} 次，已记录服用 ${taken} 次，跳过 ${skipped} 次，延迟 ${late} 次。` +
              `按记录计算的依从率约 ${adherencePct}%。`
      },
      {
        title: "健康趋势",
        content: healthTrend.insights.length
          ? healthTrend.insights
              .slice(0, 3)
              .map((item) => `${item.title}：${item.detail}`)
              .join(" ")
          : "本周体征与用药记录没有明显异常趋势。"
      },
      {
        title: "安全",
        content:
          alerts.length > 0
            ? `本周有 ${alerts.length} 条安全提醒，最近一条是「${alertLabel(alerts[0]?.type)}」。`
            : "本周没有新的越界或反诈告警。"
      },
      {
        title: "陪伴",
        content:
          memoryCount > 0
            ? `本周新增 ${memoryCount} 段回忆，可以挑一段整理成故事。`
            : "本周还没有新回忆，可以找个时间陪长辈聊 10 分钟。"
      },
      {
        title: "反诈演练",
        content: growth.attempts
          ? `共完成 ${growth.attempts} 次演练，平均 ${growth.averageScore} 分。${growth.recommendedReason}`
          : "还没有演练记录，可以从冒充公检法场景开始练 3 分钟。"
      },
      {
        title: "待确认",
        content: pending.length > 0 ? `目前有 ${pending.length} 条待确认事项。` : "目前没有待确认事项。"
      }
    ];

    const suggestions: string[] = [];
    if (adherencePct !== null && adherencePct < 80) {
      suggestions.push("用药依从率偏低，建议设一个固定提醒，或让家人在饭后电话确认。");
    }
    if (logged === 0) suggestions.push("本周还没有用药记录，可以从今天开始打卡。");
    if (alerts.length > 0) suggestions.push("本周出现过安全提醒，建议和长辈一起回顾一次出行路线。");
    if (memoryCount === 0) suggestions.push("本周没有新增回忆，可以问一个童年问题，录 3 分钟就够。");
    if (pending.length > 0) suggestions.push("有待确认事项，请先处理转账/用药相关的高风险请求。");
    for (const insight of healthTrend.insights.filter((item) => item.level === "warn").slice(0, 2)) {
      suggestions.push(`${insight.title}，${insight.action}`);
    }
    if (suggestions.length === 0) suggestions.push("本周整体平稳，保持规律作息和每天一次简短通话即可。");

    return {
      period: { from, to },
      elder: { id: elder.id, displayName: elder.displayName },
      adherencePct,
      summary:
        `${adherencePct === null ? "本周暂无用药记录" : `本周用药依从率约 ${adherencePct}%`}，` +
        `安全提醒 ${alerts.length} 条，新增回忆 ${memoryCount} 段。`,
      sections,
      suggestions,
      healthInsights: healthTrend.insights,
      antiFraudGrowth: growth,
      disclaimer: "本简报由系统根据记录生成，仅供参考，不构成医疗建议。"
    };
  }

  return { summary, weeklyReport };
}

export type FamilyService = ReturnType<typeof createFamilyService>;
