import fs from "node:fs/promises";
import path from "node:path";
import type { AppConfig } from "../config.js";
import type { AppDb } from "../store/db.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export type MaintenanceResult = {
  locations: number;
  toolLogs: number;
  auditLogs: number;
  alerts: number;
  posters: number;
  agentTraces: number;
  agentBriefs: number;
  uploads: number;
};

export function createMaintenance(db: AppDb, config: AppConfig) {
  function dateKey(ts: number) {
    const d = new Date(ts);
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${month}-${day}`;
  }

  async function pruneUploads(cutoff: number): Promise<number> {
    const [stale, referenced] = await Promise.all([
      db.uploads.listOlderThan(cutoff),
      db.uploads.referencedIds()
    ]);
    const inUse = new Set(referenced);
    let removed = 0;
    for (const upload of stale) {
      if (inUse.has(upload.id)) continue;
      await db.uploads.remove(upload.id);
      removed += 1;
      // 文件名由服务端生成，仍按 basename 收敛一次，避免历史脏数据跳出上传目录。
      const target = path.join(config.uploadsDir, path.basename(upload.path));
      await fs.rm(target, { force: true }).catch(() => undefined);
    }
    return removed;
  }

  async function prune(now = Date.now()): Promise<MaintenanceResult> {
    const [locations, toolLogs, auditLogs, alerts, posters, agentTraces, agentBriefs] =
      await Promise.all([
        db.locations.deleteBefore(now - config.retention.locationDays * DAY_MS),
        db.toolLogs.deleteBefore(now - config.retention.toolLogDays * DAY_MS),
        db.auditLogs.deleteBefore(now - config.retention.auditDays * DAY_MS),
        db.safetyAlerts.deleteHandledBefore(now - config.retention.alertDays * DAY_MS),
        db.missingPosters.deleteExpiredBefore(now - config.retention.posterDays * DAY_MS),
        db.agentTraces.deleteBefore(now - config.retention.toolLogDays * DAY_MS),
        db.agentBriefs.deleteBefore(dateKey(now - 90 * DAY_MS))
      ]);
    const uploads = await pruneUploads(now - config.retention.uploadDays * DAY_MS);
    return { locations, toolLogs, auditLogs, alerts, posters, agentTraces, agentBriefs, uploads };
  }

  return { prune };
}

export type Maintenance = ReturnType<typeof createMaintenance>;
