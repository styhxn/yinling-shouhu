import React from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Icon } from "./Icon.js";
import { api } from "../../lib/api.js";
import { streamAgent } from "../../lib/sse.js";
import { asrErrorZh, asrSupportIssue, AsrError, startRecognizeZhBuffered, type AsrStatus } from "../voice/asr.js";
import { speakNow, stopSpeaking } from "../voice/tts.js";
import { useTtsState } from "../voice/useTtsState.js";
import { useToast } from "../state/toast.js";
import { useAuth } from "../state/auth.js";
import { ChatWelcome, type ChatWelcomeContext } from "./ChatWelcome.js";
import { trapTabKey } from "./focusTrap.js";
import type { ChatMessage, PendingConfirmation, ToolEvent } from "../../lib/types.js";
import "./assistant.css";

const TOOL_LABELS: Record<string, string> = {
  get_weather: "查询天气",
  get_health_records: "看看健康档案",
  get_family_messages: "看看家人留言",
  get_medications: "看看该吃什么药",
  get_medication_safety: "核对药和吃的东西冲不冲突",
  get_diet_plan: "想今天的食谱",
  check_food: "判断能不能吃",
  help_me_get_home: "通知家人并指路",
  search_memories: "回想以前说过的话",
  get_memory_profile: "想起平时常说的事",
  check_scam: "辨别是不是骗局",
  start_cooling_off: "先缓一缓再转账",
  get_location: "看看现在在哪"
};

const QUICK_PROMPTS = [
  "今天吃什么合适？",
  "我能吃红烧肉吗？",
  "我该吃药了吗？",
  "有人让我转账，怎么办？"
];

