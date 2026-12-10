import { describe, expect, it } from "vitest";
import { parseSseBlock, splitSseBlocks } from "./sse.js";

describe("parseSseBlock", () => {
  it("解析标准单块事件", () => {
    expect(parseSseBlock('event: token\ndata: {"text":"你好"}')).toEqual({
      event: "token",
      data: '{"text":"你好"}'
    });
  });

  it("缺省 event 时回落到 message", () => {
    expect(parseSseBlock("data: 1")).toEqual({ event: "message", data: "1" });
  });

  it("把多行 data 用换行拼接，而不是只取第一行", () => {
    expect(parseSseBlock('event: done\ndata: {"a":\ndata: 1}')).toEqual({
      event: "done",
      data: '{"a":\n1}'
    });
  });

  it("兼容 CRLF 与单独 CR", () => {
    expect(parseSseBlock("event: tool_call\r\ndata: {\"x\":1}\r\n")).toEqual({
      event: "tool_call",
      data: '{"x":1}'
    });
  });

  it("去掉 data 后的一个前导空格，但保留其余空格", () => {
    expect(parseSseBlock("data:  两段  空格")).toEqual({ event: "message", data: " 两段  空格" });
  });

  it("忽略注释、id、retry 与未知字段", () => {
    expect(
      parseSseBlock(": keep-alive\nid: 7\nretry: 3000\nfoo: bar\nevent: token\ndata: ok")
    ).toEqual({ event: "token", data: "ok" });
  });

  it("没有 data 行时返回 null（心跳块不应触发回调）", () => {
    expect(parseSseBlock(": ping")).toBeNull();
    expect(parseSseBlock("event: ping\nid: 1")).toBeNull();
  });
});

describe("splitSseBlocks", () => {
  it("切出完整块并保留未完成尾部", () => {
    const { blocks, rest } = splitSseBlocks("data: a\n\ndata: b\n\ndata: c");
    expect(blocks).toEqual(["data: a", "data: b"]);
    expect(rest).toBe("data: c");
  });

  it("CRLF 空行也能正确分块", () => {
    const { blocks, rest } = splitSseBlocks("event: token\r\ndata: 1\r\n\r\ndata: 2\r\n");
    // 分块时统一换行，交给 parseSseBlock 处理；这里断言归一化后的 LF 形式。
    expect(blocks).toEqual(["event: token\ndata: 1"]);
    expect(rest).toBe("data: 2\n");
  });

  it("过滤纯空白块", () => {
    const { blocks } = splitSseBlocks("data: a\n\n   \n\ndata: b\n\n");
    expect(blocks).toEqual(["data: a", "data: b"]);
  });

  it("末尾没有空行时 rest 仍保留，供流结束时冲刷", () => {
    const { blocks, rest } = splitSseBlocks("event: done\ndata: {\"ok\":true}");
    expect(blocks).toEqual([]);
    expect(rest).toBe('event: done\ndata: {"ok":true}');
  });
});
