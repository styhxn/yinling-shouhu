import React from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon.js";
import { FONT_STEPS, RATE_STEPS, useA11y } from "../state/a11y.js";
import { useAuth } from "../state/auth.js";
import { useToast } from "../state/toast.js";
import {
  getTtsVoiceName,
  listTtsVoices,
  setTtsVoice,
  voiceLangLabel
} from "../voice/tts.js";
import { api } from "../../lib/api.js";
import type { CarePreferences } from "../../lib/types.js";

/**
 * 设置页（长辈端 / 家人端共用）
 * -----------------------------------------------------------------------------
 * 只做真实可用的事：展示当前登录账号、调整本机无障碍偏好、退出登录。
 * 所有偏好由 A11yProvider 落到 localStorage，刷新与换设备后在本机保持；
 * 不读写任何已下线的旧版全局档案接口，也不伪造云端同步或第三方绑定。
 */

const card: React.CSSProperties = {
  border: "1px solid #d8e2dc",
  background: "#fff",
  padding: "20px 22px",
  marginBottom: 16
};

const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 16,
  flexWrap: "wrap",
  padding: "14px 0",
  borderBottom: "1px solid #edf2ef"
};

const label: React.CSSProperties = { fontSize: 17, fontWeight: 600, color: "#1f2d27" };
const hint: React.CSSProperties = { fontSize: 13, color: "#60736a", marginTop: 4, lineHeight: 1.6 };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={card}>
      <h2 style={{ fontSize: 19, margin: "0 0 6px", color: "#12352c" }}>{title}</h2>
      {children}
    </section>
  );
}

