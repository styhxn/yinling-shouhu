import type { FastifyPluginAsync } from "fastify";
import type { AppEvent } from "@eha/shared";
import type { SessionUser } from "../services/auth/types.js";
import { readCookie, verifySessionToken } from "../services/auth/session.js";

export function eventElderId(event: AppEvent): string | null {
  if (event.type === "safety.alert") {
    const alert = (event.payload as { alert?: { elderId?: unknown } }).alert;
    return typeof alert?.elderId === "string" ? alert.elderId : null;
  }
  if (event.type === "safety.alert.updated") {
    const alert = (event.payload as { alert?: { elderId?: unknown } }).alert;
    return typeof alert?.elderId === "string" ? alert.elderId : null;
  }
  if (event.type === "location.updated") {
    const elderId = (event.payload as { elderId?: unknown }).elderId;
    return typeof elderId === "string" ? elderId : null;
  }
  if (event.type === "family.confirm.requested" || event.type === "family.confirm.responded") {
    const confirm = (event.payload as { confirm?: { elderId?: unknown } }).confirm;
    return typeof confirm?.elderId === "string" ? confirm.elderId : null;
  }
  if (event.type === "family.message" || event.type === "elder.message") {
    const elderId = (event.payload as { elderId?: unknown }).elderId;
    return typeof elderId === "string" ? elderId : null;
  }
  if (event.type === "care.nudge") {
    const elderId = (event.payload as { elderId?: unknown }).elderId;
    return typeof elderId === "string" ? elderId : null;
  }
  return null;
}

export function canReceiveEvent(
  user: SessionUser | null,
  event: AppEvent,
  familyElderIds: string[]
): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  const elderId = eventElderId(event);
  // 没有长辈归属的事件（旧版 qa/profile 广播）一律不下发，避免跨账号泄露。
  if (!elderId) return false;
  // 主动关怀按渠道分流：长辈只收照顾自己的话，家人只收生活简报，互不串台。
  if (event.type === "care.nudge") {
    const channel = (event.payload as { channel?: unknown }).channel;
    if (user.role === "elder") return user.elderId === elderId && channel === "elder";
    if (user.role === "family") return familyElderIds.includes(elderId) && channel === "family";
    return false;
  }
  if (user.role === "elder") return user.elderId === elderId;
  if (user.role === "family") return familyElderIds.includes(elderId);
  return false;
}

export const wsRoutes: FastifyPluginAsync = async (server) => {
  server.get("/ws", { websocket: true }, async (socket, req) => {
    const token = readCookie(req.headers.cookie, server.config.cookieName);
    const user = token ? verifySessionToken(token, server.config.sessionSecret) : null;
    if (!user) {
      socket.close(4401, "unauthorized");
      return;
    }

    const familyElderIds =
      user.role === "family"
        ? (await server.db.users.listFamilyLinks(user.userId)).map((link) => link.elderId)
        : [];

    const unsubscribe = server.eventBus.subscribe((event) => {
      if (!canReceiveEvent(user, event, familyElderIds)) return;
      try {
        socket.send(JSON.stringify(event));
      } catch {
        undefined;
      }
    });

    let alive = true;
    const heartbeat = setInterval(() => {
      if (!alive) {
        socket.terminate();
        return;
      }
      alive = false;
      try {
        socket.ping();
      } catch {
        undefined;
      }
    }, 30_000);
    heartbeat.unref?.();

    socket.on("pong", () => {
      alive = true;
    });
    socket.on("message", (raw: { toString(): string }) => {
      if (raw.toString() !== "ping") return;
      try {
        socket.send("pong");
      } catch {
        undefined;
      }
    });

    socket.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
};
