import React from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon.js";
import { api } from "../../lib/api.js";
import type {
  AgentBrief,
  FamilyConfirm,
  FamilyMessage,
  FamilySummary,
  SafetyAlert,
  WeeklyReport
} from "../../lib/types.js";
import { useAuth } from "../state/auth.js";
import { useRealtime } from "../state/realtime.js";
import { useToast } from "../state/toast.js";
import { CareNudgeCard } from "../components/CareNudgeCard.js";
import { MoodCard } from "../components/MoodCard.js";
import { FamilyActionsCard } from "../components/FamilyActionsCard.js";

const TYPE_LABEL: Record<string, string> = {
  transfer: "转账确认",
  medication: "用药变更",
  poster: "寻人海报",
  emergency: "紧急呼救"
};

const QUICK_REPLIES = ["记得按时吃药", "我下班回来看您", "有事随时给我留言"];

function describePayload(payload: Record<string, unknown>) {
  const amount = typeof payload.amount === "number" ? `金额 ¥${payload.amount}` : "";
  const counterparty = typeof payload.counterparty === "string" ? `对方：${payload.counterparty}` : "";
  const reason = typeof payload.reason === "string" ? `理由：${payload.reason}` : "";
  return [amount, counterparty, reason].filter(Boolean).join(" · ") || "请点开与家人确认";
}

