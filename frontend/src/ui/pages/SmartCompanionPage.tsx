import React from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon.js";
import { useA11y } from "../state/a11y.js";
import { useAuth } from "../state/auth.js";
import { useToast } from "../state/toast.js";
import "./smart-companion.css";

/**
 * 智能陪伴 · 数字人
 * -----------------------------------------------------------------------------
 * 把 DH_Live 数字人装进一卷「宣纸画轴」里：左侧竖排题字与印章，右侧是数字人画框。
 * 数字人依赖 WebCodecs（须 HTTPS 或 localhost），因此这里做完整降级：
 *   - 不支持 WebCodecs：提示切到纯对话形态，不让用户对着黑屏发懵；
 *   - iframe 加载超时：给出重试与切换入口；
 *   - 未登录：先请用户进入长辈/家人端（eb_stream 接口需要登录态）。
 * 视觉沿用「水韵江苏」令牌（--ys-*），方角、宋体、宣纸底、青瓷绿、印章红。
 */

type ViewMode = "mini" | "dialog";

const VIEW_SRC: Record<ViewMode, string> = {
  mini: "/dh-live/MiniLive_RealTime.html?view=mini",
  dialog: "/dh-live/dialog_RealTime.html"
};

const LOAD_TIMEOUT_MS = 15_000;

function webCodecsSupported(): boolean {
  if (typeof window === "undefined") return false;
  return "VideoDecoder" in window && "VideoFrame" in window;
}

