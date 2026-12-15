import { describe, expect, it } from "vitest";
import { FallbackModelRouter } from "./services/llm/router.js";
import { ModelError } from "./services/llm/types.js";
import type {
  ChatJSONRequest,
  ChatStreamEvent,
  ChatStreamRequest,
  ModelRouter,
  VisionJSONRequest
} from "./services/llm/types.js";

class FailingProvider implements ModelRouter {
  readonly mode = "live" as const;

  constructor(private readonly emitFirst: boolean) {}

  async *chatStream(_req: ChatStreamRequest): AsyncIterable<ChatStreamEvent> {
    if (this.emitFirst) yield { type: "token", text: "半句" };
    throw new ModelError("network", "upstream down");
  }

  async chatJSON<T>(_req: ChatJSONRequest<T>): Promise<T> {
    throw new ModelError("network", "upstream down");
  }

  async visionJSON<T>(_req: VisionJSONRequest<T>): Promise<T> {
    throw new ModelError("network", "upstream down");
  }

  async embed(): Promise<number[][]> {
    throw new ModelError("network", "upstream down");
  }
}

class StubProvider implements ModelRouter {
  readonly mode = "live" as const;

  constructor(private readonly text: string) {}

  async *chatStream(_req: ChatStreamRequest): AsyncIterable<ChatStreamEvent> {
    yield { type: "token", text: this.text };
    yield { type: "done" };
  }

  async chatJSON<T>(req: ChatJSONRequest<T>): Promise<T> {
    return req.schema.parse({}) as T;
  }

  async visionJSON<T>(req: VisionJSONRequest<T>): Promise<T> {
    return req.schema.parse({}) as T;
  }

  async embed(): Promise<number[][]> {
    return [[]];
  }
}

describe("model fallback", () => {
  it("falls back to the deterministic mock when every provider fails before output", async () => {
    const router = new FallbackModelRouter([new FailingProvider(false)]);
    const events: ChatStreamEvent[] = [];
    for await (const event of router.chatStream({
      messages: [{ role: "user", content: "你好" }]
    })) {
      events.push(event);
    }
    const text = events
      .filter((event): event is Extract<ChatStreamEvent, { type: "token" }> => event.type === "token")
      .map((event) => event.text)
      .join("");
    const done = events.find((event) => event.type === "done");
    expect(text.length).toBeGreaterThan(0);
    expect(done && "fallback" in done ? done.fallback : false).toBe(true);
    // fallback 标记只应落在 done 事件上：runner 据此如实标注轨迹来源并下发给前端，
    // token 事件不得携带，否则前端会把整段回答误判为兜底。
    expect(events.some((event) => event.type !== "done" && "fallback" in event)).toBe(false);
  });

  it("switches to the next live model when the primary fails before output", async () => {
    // 多重保险：主模型未输出任何内容就失败时，自动接管备用模型，且不得标记为兜底。
    const router = new FallbackModelRouter([
      new FailingProvider(false),
      new StubProvider("备用模型的回答")
    ]);
    const events: ChatStreamEvent[] = [];
    for await (const event of router.chatStream({
      messages: [{ role: "user", content: "你好" }]
    })) {
      events.push(event);
    }
    const text = events
      .filter((event): event is Extract<ChatStreamEvent, { type: "token" }> => event.type === "token")
      .map((event) => event.text)
      .join("");
    const done = events.find((event) => event.type === "done");
    expect(text).toBe("备用模型的回答");
    expect(done && "fallback" in done ? done.fallback : false).toBe(false);
  });

  it("does not restart mid-answer when a provider fails after partial output", async () => {
    const router = new FallbackModelRouter([new FailingProvider(true)]);
    const seen: string[] = [];
    const consume = async () => {
      for await (const event of router.chatStream({
        messages: [{ role: "user", content: "你好" }]
      })) {
        if (event.type === "token") seen.push(event.text);
      }
    };
    await expect(consume()).rejects.toThrow("upstream down");
    expect(seen).toEqual(["半句"]);
  });
});