function uid() {
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function nowLabel() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function toolLabel(name: string) {
  return TOOL_LABELS[name] ?? "正在查";
}

function renderInline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function FormattedText({ content }: { content: string }) {
  return (
    <div className="yl-richText">
      {content.split(/\r?\n/).map((raw, index) => {
        const line = raw.trim();
        if (!line) return <span key={index} className="yl-richTextGap" aria-hidden="true" />;
        const heading = line.match(/^#{1,4}\s+(.*)$/);
        if (heading) {
          return <strong key={index} className="yl-richTextHeading">{renderInline(heading[1] ?? "")}</strong>;
        }
        const ordered = line.match(/^(\d+)[.、]\s*(.*)$/);
        if (ordered) {
          return (
            <p key={index} className="yl-richTextItem">
              <span className="yl-richTextNum" aria-hidden="true">{ordered[1]}</span>
              <span>{renderInline(ordered[2] ?? "")}</span>
            </p>
          );
        }
        const bullet = line.match(/^[-*•]\s+(.*)$/);
        if (bullet) {
          return (
            <p key={index} className="yl-richTextItem">
              <span className="yl-richTextNum" aria-hidden="true">·</span>
              <span>{renderInline(bullet[1] ?? "")}</span>
            </p>
          );
        }
        return <p key={index}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function speechText(content: string) {
  return content
    .replace(/\*\*/g, "")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*(\d+)[.、]\s*/gm, "$1、");
}

function ToolChip({ tool }: { tool: ToolEvent }) {
  return (
    <div className={`yl-toolChip yl-toolChip--${tool.status}`}>
      <span className="yl-toolIcon">
        {tool.status === "running" ? (
          <Icon name="spinner" size="sm" className="yl-spin" />
        ) : tool.status === "done" ? (
          <Icon name="check" size="sm" />
        ) : (
          <Icon name="close" size="sm" />
        )}
      </span>
      <span className="yl-toolName">{toolLabel(tool.name)}</span>
      <span className="yl-toolSummary">
        {tool.status === "running"
          ? "正在处理…"
          : tool.summary ?? (tool.ok ? "已完成" : "未完成")}
      </span>
      {typeof tool.latencyMs === "number" && tool.status !== "running" ? (
        <span className="yl-toolLatency">
          {tool.latencyMs < 10 ? "本地" : `${tool.latencyMs}ms`}
        </span>
      ) : null}
    </div>
  );
}

function MessageBubble({
  message,
  onRead
}: {
  message: ChatMessage;
  onRead: (content: string) => void;
}) {
  const isUser = message.role === "user";
  const { me } = useAuth();
  const isFamily = me?.user.role === "family";
  return (
    <div className={`yl-chatMsg ${isUser ? "yl-chatMsg--user" : "yl-chatMsg--bot"}`}>
      <div className="yl-chatAvatar">
        <Icon name={isUser ? "user" : "bot"} size="sm" />
      </div>
      <div className="yl-chatBody">
        {message.toolEvents.length > 0 && (
          <div className="yl-toolList">
            {message.toolEvents.map((tool) => (
              <ToolChip key={`${tool.id}_${tool.name}`} tool={tool} />
            ))}
          </div>
        )}
        {message.imageUrls?.length ? (
          <div className="yl-chatImages">
            {message.imageUrls.map((url, index) => (
              <img key={`${url}_${index}`} src={url} alt="发出的图片" className="yl-chatImage" />
            ))}
          </div>
        ) : null}
        {message.content ? (
          <div className={`yl-bubble ${message.error ? "yl-bubble--error" : ""}`}>
            <FormattedText content={message.content} />
          </div>
        ) : message.toolEvents.length === 0 && !message.imageUrls?.length ? (
          <div className="yl-bubble yl-bubble--typing">
            <span className="yl-dot" />
            <span className="yl-dot" />
            <span className="yl-dot" />
          </div>
        ) : null}
        {message.riskLevel === "high" && (
          <div className="yl-riskInline">
            <Icon name="alertTriangle" size="sm" />
            <span>这条信息风险很高，先不要转账。</span>
            <a href="tel:96110" className="yl-linkBtn">拨打 96110</a>
          </div>
        )}
        {!isUser && message.citations && message.citations.length > 0 && (
          <div className="yl-citations">
            <span className="yl-citationsLabel">依据</span>
            {message.citations.map((citation, index) =>
              citation.type === "memory" ? (
                isFamily ? (
                  <span
                    key={`${citation.id ?? citation.title}_${index}`}
                    className="yl-citationChip yl-citationChip--static"
                  >
                    <Icon name="bookOpen" size="sm" />
                    {citation.title}
                  </span>
                ) : (
                  <Link
                    key={`${citation.id ?? citation.title}_${index}`}
                    to="/elder/story"
                    className="yl-citationChip"
                  >
                    <Icon name="bookOpen" size="sm" />
                    {citation.title}
                  </Link>
                )
              ) : citation.url ? (
                <a
                  key={`${citation.url}_${index}`}
                  href={citation.url}
                  target="_blank"
                  rel="noreferrer"
                  className="yl-citationChip"
                >
                  <Icon name="link" size="sm" />
                  {citation.title}
                </a>
              ) : (
                <span key={`${citation.title}_${index}`} className="yl-citationChip">
                  {citation.title}
                </span>
              )
            )}
          </div>
        )}
        {!isUser && message.traceId && (
          <Link to={`${isFamily ? "/family" : "/elder"}/trace/${message.traceId}`} className="yl-traceLink">
            <Icon name="sparkles" size="sm" />
            看看 它是怎么判的
          </Link>
        )}
        <div className="yl-chatMeta">
          <span>{message.time}</span>
          {!isUser && message.content && (
            <button
              type="button"
              className="yl-iconBtn"
              aria-label="朗读"
              onClick={() => {
                onRead(message.content);
              }}
            >
              <Icon name="volume" size="sm" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ConfirmationDialog({
  pending,
  onDecision,
  onExpired
}: {
  pending: PendingConfirmation;
  onDecision: (decision: "approve" | "cancel") => void;
  onExpired: () => void;
}) {
  const [remaining, setRemaining] = React.useState(() => Math.max(0, pending.expiresAt - Date.now()));
  const expiredRef = React.useRef(false);
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onDecision("cancel");
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onDecision]);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      const left = Math.max(0, pending.expiresAt - Date.now());
      setRemaining(left);
      if (left <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpired();
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [pending.expiresAt, onExpired]);

  const expired = remaining <= 0;
  const seconds = Math.ceil(remaining / 1000);

  return createPortal(
    <div
      className="yl-modalOverlay"
      role="dialog"
      aria-modal="true"
      aria-label="需要确认"
      onKeyDown={trapTabKey}
    >
      <div className="yl-modal">
        <div className="yl-modalIcon">
          <Icon name="alertTriangle" size="lg" />
        </div>
        <h2>需要您确认</h2>
        <p>{pending.summary}</p>
        <div className="yl-modalCountdown">
          {expired ? "确认已过期，请重新发起" : `${seconds} 秒内确认`}
        </div>
        <div className="yl-modalActions">
          <button
            ref={cancelRef}
            type="button"
            className="btn"
            onClick={() => onDecision("cancel")}
          >
            取消
          </button>
          <button
            type="button"
            className="btn btnDanger"
            disabled={expired}
            onClick={() => onDecision("approve")}
          >
            同意继续
          </button>
        </div>
        <p className="yl-modalHint">本系统不会执行真实转账，只会暂停并通知家人。</p>
      </div>
    </div>,
    document.body
  );
}

export function ChatPanel({
  onClose,
  variant = "page",
  muted = false,
  onToggleMute,
  autoSpeak = false,
  autoStartVoice = false,
  welcomeContext,
  onAcknowledgeFamilyMessage
}: {
  onClose?: () => void;
  variant?: "page" | "float" | "kiosk";
  muted?: boolean;
  onToggleMute?: () => void;
  autoSpeak?: boolean;
  autoStartVoice?: boolean;
  welcomeContext?: ChatWelcomeContext | null;
  onAcknowledgeFamilyMessage?: () => void;
}) {
  const toast = useToast();
  const speaking = useTtsState();
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [sessionId, setSessionId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"idle" | "streaming" | "waiting" | "error">("idle");
  const [pending, setPending] = React.useState<PendingConfirmation | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [asrStatus, setAsrStatus] = React.useState<AsrStatus | null>(null);
  const [voiceReview, setVoiceReview] = React.useState(false);
  const [pendingImages, setPendingImages] = React.useState<File[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const asrIssue = React.useMemo(() => asrSupportIssue(), []);

  const abortRef = React.useRef<AbortController | null>(null);
  const stopAsrRef = React.useRef<null | (() => void)>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = React.useRef(true);
  const sessionRef = React.useRef<string | null>(null);
  const lastAssistantTextRef = React.useRef("");
  const autoStartedRef = React.useRef(false);

  React.useEffect(() => {
    sessionRef.current = sessionId;
  }, [sessionId]);

  // 离开页面时释放麦克风、SSE 和播报，避免后台继续录音或朗读。
  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopAsrRef.current?.();
      stopSpeaking();
    };
  }, []);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    // 流式输出时不要用 smooth，否则每个 token 都会打断滚动动画，长辈想往上翻也会被拽回。
    el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

  function handleChatScroll(event: React.UIEvent<HTMLDivElement>) {
    const el = event.currentTarget;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  React.useEffect(() => {
    if (!autoStartVoice || autoStartedRef.current || asrIssue) return;
    autoStartedRef.current = true;
    const timer = window.setTimeout(() => startVoice(), 500);
    return () => {
      window.clearTimeout(timer);
      // StrictMode 会先执行一次清理再重跑 effect，不重置会导致自动语音永远不启动。
      autoStartedRef.current = false;
    };
  }, [autoStartVoice, asrIssue]);

  function updateLastAssistant(updater: (message: ChatMessage) => ChatMessage) {
    setMessages((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if (next[i]?.role === "assistant") {
          next[i] = updater(next[i]!);
          break;
        }
      }
      return next;
    });
  }

  function handleEvent(event: string, data: any) {
    switch (event) {
      case "meta":
        setSessionId(data.sessionId);
        break;
      case "token":
        lastAssistantTextRef.current += data.text ?? "";
        updateLastAssistant((message) => ({ ...message, content: message.content + (data.text ?? "") }));
        break;
      case "tool_call": {
        const tool: ToolEvent = {
          id: data.id,
          name: data.name,
          args: data.args,
          risk: data.risk,
          status: "running"
        };
        updateLastAssistant((message) => ({ ...message, toolEvents: [...message.toolEvents, tool] }));
        break;
      }
      case "tool_result":
        setMessages((prev) =>
          prev.map((message) => ({
            ...message,
            toolEvents: message.toolEvents.map((tool) =>
              tool.id === data.id
                ? {
                    ...tool,
                    status: data.ok ? "done" : "error",
                    ok: Boolean(data.ok),
                    summary: data.summary,
                    latencyMs: data.latencyMs
                  }
                : tool
            )
          }))
        );
        break;
      case "confirmation_required":
        setPending({
          id: data.id,
          tool: data.tool,
          summary: data.summary,
          risk: "high",
          expiresAt: data.expiresAt
        });
        setStatus("waiting");
        break;
      case "done":
        setSessionId(data.sessionId ?? sessionRef.current);
        updateLastAssistant((message) => ({
          ...message,
          riskLevel: data.riskLevel,
          citations: Array.isArray(data.citations) ? data.citations : [],
          ...(typeof data.traceId === "string" ? { traceId: data.traceId } : {})
        }));
        if (autoSpeak && !muted) {
          const reply = lastAssistantTextRef.current.trim();
          if (reply) {
            stopSpeaking();
            speakNow(speechText(reply));
          }
        }
        setStatus("idle");
        break;
      case "error":
        setError(data.message ?? "服务暂时不可用");
        updateLastAssistant((message) => ({
          ...message,
          content: message.content || "抱歉，我刚才没听清。",
          error: true
        }));
        setStatus("error");
        break;
      default:
        break;
    }
  }

  async function run(body: Record<string, unknown>) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setStatus("streaming");

    try {
      await streamAgent(body, handleEvent, controller.signal);
      setStatus((prev) => (prev === "waiting" ? "waiting" : "idle"));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setStatus("idle");
        return;
      }
      const message = err instanceof Error ? err.message : "连接失败";
      setError(message);
      updateLastAssistant((msg) =>
        msg.content
          ? msg
          : { ...msg, content: "网络好像断了，您再试一次，或者稍后叫我。", error: true }
      );
      setStatus("error");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function readAloud(content: string) {
    if (muted && onToggleMute) onToggleMute();
    stopSpeaking();
    speakNow(speechText(content));
  }

  async function send(text: string, images?: File[]) {
    const q = text.trim();
    const files = images ?? pendingImages;
    if ((!q && !files.length) || status === "streaming" || status === "waiting" || uploading) return;
    stopVoice();
    stopSpeaking();
    stickToBottomRef.current = true;
    lastAssistantTextRef.current = "";
    setInput("");
    setVoiceReview(false);

    let attachments: { kind: "image"; id: string }[] = [];
    let imageUrls: string[] = [];
    if (files.length) {
      setUploading(true);
      try {
        const uploaded = await Promise.all(
          files.slice(0, 4).map((file) => api.uploads.image(file, "scam"))
        );
        attachments = uploaded.map((item) => ({ kind: "image" as const, id: item.upload.id }));
        imageUrls = uploaded.map((item) => item.upload.url);
      } catch (err) {
        setError(err instanceof Error ? `图片上传失败：${err.message}` : "图片上传失败，请重试");
        setUploading(false);
        return;
      }
      setUploading(false);
      setPendingImages([]);
      if (fileRef.current) fileRef.current.value = "";
    }

    const shownContent = [q, files.length ? `（发来 ${files.length} 张图片）` : ""]
      .filter(Boolean)
      .join("\n");
    setMessages((prev) => [
      ...prev,
      {
        id: uid(),
        role: "user",
        content: shownContent,
        toolEvents: [],
        ...(imageUrls.length ? { imageUrls } : {}),
        time: nowLabel()
      },
      { id: uid(), role: "assistant", content: "", toolEvents: [], time: nowLabel() }
    ]);
    await run({
      message: q,
      ...(attachments.length ? { attachments } : {}),
      ...(sessionRef.current ? { sessionId: sessionRef.current } : {})
    });
  }

  async function decide(decision: "approve" | "cancel") {
    if (!pending || !sessionRef.current) return;
    const current = pending;
    lastAssistantTextRef.current = "";
    setPending(null);
    setMessages((prev) => [
      ...prev,
      { id: uid(), role: "assistant", content: "", toolEvents: [], time: nowLabel() }
    ]);
    await run({
      sessionId: sessionRef.current,
      confirmationId: current.id,
      confirmationDecision: decision,
      message: ""
    });
  }

  function stop() {
    abortRef.current?.abort();
    stopVoice();
    setStatus("idle");
    setMessages((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      if (
        last &&
        last.role === "assistant" &&
        !last.content &&
        (last.toolEvents?.length ?? 0) === 0
      ) {
        next.pop();
      }
      return next;
    });
  }

  function clearAll() {
    stop();
    stopVoice();
    stopSpeaking();
    lastAssistantTextRef.current = "";
    setMessages([]);
    setSessionId(null);
    setError(null);
    setVoiceReview(false);
    setStatus("idle");
  }

  function startVoice() {
    if (asrStatus === "starting" || asrStatus === "listening") return;
    setVoiceReview(false);
    try {
      const session = startRecognizeZhBuffered({
        timeoutMs: 30_000,
        silenceMs: 2_500,
        onPartial: setInput,
        onStatus: setAsrStatus
      });
      stopAsrRef.current = session.stop;
      session.result
        .then((text) => {
          const trimmed = text.trim();
          setInput(trimmed);
          setAsrStatus(null);
          setVoiceReview(trimmed !== "");
        })
        .catch((err) => {
          if (!(err instanceof AsrError && err.code === "aborted")) {
            setError(asrErrorZh(err));
          }
          setAsrStatus(null);
        })
        .finally(() => {
          stopAsrRef.current = null;
        });
    } catch (err) {
      setError(asrErrorZh(err));
    }
  }

  function stopVoice() {
    stopAsrRef.current?.();
    stopAsrRef.current = null;
    setAsrStatus(null);
  }

  const listening = asrStatus === "starting" || asrStatus === "listening";
  const busy = status === "streaming" || status === "waiting";

  return (
    <div className={`yl-chatPanel yl-chatPanel--${variant}`}>
      <div className="yl-chatHeader">
        <div>
          <h1>小助手</h1>
          <p>有事可以问我，不用打字，按着说话就行。</p>
          {speaking === "speaking" ? (
            <button
              type="button"
              className="yl-chatSpeaking"
              onClick={() => stopSpeaking()}
              aria-label="正在朗读，点按停止"
            >
              <Icon name="volume" size="sm" />
              正在朗读，点按停止
            </button>
          ) : null}
        </div>
        <div className="yl-chatHeaderActions">
          {onToggleMute ? (
            <button
              type="button"
              className={`yl-iconBtn ${muted ? "is-muted" : ""}`}
              aria-label={muted ? "开启语音播报" : "关闭语音播报"}
              aria-pressed={muted}
              title={muted ? "已静音，点此开启语音" : "语音开启中，点此静音"}
              onClick={onToggleMute}
            >
              <Icon name={muted ? "volumeOff" : "volume"} size="sm" />
            </button>
          ) : null}
          {onClose ? (
            <button
              type="button"
              className="yl-iconBtn"
              aria-label="收起小助手"
              onClick={onClose}
            >
              <Icon name="close" size="sm" />
            </button>
          ) : null}
          <button type="button" className="btn" onClick={clearAll}>
            清空
          </button>
        </div>
      </div>

      <div className="yl-chatList" ref={scrollRef} onScroll={handleChatScroll}>
        {messages.length === 0 ? (
          welcomeContext ? (
            <ChatWelcome
              context={welcomeContext}
              onPrompt={(text) => void send(text)}
              onAcknowledgeFamilyMessage={onAcknowledgeFamilyMessage}
            />
          ) : (
            <div className="yl-chatEmpty">
              <div className="yl-chatEmptyIcon">
                <Icon name="bot" size="xl" />
              </div>
              <strong>我在呢，您慢慢说</strong>
              <p>您可以直接说话，也可以点下面的问题试试。</p>
              <div className="yl-quickGrid">
                {QUICK_PROMPTS.map((prompt) => (
                  <button key={prompt} type="button" className="yl-quickPrompt" onClick={() => void send(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )
        ) : (
          messages.map((message) => (
            <MessageBubble key={message.id} message={message} onRead={readAloud} />
          ))
        )}
      </div>

      {voiceReview && input.trim() !== "" ? (
        <div className="yl-voiceReview">
          <Icon name="mic" size="sm" />
          <span>已识别，请确认文字是否正确；不对可以重新说。</span>
          <button
            type="button"
            onClick={() => {
              setVoiceReview(false);
              startVoice();
            }}
          >
            重新说
          </button>
        </div>
      ) : null}

      {asrIssue ? (
        <div className="yl-voiceHint">
          <Icon name="mic" size="sm" />
          <span>
            {asrIssue === "insecure"
              ? "当前网址不是安全网址，浏览器会挡住麦克风。可以先打字，或让家人换一个带小锁的安全网址。"
              : "当前浏览器不支持说话输入，换用谷歌浏览器或微软浏览器试试，也可以直接打字。"}
          </span>
        </div>
      ) : null}

      {error ? (
        <div className="yl-errorBar">
          <Icon name="alertCircle" size="sm" />
          <span>{error}</span>
          <button type="button" className="yl-linkBtn" onClick={() => setError(null)}>知道了</button>
        </div>
      ) : null}

      {pendingImages.length ? (
        <div className="yl-pendingImages">
          <span>有 {pendingImages.length} 张图片等着发</span>
          <button type="button" className="yl-linkBtn" onClick={() => {
            setPendingImages([]);
            if (fileRef.current) fileRef.current.value = "";
          }}>去掉</button>
        </div>
      ) : null}

      <div className="yl-composer">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="yl-fileInput"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length > 4) {
              toast.push({
                kind: "normal",
                title: "一次最多发 4 张",
                detail: "已经为您选好前 4 张，其他的没有加进来。"
              });
            }
            setPendingImages((prev) => {
              // 分多次选择时累加，按文件标识去重，总数封顶 4 张。
              const key = (f: File) => `${f.name}_${f.size}_${f.lastModified}`;
              const seen = new Set(prev.map(key));
              const merged = [...prev];
              for (const f of picked) {
                if (merged.length >= 4) break;
                if (seen.has(key(f))) continue;
                seen.add(key(f));
                merged.push(f);
              }
              return merged;
            });
          }}
        />
        <button
          type="button"
          className="btn"
          disabled={status === "streaming" || status === "waiting" || uploading}
          onClick={() => fileRef.current?.click()}
          title="发图片给小助手看看"
        >
          <Icon name="image" size="sm" />
          图片
        </button>
        <button
          type="button"
          className={`btn ${listening ? "btnDanger" : ""}`}
          onClick={listening ? stopVoice : startVoice}
          disabled={status === "streaming" || status === "waiting"}
        >
          <Icon name="mic" size="sm" />
          {listening ? "结束语音" : "语音输入"}
        </button>
        <input
          className="input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? "我在听，请说……" : "您可以直接说话或打字"}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (input.trim() || pendingImages.length) void send(input);
            }
          }}
          disabled={status === "streaming" || status === "waiting"}
        />
        {status === "streaming" ? (
          <button type="button" className="btn btnDanger" onClick={stop}>
            <Icon name="stop" size="sm" />
            停止
          </button>
        ) : (
          <button
            type="button"
            className="btn btnPrimary"
            onClick={() => void send(input)}
            disabled={(!input.trim() && !pendingImages.length) || busy || uploading}
          >
            <Icon name="send" size="sm" />
            发送
          </button>
        )}
      </div>

      {pending ? (
        <ConfirmationDialog
          pending={pending}
          onDecision={(decision) => void decide(decision)}
          onExpired={() => {
            setPending(null);
            setStatus("idle");
            toast.push({
              kind: "normal",
              title: "确认已过期",
              detail: "如果还需要处理，请重新发起一次。"
            });
          }}
        />
      ) : null}
    </div>
  );
}