function Row({
  name,
  desc,
  children
}: {
  name: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div style={row}>
      <div style={{ minWidth: 200, flex: 1 }}>
        <div style={label}>{name}</div>
        <div style={hint}>{desc}</div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const nav = useNavigate();
  const toast = useToast();
  const { me, logout } = useAuth();
  const a11y = useA11y();

  const [voiceName, setVoiceName] = React.useState<string>(() => getTtsVoiceName() ?? "");
  const [voices, setVoices] = React.useState<SpeechSynthesisVoice[]>(() => listTtsVoices());
  const [busy, setBusy] = React.useState(false);
  const [care, setCare] = React.useState<CarePreferences | null>(null);
  const [careBusy, setCareBusy] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    api.care
      .preferences()
      .then((res) => {
        if (alive) setCare(res.preferences);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  async function updateCare(patch: Partial<Omit<CarePreferences, "elderId" | "updatedAt">>) {
    if (!care || careBusy) return;
    setCareBusy(true);
    const next = { ...care, ...patch };
    setCare(next);
    try {
      const res = await api.care.setPreferences({
        enabled: next.enabled,
        quietFrom: next.quietFrom,
        quietTo: next.quietTo,
        dailyLimit: next.dailyLimit
      });
      setCare(res.preferences);
    } catch {
      toast.push({ kind: "danger", title: "保存失败", detail: "请稍后再试" });
      setCare(care);
    } finally {
      setCareBusy(false);
    }
  }

  React.useEffect(() => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
    if (!synth) return;
    const refresh = () => setVoices(listTtsVoices());
    refresh();
    try {
      synth.addEventListener("voiceschanged", refresh);
      return () => synth.removeEventListener("voiceschanged", refresh);
    } catch {
      return;
    }
  }, []);

  const isFamily = me?.user.role === "family";
  const elderName = me?.elder?.displayName ?? me?.familyLinks?.[0]?.elderName ?? "尚未绑定长辈";
  const home = isFamily ? "/family" : "/elder";

  const doLogout = async () => {
    setBusy(true);
    try {
      await logout();
      nav("/", { replace: true });
    } catch {
      toast.push({ kind: "danger", title: "退出失败", detail: "请稍后重试" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="yl-page" style={{ maxWidth: 820, margin: "0 auto" }}>
      <section className="yl-pageHeader">
        <div>
          <div className="yl-eyebrow">设置</div>
          <h1>把界面调成您用着舒服的样子</h1>
        </div>
        <button type="button" className="btn" onClick={() => nav(home)}>
          返回
        </button>
      </section>

      <Section title="当前账号">
        <Row name="使用者" desc="登录后由系统识别，长辈端与家人端看到的内容不同。">
          <span style={{ fontSize: 16 }}>{me?.user.displayName ?? "未登录"}</span>
          <span className="btn" style={{ pointerEvents: "none", opacity: 0.85 }}>
            {isFamily ? "家人端" : "长辈端"}
          </span>
        </Row>
        <Row name="当前长辈" desc="家人账号可绑定多位长辈，在顶栏切换。">
          <span style={{ fontSize: 16 }}>{elderName}</span>
        </Row>
        <Row name="账号安全" desc="退出后需要重新用验证码或绑定码进入；演示入口仍可使用。">
          <button type="button" className="btn" disabled={busy} onClick={() => void doLogout()}>
            <Icon name="logOut" size="sm" />
            {busy ? "正在退出…" : "退出登录"}
          </button>
        </Row>
      </Section>

      <Section title="看得清楚">
        <Row
          name="字号大小"
          desc={`当前 ${Math.round(a11y.fontScale * 100)}%。放大时按钮、行高与触控区会一起变大。`}
        >
          {FONT_STEPS.map((step, index) => (
            <button
              key={step}
              type="button"
              className={a11y.fontStep === index ? "btn btnPrimary" : "btn"}
              onClick={() => a11y.setFontStep(index)}
              aria-pressed={a11y.fontStep === index}
            >
              {Math.round(step * 100)}%
            </button>
          ))}
        </Row>
        <Row name="高对比度" desc="把文字与按钮改成黑白强对比，强光下更容易看清。">
          <button
            type="button"
            className={a11y.highContrast ? "btn btnPrimary" : "btn"}
            onClick={a11y.toggleHighContrast}
            aria-pressed={a11y.highContrast}
          >
            <Icon name="contrast" size="sm" />
            {a11y.highContrast ? "已开启" : "已关闭"}
          </button>
        </Row>
      </Section>

      <Section title="听得清楚">
        <Row name="语音播报" desc="家人留言、用药提醒与安全告警到达时自动读出来。">
          <button
            type="button"
            className={a11y.voiceEnabled ? "btn btnPrimary" : "btn"}
            onClick={a11y.toggleVoice}
            aria-pressed={a11y.voiceEnabled}
          >
            <Icon name={a11y.voiceEnabled ? "volume" : "volumeOff"} size="sm" />
            {a11y.voiceEnabled ? "已开启" : "已关闭"}
          </button>
        </Row>
        <Row name="朗读语速" desc="选一档后立刻生效，可以点下面的试听。">
          {RATE_STEPS.map((item) => (
            <button
              key={item.label}
              type="button"
              className={Math.abs(a11y.rate - item.value) < 0.02 ? "btn btnPrimary" : "btn"}
              onClick={() => a11y.setRate(item.value)}
              aria-pressed={Math.abs(a11y.rate - item.value) < 0.02}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className="btn"
            onClick={() => a11y.say("您好，我是银龄守护。今天记得按时吃药，有事随时叫我。")}
            disabled={!a11y.ttsSupported}
          >
            <Icon name="play" size="sm" />
            试听
          </button>
        </Row>
        <Row name="播报声音" desc="优先选择中文音色；不同浏览器可用的声音不一样。">
          <select
            className="input"
            aria-label="选择播报声音"
            value={voiceName}
            style={{ minWidth: 220 }}
            onChange={(event) => {
              const next = event.target.value;
              setVoiceName(next);
              setTtsVoice(next || null);
              if (a11y.ttsSupported) a11y.say("您好，这是新的播报声音。");
            }}
          >
            <option value="">系统默认</option>
            {voices.map((voice) => (
              <option key={`${voice.name}_${voice.lang}`} value={voice.name}>
                {voice.name}（{voiceLangLabel(voice.lang)}）
              </option>
            ))}
          </select>
        </Row>
        {!a11y.ttsSupported ? (
          <p className="muted" style={{ marginTop: 10 }}>
            当前浏览器不支持语音播报，建议换用谷歌浏览器或微软浏览器。说话输入需要在安全网址下才能用。
          </p>
        ) : null}
      </Section>

      <Section title="主动关怀">
        <Row
          name="让我主动问候"
          desc="开启后，小助手会在合适的时候主动送上问候、用药提醒和天气提示，不会在休息时段打扰。"
        >
          <button
            type="button"
            className={care?.enabled ? "btn btnPrimary" : "btn"}
            disabled={!care || careBusy}
            onClick={() => void updateCare({ enabled: !care?.enabled })}
            aria-pressed={Boolean(care?.enabled)}
          >
            <Icon name="bell" size="sm" />
            {care === null ? "读取中…" : care.enabled ? "已开启" : "已关闭"}
          </button>
        </Row>
        <Row
          name="安静时段"
          desc="这段时间不会主动打扰。当前设置：晚上 22 点到早上 7 点。"
        >
          <select
            className="input"
            aria-label="安静时段开始时间"
            value={care?.quietFrom ?? 22}
            disabled={!care || careBusy}
            onChange={(event) => void updateCare({ quietFrom: Number(event.target.value) })}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, "0")}:00`}</option>
            ))}
          </select>
          <span style={{ fontSize: 16 }}>至</span>
          <select
            className="input"
            aria-label="安静时段结束时间"
            value={care?.quietTo ?? 7}
            disabled={!care || careBusy}
            onChange={(event) => void updateCare({ quietTo: Number(event.target.value) })}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, "0")}:00`}</option>
            ))}
          </select>
        </Row>
        <Row
          name="每天最多提几次"
          desc="少一点更清静。当前设置：每天最多 4 次。"
        >
          {[2, 3, 4, 6].map((n) => (
            <button
              key={n}
              type="button"
              className={care?.dailyLimit === n ? "btn btnPrimary" : "btn"}
              disabled={!care || careBusy}
              onClick={() => void updateCare({ dailyLimit: n })}
              aria-pressed={care?.dailyLimit === n}
            >
              {n} 次
            </button>
          ))}
        </Row>
        <p className="muted" style={{ marginTop: 10, lineHeight: 1.8 }}>
          这项设置会同步到您的账号，长辈端和家人端各自看到适合自己的内容。
        </p>
      </Section>

      <p className="muted" style={{ marginTop: 18, lineHeight: 1.8 }}>
        字号、对比度与朗读设置只保存在这台设备的浏览器里，不会上传，也不会影响家人的设备。需要恢复默认，请把字号调回
        100%、关闭高对比度，语速选「正常」。主动关怀的设置则跟随账号保存。
      </p>
    </div>
  );
}
