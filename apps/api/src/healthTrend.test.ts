import { describe, expect, it } from "vitest";
import { analyzeHealthTrend } from "./services/care/healthTrend.js";
import type { DbMedicationLog, DbVitalRecord } from "./store/db.js";

const NOW = new Date("2026-12-10T12:00:00Z").getTime();
const DAY = 24 * 60 * 60 * 1000;

function vital(
  id: string,
  daysAgo: number,
  systolic: number | null,
  glucose: number | null = null,
  diastolic: number | null = null
): DbVitalRecord {
  return {
    id,
    elderId: "e1",
    systolic,
    diastolic,
    glucose,
    ts: NOW - daysAgo * DAY,
    source: "demo"
  };
}

function log(id: string, daysAgo: number, status: "taken" | "skipped" | "late", slot = "08:00"): DbMedicationLog {
  return {
    id,
    elderId: "e1",
    medicationId: "m1",
    status,
    scheduledTime: slot,
    ts: NOW - daysAgo * DAY
  };
}

describe("health trend insights", () => {
  it("returns no insights when there is not enough data", () => {
    const report = analyzeHealthTrend([vital("v1", 0, 130)], [], NOW);
    expect(report.engine).toBe("rules");
    expect(report.insights).toEqual([]);
    expect(report.adherencePct).toBeNull();
  });

  it("detects repeated systolic outliers above the usual range", () => {
    const vitals = [
      vital("v1", 5, 158),
      vital("v2", 4, 162),
      vital("v3", 3, 155),
      vital("v4", 2, 160),
      vital("v5", 1, 159)
    ];
    const report = analyzeHealthTrend(vitals, [], NOW);
    const outlier = report.insights.find((item) => item.id === "vital_outlier_systolic");
    expect(outlier).toBeDefined();
    expect(outlier?.level).toBe("warn");
    expect(outlier?.sourceIds).toContain("v1");
    expect(outlier?.detail).toContain("高于");
  });

  it("detects a rising glucose trend with week-based estimate", () => {
    const vitals = [
      vital("v1", 9, 120, 5.6),
      vital("v2", 7, 120, 6.2),
      vital("v3", 5, 120, 6.9),
      vital("v4", 3, 120, 7.5),
      vital("v5", 1, 120, 8.1)
    ];
    const report = analyzeHealthTrend(vitals, [], NOW);
    const trend = report.insights.find((item) => item.id === "vital_trend_glucose");
    expect(trend).toBeDefined();
    expect(trend?.detail).toContain("上升");
    expect(trend?.detail).toContain("mmol/L/周");
  });

  it("computes adherence and identifies the worst time slot", () => {
    const logs = [
      log("l1", 6, "taken", "08:00"),
      log("l2", 5, "skipped", "20:00"),
      log("l3", 4, "taken", "08:00"),
      log("l4", 3, "skipped", "20:00"),
      log("l5", 2, "taken", "08:00"),
      log("l6", 1, "late", "20:00")
    ];
    const report = analyzeHealthTrend([], logs, NOW);
    expect(report.adherencePct).toBe(50);
    const adherence = report.insights.find((item) => item.id === "adherence_low");
    expect(adherence).toBeDefined();
    const missed = report.insights.find((item) => item.kind === "missed_pattern");
    expect(missed?.detail).toContain("20:00");
    expect(missed?.sourceIds).toEqual(expect.arrayContaining(["l2", "l4"]));
  });

  it("ignores records outside the window", () => {
    const vitals = [vital("old", 60, 190)];
    const report = analyzeHealthTrend(vitals, [], NOW, 30);
    expect(report.vitalsCount).toBe(0);
    expect(report.insights).toEqual([]);
  });
});