function formatTime(ts: number | null | undefined) {
  if (!ts) return "暂无";
  return new Date(ts).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function alertLabel(type: string) {
  if (type === "geofence.exit") return "离开安全区域";
  if (type === "geofence.enter") return "回到安全区域";
  if (type === "scam.high") return "高风险信息";
  if (type === "cooling_off") return "转账冷静期";
  if (type === "help_home") return "找不到家求助";
  return "安全提醒";
}

function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} 米` : `${(meters / 1000).toFixed(1)} 公里`;
}

function alertDetail(alert: SafetyAlert) {
  const payload = alert.payload ?? {};
  if (alert.type === "geofence.exit") {
    const name = typeof payload.geofenceName === "string" ? payload.geofenceName : "安全区域";
    const distance =
      typeof payload.distanceMeters === "number"
        ? `，距离约 ${formatDistance(payload.distanceMeters)}`
        : "";
    const address =
      typeof payload.address === "string" && payload.address ? `，位置在${payload.address}附近` : "";
    return `已离开${name}${distance}${address}`;
  }
  if (alert.type === "scam.high") return "检测到高风险信息，请尽快电话确认";
  if (alert.type === "cooling_off") return "转账处于冷静期，等待家人处理";
  if (alert.type === "help_home") {
    const currentAddress =
      typeof payload.currentAddress === "string" ? payload.currentAddress : null;
    if (currentAddress) {
      return `长辈发起了回家求助，位置在${currentAddress}附近，请立即联系。`;
    }
    const last = payload.lastLocation as { lat?: unknown; lng?: unknown } | null;
    if (typeof last?.lat === "number" && typeof last.lng === "number") {
      return `长辈发起了回家求助，最后位置 ${last.lat.toFixed(5)}, ${last.lng.toFixed(5)}，请立即联系。`;
    }
    return "长辈发起了回家求助，请立即联系。";
  }
  return "";
}

export function FamilyDashboardPage() {
  const { me } = useAuth();
  const toast = useToast();
  const elderId = me?.user.elderId ?? me?.familyLinks[0]?.elderId ?? "";
  const [summary, setSummary] = React.useState<FamilySummary | null>(null);
  const [report, setReport] = React.useState<WeeklyReport | null>(null);
  const [brief, setBrief] = React.useState<AgentBrief | null>(null);
  const [items, setItems] = React.useState<FamilyConfirm[]>([]);
  const [messages, setMessages] = React.useState<FamilyMessage[]>([]);
  const [replyText, setReplyText] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [alertBusyId, setAlertBusyId] = React.useState<string | null>(null);

  // 一键寻人：长辈走失时由家人生成海报，转发给社区。长辈端只保留「找不到家」求助。
  const [posterOpen, setPosterOpen] = React.useState(false);
  const [posterLastSeen, setPosterLastSeen] = React.useState("");
  const [posterClothing, setPosterClothing] = React.useState("");
  const [posterContact, setPosterContact] = React.useState("");
  const [posterUrl, setPosterUrl] = React.useState<string | null>(null);
  const [posterBusy, setPosterBusy] = React.useState(false);

  const { lastEvent } = useRealtime();
  const refreshTimerRef = React.useRef<number | null>(null);

  async function load(silent = false) {
    if (!elderId) {
      setLoading(false);
      return;
    }
    if (!silent) {
      setLoading(true);
      setError(null);
      setWarning(null);
    }
    try {
      const [summaryRes, reportRes, pendingRes, messagesRes] = await Promise.allSettled([
        api.family.summary(elderId),
        api.family.weeklyReport(elderId),
        api.safety.pendingConfirms(elderId),
        api.family.messages(elderId)
      ]);
      const failed: string[] = [];
      if (summaryRes.status === "fulfilled") setSummary(summaryRes.value.summary);
      else failed.push("照护概览");
      if (reportRes.status === "fulfilled") setReport(reportRes.value.report);
      else failed.push("本周简报");
      if (pendingRes.status === "fulfilled") setItems(pendingRes.value.items);
      else failed.push("待确认事项");
      if (messagesRes.status === "fulfilled") setMessages(messagesRes.value.items);
      else failed.push("家人消息");
      if (failed.length === 4) {
        if (!silent) setError("照护数据暂时读取失败，请点“刷新”重试");
      } else if (failed.length > 0) {
        setError(null);
        setWarning(`${failed.join("、")}暂时没读取成功，其他内容先照常显示。`);
      } else {
        setError(null);
        setWarning(null);
      }
      void api.agent
        .brief({ elderId })
        .then((res) => setBrief(res.brief))
        .catch(() => undefined);
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      if (!silent) setLoading(false);
    }
  }

  React.useEffect(() => {
    void load();
  }, [elderId]);

  React.useEffect(() => {
    const event = lastEvent;
    if (!event) return;
    const relevant = new Set([
      "safety.alert",
      "safety.alert.updated",
      "family.confirm.requested",
      "family.confirm.responded",
      "family.message",
      "location.updated",
      "emergency.triggered"
    ]);
    if (!relevant.has(event.type) || !elderId) return;
    if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      void load(true);
    }, 350);
  }, [lastEvent, elderId]);

  React.useEffect(() => {
    return () => {
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    };
  }, []);

  // 打开寻人面板时，自动带出长辈最后位置和家人手机号，减少长辈走失时的填写负担。
  React.useEffect(() => {
    if (!posterOpen || !elderId) return;
    let alive = true;
    void api.safety
      .latestLocation(elderId)
      .then((res) => {
        if (!alive || !res.point) return;
        const loc = res.point;
        setPosterLastSeen((prev) =>
          prev.trim() ? prev : `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}（最后定位）`
        );
      })
      .catch(() => undefined);
    void api.family
      .members()
      .then((res) => {
        if (!alive) return;
        const phone = res.members.find((member) => member.phone)?.phone;
        if (phone) setPosterContact((prev) => (prev.trim() ? prev : phone));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [posterOpen, elderId]);

  async function createMissingPoster() {
    if (!posterLastSeen.trim() || !posterContact.trim()) {
      toast.push({ kind: "danger", title: "请填写最后位置和联系人" });
      return;
    }
    setPosterBusy(true);
    setPosterUrl(null);
    try {
      const result = await api.safety.createMissingPoster({
        elderId,
        lastSeenText: posterLastSeen.trim(),
        contact: posterContact.trim(),
        ...(posterClothing.trim() ? { clothing: posterClothing.trim() } : {})
      });
      setPosterUrl(result.poster.shareUrl);
      toast.push({ kind: "ok", title: "寻人海报已生成", detail: "链接 24 小时内有效，请尽快转发给社区。" });
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "生成失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setPosterBusy(false);
    }
  }

  async function respond(item: FamilyConfirm, decision: "approved" | "denied") {
    setBusyId(item.id);
    try {
      await api.safety.respondConfirm(
        item.id,
        decision,
        decision === "denied" ? "家人判断为诈骗，已阻止" : "家人已核实"
      );
      setItems((prev) => prev.filter((entry) => entry.id !== item.id));
      toast.push({
        kind: decision === "denied" ? "ok" : "normal",
        title: decision === "denied" ? "已反馈，建议暂停" : "已确认",
        detail: decision === "denied" ? "已记录为高风险事件。" : "请继续保持电话畅通。"
      });
      await load();
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "处理失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setBusyId(null);
    }
  }

  async function resolveAlert(alert: SafetyAlert) {
    setAlertBusyId(alert.id);
    try {
      await api.safety.ackAlert(alert.id, "ack");
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              alerts: {
                open: Math.max(0, prev.alerts.open - 1),
                items: prev.alerts.items.filter((item) => item.id !== alert.id)
              }
            }
          : prev
      );
      toast.push({ kind: "ok", title: "已标记为处理" });
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "处理失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setAlertBusyId(null);
    }
  }

  async function sendToElder() {
    const text = replyText.trim();
    if (!text || sending || !elderId) return;
    setSending(true);
    try {
      const res = await api.family.sendToElder({ elderId, content: text });
      if (res.ok) {
        setReplyText("");
        toast.push({ kind: "ok", title: "已发送给长辈", detail: "消息已送到长辈的账号。" });
        void load(true);
      } else {
        toast.push({ kind: "danger", title: "发送失败", detail: "请稍后再试一次。" });
      }
    } catch {
      toast.push({ kind: "danger", title: "发送失败", detail: "请稍后再试一次。" });
    } finally {
      setSending(false);
    }
  }

  if (!elderId) {
    return (
      <div className="yl-page">
        <div className="ys-emptyBlock">
          <Icon name="users" size="xl" />
          <strong>还没有添加长辈</strong>
          <p>先建一份长辈档案，系统会生成 6 位绑定码。</p>
          <Link to="/family/elders/new" className="btn btnPrimary">
            添加第一位长辈
          </Link>
        </div>
      </div>
    );
  }

  const adherence = summary?.medications.adherencePct;
  const attentionCount = (summary?.pendingConfirms ?? 0) + (summary?.alerts.open ?? 0);
  const reportAdherence = report?.adherencePct;
  const reportTone =
    typeof reportAdherence === "number"
      ? reportAdherence >= 80
        ? "good"
        : reportAdherence >= 60
          ? "warn"
          : "bad"
      : "empty";

  const pendingSection = (
    <section className="ys-panel ys-pendingPanel" id="family-confirms" tabIndex={-1}>
      <div className="ys-sectionTitle">
        <Icon name="shieldCheck" size="sm" />
        待确认事项
        {items.length > 0 ? <span className="ys-sectionCount">{items.length}</span> : null}
      </div>
      {items.length === 0 ? (
        <div className="ys-emptyBlock ys-emptyBlock--inline">
          <Icon name="check" size="lg" />
          <strong>暂时没有待确认事项</strong>
          <p>长辈发起转账时，确认请求会出现在这里。</p>
        </div>
      ) : (
        <>
          {/* 只展开最近两条，更早的收进折叠区：整屏红块反而看不出哪条最急 */}
          <div className="ys-confirmList">
            {items.slice(0, 2).map((item) => (
              <article key={item.id} className="ys-confirmCard">
                <div className="ys-confirmTop">
                  <span className="ys-confirmType">{TYPE_LABEL[item.type] ?? "待处理事项"}</span>
                  <span className="ys-confirmTime">{formatTime(item.createdAt)}</span>
                </div>
                <p className="ys-confirmDesc">{describePayload(item.payload)}</p>
                <div className="ys-inlineActions">
                  <button
                    type="button"
                    className="btn btnDanger"
                    disabled={busyId === item.id}
                    onClick={() => void respond(item, "denied")}
                  >
                    建议暂停
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busyId === item.id}
                    onClick={() => void respond(item, "approved")}
                  >
                    确认
                  </button>
                  <a className="btn" href="tel:96110">
                    <Icon name="phone" size="sm" />
                    96110
                  </a>
                </div>
              </article>
            ))}
          </div>
          {items.length > 2 ? (
            <details className="ys-confirmHistory">
              <summary>还有 {items.length - 2} 条更早的确认</summary>
              <div className="ys-confirmList">
                {items.slice(2).map((item) => (
                  <article key={item.id} className="ys-confirmCard ys-confirmCard--old">
                    <div className="ys-confirmTop">
                      <span className="ys-confirmType">{TYPE_LABEL[item.type] ?? "待处理事项"}</span>
                      <span className="ys-confirmTime">{formatTime(item.createdAt)}</span>
                    </div>
                    <p className="ys-confirmDesc">{describePayload(item.payload)}</p>
                    <div className="ys-inlineActions">
                      <button
                        type="button"
                        className="btn btnDanger"
                        disabled={busyId === item.id}
                        onClick={() => void respond(item, "denied")}
                      >
                        建议暂停
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={busyId === item.id}
                        onClick={() => void respond(item, "approved")}
                      >
                        确认
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </details>
          ) : null}
        </>
      )}
    </section>
  );

  return (
    <div className="yl-page ys-familyPage">
      <section className="ys-pageHeader">
        <div>
          <div className="ys-pageHeaderMeta">
            <p className="ys-kicker">照护概览</p>
            {summary ? (
              <span className={`ys-pageStatus ${attentionCount > 0 ? "is-attention" : "is-calm"}`}>
                <span className="ys-pageStatusDot" />
                {attentionCount > 0 ? `有 ${attentionCount} 项需要关注` : "暂无待处理提醒"}
              </span>
            ) : null}
          </div>
          <h1>{summary?.elder.displayName ?? "家人"}</h1>
          {summary && (
            <p>
              {summary.pendingConfirms ?? 0} 项待确认 · {summary.alerts.open} 条安全提醒
            </p>
          )}
        </div>
        <div className="ys-inlineActions">
          {items.length > 0 && (
            <a className="btn btnPrimary" href="#family-confirms">
              查看待确认事项
            </a>
          )}
          <button type="button" className="btn" onClick={() => void load()}>
            <Icon name="refresh" size="sm" />
            刷新
          </button>
        </div>
      </section>

      {loading && !summary ? (
        <p className="ys-mutedText">正在读取照护数据…</p>
      ) : error && !summary ? (
        <div className="yl-errorBar"><Icon name="alertCircle" size="sm" /><span>{error}</span></div>
      ) : (
        <>
          {warning ? (
            <div className="yl-warnBar" role="status">
              <Icon name="alertCircle" size="sm" />
              <span>{warning}</span>
            </div>
          ) : null}
          <section className="ys-summaryStrip">
            <div className="ys-summaryItem">
              <span><Icon name="mapPin" size="sm" />位置</span>
              <strong>
                {summary?.location
                  ? summary.location.source === "demo"
                    ? "演示位置"
                    : summary.location.live
                      ? "实时定位"
                      : "最后位置"
                  : "暂无"}
              </strong>
              <small title={summary?.location?.address ?? undefined}>
                {summary?.location
                  ? summary.location.address ??
                    `坐标 ${summary.location.lat.toFixed(5)}, ${summary.location.lng.toFixed(5)}`
                  : "等待长辈开启位置共享"}
              </small>
            </div>
            <div className="ys-summaryItem">
              <span><Icon name="pill" size="sm" />用药</span>
              <strong>{adherence === null || typeof adherence === "undefined" ? "暂无记录" : `${adherence}%`}</strong>
              <small>
                今日 {summary?.medications.taken ?? 0}/{summary?.medications.dueToday ?? 0} 次
              </small>
            </div>
            <div className="ys-summaryItem">
              <span><Icon name="shieldCheck" size="sm" />安全提醒</span>
              <strong>{summary?.alerts.open ?? 0}</strong>
              <small>{summary?.alerts.open ? "需要查看" : "暂无"}</small>
            </div>
            <div className="ys-summaryItem">
              <span><Icon name="bookOpen" size="sm" />记忆</span>
              <strong>{summary?.memoryCount ?? 0}</strong>
              <small>段回忆</small>
            </div>
          </section>

          {items.length > 0 && pendingSection}
          <FamilyActionsCard />
          <CareNudgeCard />
          <MoodCard />
          <div className="ys-familyCols">
            <div className="ys-familyColMain">
            {items.length === 0 && pendingSection}
            {brief && (
              <section className="ys-panel ys-familyBrief">
                <div className="ys-sectionTitle">
                  <Icon name="sparkles" size="sm" />
                  今日简报
                  <span className="ys-aiPriority ys-aiPriority--today" style={{ marginLeft: "auto" }}>
                    {brief.engine === "rules+llm" ? "智能整理" : "常规整理"}
                  </span>
                </div>
                <h2>{brief.summary}</h2>
                <p className="ys-mutedText">
                  {brief.greeting}。{brief.encouragement}
                </p>
                {brief.items.length > 0 && (
                  <div className="ys-familyBriefItems">
                    {brief.items.map((item) => (
                      <div key={item.title} className="ys-familyBriefItem">
                        <span>{item.priority === "now" ? "现在" : item.priority === "today" ? "今天" : "有空时"}</span>
                        <strong>{item.title}</strong>
                        <p>{item.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
                {brief.traceId && (
                  <Link to={`/family/trace/${brief.traceId}`} className="yl-traceLink">
                    <Icon name="sparkles" size="sm" />
                    查看它为什么这么判
                  </Link>
                )}
              </section>
            )}


            {summary && summary.alerts.items.length > 0 ? (
              <section className="ys-panel">
                <div className="ys-sectionTitle">
                  <Icon name="alertTriangle" size="sm" />
                  安全提醒
                </div>
                <div className="ys-alertList">
                  {summary.alerts.items.map((alert) => (
                    <div key={alert.id} className="ys-alertItem">
                      <span className="ys-alertDot" />
                      <div className="ys-alertBody">
                        <strong>{alertLabel(alert.type)}</strong>
                        <small>{formatTime(alert.createdAt)}</small>
                        {alertDetail(alert) ? <p>{alertDetail(alert)}</p> : null}
                        {alert.payload.assessment ? (
                          <div className="ys-alertAssessment">
                            <span className="ys-aiPriority ys-aiPriority--today">
                              守护助手 · {alert.payload.assessment.riskLevel === "high" ? "高风险" : "已核对"}
                            </span>
                            <p>{alert.payload.assessment.summary}</p>
                            <Link
                              to={`/family/trace/${alert.payload.assessment.traceId}`}
                              className="yl-traceLink"
                            >
                              <Icon name="sparkles" size="sm" />
                              查看它为什么这么判
                            </Link>
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="btn btn--sm"
                        disabled={alertBusyId === alert.id}
                        onClick={() => void resolveAlert(alert)}
                      >
                        {alertBusyId === alert.id ? "处理中…" : "已处理"}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
            </div>
            <aside className="ys-familyColSide">
            <section className="ys-panel ys-posterPanel">
              <div className="ys-sectionTitle">
                <Icon name="fileText" size="sm" />
                一键寻人
                <button
                  type="button"
                  className="btn btn--sm"
                  style={{ marginLeft: "auto" }}
                  onClick={() => setPosterOpen((v) => !v)}
                  aria-expanded={posterOpen}
                >
                  {posterOpen ? "收起" : "生成寻人海报"}
                </button>
              </div>
              <p className="ys-mutedText">
                长辈走失时，在这里填写最后位置与衣着，生成可转发的寻人海报。信息脱敏，链接 24 小时内有效。
              </p>
              {posterOpen ? (
                <div className="ys-posterForm">
                  <label>
                    <span>最后位置</span>
                    <input
                      className="input"
                      value={posterLastSeen}
                      maxLength={120}
                      placeholder="如：鼓楼区某小区北门（自动带出定位）"
                      onChange={(e) => setPosterLastSeen(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>衣着特征</span>
                    <input
                      className="input"
                      value={posterClothing}
                      maxLength={120}
                      placeholder="如：蓝色外套、深色裤子"
                      onChange={(e) => setPosterClothing(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>联系人</span>
                    <input
                      className="input"
                      value={posterContact}
                      maxLength={40}
                      placeholder="家人手机号"
                      onChange={(e) => setPosterContact(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btnPrimary"
                    disabled={posterBusy}
                    onClick={() => void createMissingPoster()}
                  >
                    <Icon name="fileText" size="sm" />
                    {posterBusy ? "生成中…" : "生成寻人海报"}
                  </button>
                  {posterUrl ? (
                    <div className="ys-shareResult">
                      <span>海报已生成</span>
                      <div className="ys-inlineActions">
                        <a className="btn" href={posterUrl} target="_blank" rel="noreferrer">打开海报</a>
                        <button
                          type="button"
                          className="btn"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(`${window.location.origin}${posterUrl}`);
                              toast.push({ kind: "ok", title: "链接已复制" });
                            } catch {
                              toast.push({ kind: "normal", title: "复制失败", detail: "请长按链接复制。" });
                            }
                          }}
                        >
                          复制链接
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            <section className="ys-panel">
              <div className="ys-sectionTitle">
                <Icon name="message" size="sm" />
                与长辈的消息
              </div>
              {messages.length === 0 ? (
                <div className="ys-emptyBlock ys-emptyBlock--inline">
                  <Icon name="message" size="lg" />
                  <strong>还没有消息</strong>
                  <p>给长辈发条消息，对方登录就能看到。</p>
                </div>
              ) : (
                <div className="ys-messageList">
                  {messages.map((m) => (
                    <article
                      key={m.id}
                      className={`ys-messageCard ${m.fromRole === "family" ? "ys-messageCard--mine" : ""} ${
                        !m.read && m.fromRole === "elder" ? "ys-messageCard--unread" : ""
                      }`}
                    >
                      <div className="ys-messageTop">
                        <span className="ys-messageFrom">
                          {m.fromRole === "elder" ? m.elderName : "我"}
                        </span>
                        {!m.read && m.fromRole === "elder" && (
                          <span className="ys-messageBadge">新</span>
                        )}
                        <span className="ys-messageTime">{formatTime(m.createdAt)}</span>
                      </div>
                      <p className="ys-messageContent">{m.content}</p>
                    </article>
                  ))}
                </div>
              )}
              <div className="ys-replyBox">
                <div className="ys-quickReplies" aria-label="快捷回复">
                  {QUICK_REPLIES.map((text) => (
                    <button key={text} type="button" onClick={() => setReplyText(text)}>
                      {text}
                    </button>
                  ))}
                </div>
                <textarea
                  className="input ys-msgInput"
                  value={replyText}
                  maxLength={500}
                  rows={2}
                  placeholder="给长辈回句话…"
                  onChange={(e) => setReplyText(e.target.value)}
                  aria-label="给长辈发消息"
                />
                <button
                  type="button"
                  className="btn ys-featureAction"
                  disabled={!replyText.trim() || sending}
                  onClick={() => void sendToElder()}
                >
                  {sending ? "发送中…" : "发送"}
                </button>
              </div>
            </section>

            <section className="ys-report">
              <div className="ys-reportHead">
                <div>
                  <span className="ys-kicker">本周照护简报</span>
                  <h2>{report?.summary ?? "本周简报生成中"}</h2>
                </div>
                <span className="ys-reportPeriod">
                  {report ? `${formatTime(report.period.from)} - ${formatTime(report.period.to)}` : ""}
                </span>
              </div>
              {report && (
                <>
                  <div className={`ys-reportMeter ys-reportMeter--${reportTone}`}>
                    <div className="ys-reportMeterHead">
                      <span>本周按时吃药</span>
                      <strong>
                        {typeof reportAdherence === "number" ? `${reportAdherence}%` : "暂无记录"}
                      </strong>
                    </div>
                    {typeof reportAdherence === "number" ? (
                      <div
                        className="ys-reportMeterTrack"
                        role="meter"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={reportAdherence}
                      >
                        <span style={{ width: `${Math.max(0, Math.min(100, reportAdherence))}%` }} />
                      </div>
                    ) : null}
                    <small>
                      {typeof reportAdherence === "number" && reportAdherence >= 80
                        ? "整体规律，继续保持；今天到点的药也别忘了提醒。"
                        : "可以设一个固定提醒，或在饭后给长辈打个电话。"}
                    </small>
                  </div>
                  <div className="ys-reportGrid">
                    {report.sections.map((section) => (
                      <div key={section.title} className="ys-reportSection">
                        <strong>{section.title}</strong>
                        <p>{section.content}</p>
                      </div>
                    ))}
                  </div>
                  <div className="ys-reportSuggestions">
                    <strong>建议</strong>
                    <ul>
                      {report.suggestions.map((suggestion) => (
                        <li key={suggestion}>{suggestion}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="ys-finePrint">{report.disclaimer}</p>
                </>
              )}
            </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