export function SmartCompanionPage() {
  const nav = useNavigate();
  const { me, loading: authLoading, login } = useAuth();
  const { bigFontEnabled } = useA11y();
  const toast = useToast();

  const [view, setView] = React.useState<ViewMode>("mini");
  const [frameState, setFrameState] = React.useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = React.useState(0);
  const [loggingIn, setLoggingIn] = React.useState<"elder" | "family" | null>(null);
  const [codecOk] = React.useState(() => webCodecsSupported());

  // 每次切换形态或重试都重新计时；iframe 的 onLoad 会提前清除。
  React.useEffect(() => {
    setFrameState("loading");
    const timer = window.setTimeout(() => {
      setFrameState((prev) => (prev === "loading" ? "error" : prev));
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [view, attempt]);

  // 数字人是同源 iframe：注入一段轻量样式，把 DH_live 原生的白底圆角下拉框
  // 弱化成青瓷方角，与「水韵江苏」一致。仅改外观、保留切换形象/音色功能；
  // 跨域或尚未就绪时静默跳过，不破坏数字人本身。
  const brandIframe = React.useCallback((frame: HTMLIFrameElement | null) => {
    if (!frame) return;
    try {
      const doc = frame.contentDocument;
      if (!doc || doc.getElementById("yl-dh-brand")) return;
      const style = doc.createElement("style");
      style.id = "yl-dh-brand";
      style.textContent = `
        #characterDropdown, #voiceDropdown {
          border: 1px solid #5e7f71 !important;
          border-radius: 2px !important;
          background: #fafbf7 !important;
          color: #1c2724 !important;
          font-family: "PingFang SC", "Microsoft YaHei", sans-serif !important;
          font-size: 13px !important;
          min-height: 34px;
          padding: 4px 6px;
          box-shadow: 0 2px 8px rgba(28,39,36,.06);
        }
        #characterDropdown:focus, #voiceDropdown:focus {
          outline: 2px solid #3e5a4e;
          outline-offset: 1px;
        }
        #send-button {
          border-radius: 2px !important;
          background: #3e5a4e !important;
          color: #fff !important;
          transition: background 160ms ease;
        }
        #send-button:hover { background: #5e7f71 !important; }
        #send-button:focus-visible { outline: 2px solid #8c3b2e; outline-offset: 2px; }
      `;
      doc.head.appendChild(style);
    } catch {
      /* 跨域/未就绪：保持原样即可 */
    }
  }, []);

  const handleFrameLoad = React.useCallback((frame: HTMLIFrameElement | null) => {
    brandIframe(frame);
    setFrameState("ready");
  }, [brandIframe]);

  const switchView = React.useCallback((next: ViewMode) => {
    if (next === view) return;
    setView(next);
  }, [view]);

  const retry = React.useCallback(() => setAttempt((n) => n + 1), []);

  const enterDemo = React.useCallback(async (role: "elder" | "family") => {
    setLoggingIn(role);
    try {
      await login(role);
      toast.push({ kind: "ok", title: "已进入演示", detail: "现在可以和数字人对话了。" });
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "进入失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setLoggingIn(null);
    }
  }, [login, toast]);

  const showGuestGate = !authLoading && !me;
  // iframe 用 key 强制重建，保证切换形态/重试时重新走加载态。
  const frameKey = `${view}-${attempt}`;

  return (
    <div className="sc-page">
      <main className="sc-wrap" id="main" tabIndex={-1}>
        <header className="sc-top">
          <button type="button" className="sc-back" onClick={() => nav("/")}>
            <Icon name="chevronLeft" size="sm" />
            返回首页
          </button>
          <span className="sc-brand">
            <span className="sc-brandMark" aria-hidden="true" />
            银龄守护 · 水韵江苏
          </span>
        </header>

        <div className="sc-layout">
          {/* 左：竖排题字 + 印章，像画卷的题跋 */}
          <aside className="sc-aside">
            <p className="sc-eyebrow">智能陪伴 · 数字人</p>
            <h1 className="sc-title" lang="zh-CN">
              <span>有人应声</span>
              <span>也有人在<em>听</em></span>
            </h1>
            <span className="sc-seal" aria-hidden="true">伴</span>
            <p className="sc-lede">
              这不是一段录好的动画。您说一句，它想一下，再回一句——
              字句由银龄守护的大模型现想现答，嘴型跟着话走。
            </p>

            <div className="sc-modes" role="group" aria-label="选择陪伴形态">
              <button
                type="button"
                className={view === "mini" ? "sc-mode is-active" : "sc-mode"}
                onClick={() => switchView("mini")}
                aria-pressed={view === "mini"}
              >
                <Icon name="smile" size="sm" />
                数字人
              </button>
              <button
                type="button"
                className={view === "dialog" ? "sc-mode is-active" : "sc-mode"}
                onClick={() => switchView("dialog")}
                aria-pressed={view === "dialog"}
              >
                <Icon name="message" size="sm" />
                纯对话
              </button>
            </div>

            <ul className="sc-tips">
              <li><span aria-hidden="true">一</span>点下方话筒，把想说的慢慢说出来。</li>
              <li><span aria-hidden="true">二</span>听不清可以再念一遍，不着急。</li>
              <li><span aria-hidden="true">三</span>涉及吃药、看病的事，记得再和家人确认。</li>
            </ul>

            <p className="sc-privacy">
              <Icon name="shieldCheck" size="sm" />
              对话只用于本次陪伴，不写入健康档案。
            </p>
          </aside>

          {/* 右：画框里的数字人 */}
          <section className="sc-stage" aria-label="数字人陪伴窗口">
            <div className="sc-frame">
              <div className="sc-frameHead">
                <span className="sc-frameTitle">
                  <Icon name="sparkles" size="sm" />
                  {view === "mini" ? "数字人 · 实时陪伴" : "文字 · 实时对话"}
                </span>
                <span className="sc-frameState" aria-live="polite">
                  <span className={frameState === "ready" ? "sc-dot is-on" : "sc-dot"} aria-hidden="true" />
                  {frameState === "ready" ? "已连接" : frameState === "error" ? "连接失败" : "正在准备"}
                </span>
              </div>

              <div className="sc-frameBody">
                {showGuestGate ? (
                  <div className="sc-gate">
                    <div className="sc-gateMark" aria-hidden="true">迎</div>
                    <h2>先请您进来坐坐</h2>
                    <p>数字人需要登录后才能对话。演示环境一键进入即可。</p>
                    <div className="sc-gateActions">
                      <button
                        type="button"
                        className="sc-gateBtn"
                        disabled={loggingIn !== null}
                        onClick={() => void enterDemo("elder")}
                      >
                        {loggingIn === "elder" ? "进入中…" : "长辈演示进入"}
                      </button>
                      <button
                        type="button"
                        className="sc-gateBtn sc-gateBtn--quiet"
                        disabled={loggingIn !== null}
                        onClick={() => void enterDemo("family")}
                      >
                        {loggingIn === "family" ? "进入中…" : "家人演示进入"}
                      </button>
                    </div>
                  </div>
                ) : view === "mini" && !codecOk ? (
                  <div className="sc-gate sc-gate--warn" role="status">
                    <div className="sc-gateMark" aria-hidden="true">替</div>
                    <h2>这个浏览器放不出数字人</h2>
                    <p>您用的浏览器版本较旧，暂时放不出数字人。别担心，改用纯对话一样能聊天。</p>
                    <div className="sc-gateActions">
                      <button type="button" className="sc-gateBtn" onClick={() => switchView("dialog")}>
                        改用纯对话
                      </button>
                    </div>
                  </div>
                ) : frameState === "error" ? (
                  <div className="sc-gate sc-gate--warn" role="status">
                    <div className="sc-gateMark" aria-hidden="true">缓</div>
                    <h2>画轴还没展开</h2>
                    <p>加载慢了一些。可以重试，或换用更轻的纯对话形态。</p>
                    <div className="sc-gateActions">
                      <button type="button" className="sc-gateBtn" onClick={retry}>
                        <Icon name="refresh" size="sm" />
                        重新加载
                      </button>
                      <button type="button" className="sc-gateBtn sc-gateBtn--quiet" onClick={() => switchView("dialog")}>
                        改用纯对话
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {frameState === "loading" ? (
                      <div className="sc-loading" role="status" aria-live="polite">
                        <span className="sc-loadingSeal" aria-hidden="true">铺</span>
                        <p>正在铺开画轴…</p>
                        <small>首次加载需要一小会儿</small>
                      </div>
                    ) : null}
                    <iframe
                      key={frameKey}
                      className={frameState === "ready" ? "sc-frameView is-ready" : "sc-frameView"}
                      src={VIEW_SRC[view]}
                      title={view === "mini" ? "数字人实时陪伴" : "文字实时对话"}
                      onLoad={(event) => handleFrameLoad(event.currentTarget)}
                      allow="microphone; autoplay; fullscreen; clipboard-write"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                  </>
                )}
              </div>

              <div className="sc-frameFoot">
                <span>{view === "mini" ? "口型由浏览器实时驱动 · 语音由浏览器朗读" : "文字对话 · 语音由浏览器朗读"}</span>
                <span className="sc-frameFootMark" aria-hidden="true">水韵</span>
              </div>
            </div>

            {!codecOk && view === "mini" ? null : (
              <p className="sc-hint">
                <Icon name="volume" size="sm" />
                {bigFontEnabled ? "字号已放大，点右上角可恢复。" : "建议戴上耳机；点击页面内的话筒开始说话。"}
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
