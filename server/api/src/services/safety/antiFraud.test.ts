import { describe, expect, it } from "vitest";
import { StubModelRouter } from "../../testUtils.js";
import { createAntiFraudService } from "./antiFraud.js";

function service() {
  // embed 返回空向量 → 走纯关键词路径，正好覆盖「未订阅向量模型」的真实场景。
  return createAntiFraudService(new StubModelRouter({}));
}

describe("反诈知识库", () => {
  it("覆盖常见针对长辈的骗局，条目数不少于 24", () => {
    expect(service().entries().length).toBeGreaterThanOrEqual(24);
  });

  it("口语「杀猪盘」能召回虚假投资条目", async () => {
    const hits = await service().search("网上认识的人带我做杀猪盘，现在提现要我先充值");
    expect(hits.some((hit) => hit.id === "af_investment")).toBe(true);
  });

  it("口语「养老金补发」能召回社保认证条目", async () => {
    const hits = await service().search("短信说养老金补发，要点链接刷脸认证");
    expect(hits.some((hit) => hit.id === "af_pension_cert")).toBe(true);
  });

  it("「孩子出事住院」能召回冒充亲友条目", async () => {
    const hits = await service().search("打电话说孙子出车祸住院了，让我马上汇钱别告诉其他人");
    expect(hits.some((hit) => hit.id === "af_family_emergency")).toBe(true);
  });

  it("结果带分数与可执行建议，不暴露内部关键词", async () => {
    const hits = await service().search("冒充公检法让我把钱转到安全账户");
    expect(hits.length).toBeGreaterThan(0);
    const first = hits[0]!;
    expect(first.score).toBeGreaterThan(0);
    expect(first.actions.length).toBeGreaterThan(0);
    expect("keywords" in first).toBe(false);
  });

  it("BM25 + 重排把最相关案例排在首位，并保留可引用来源", async () => {
    const hits = await service().search("警察说我涉嫌洗钱，要把钱转到安全账户接受审查并保密");
    expect(hits[0]?.id).toBe("af_police");
    expect(hits[0]?.source.url).toMatch(/^https:\/\//);
    expect(hits[0]?.score).toBeGreaterThan(hits[1]?.score ?? 0);
  });

  it("空查询不返回案例", async () => {
    expect(await service().search("")).toEqual([]);
  });
});
