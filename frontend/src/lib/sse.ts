import { API_BASE, ApiError } from "./http.js";

export type SseHandler = (event: string, data: any) => void;

export type SseMessage = { event: string; data: string };

/**
 * 按 SSE 规范解析一个事件块。
 * 兼容多行 data（用 \n 拼接）、缺省 event（默认 message）、
 * 注释行、id/retry 字段，以及 CRLF / CR / LF 三种换行。
 */
export function parseSseBlock(block: string): SseMessage | null {
  const lines = block.split(/\r\n|\n|\r/);
  let event = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    if (field === "event") {
      event = value || "message";
    } else if (field === "data") {
      dataLines.push(value);
    }
    // id / retry / 未知字段按规范忽略
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
}

/** 从缓冲区切出完整事件块，返回尚未成块的尾部。 */
export function splitSseBlocks(buffer: string): { blocks: string[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const parts = normalized.split("\n\n");
  const rest = parts.pop() ?? "";
  return { blocks: parts.filter((part) => part.trim().length > 0), rest };
}

export async function streamAgent(
  body: unknown,
  onEvent: SseHandler,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE}/agent/chat`, {
    method: "POST",
    credentials: "include",
    headers: {
      "content-type": "application/json",
      accept: "text/event-stream"
    },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  });

  if (!res.ok) {
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    throw new ApiError(
      typeof json?.error === "string" ? json.error : `http_${res.status}`,
      typeof json?.message === "string" ? json.message : "",
      res.status,
      typeof json?.requestId === "string" ? json.requestId : undefined
    );
  }

  if (!res.body) throw new ApiError("empty_stream", "回答流为空", res.status);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const emit = (block: string) => {
    const message = parseSseBlock(block);
    if (!message) return;
    try {
      onEvent(message.event, JSON.parse(message.data));
    } catch {
      onEvent(message.event, message.data);
    }
  };

  const push = (chunk: string) => {
    buffer += chunk;
    const { blocks, rest } = splitSseBlocks(buffer);
    buffer = rest;
    for (const block of blocks) emit(block);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      push(decoder.decode(value, { stream: true }));
    }
    // TextDecoder 收尾 + 冲刷没有以空行结尾的最后一块，避免丢掉 done 事件。
    push(decoder.decode());
    if (buffer.trim()) emit(buffer);
  } finally {
    reader.releaseLock();
  }
}
