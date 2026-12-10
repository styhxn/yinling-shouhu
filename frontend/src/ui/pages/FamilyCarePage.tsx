import React from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon.js";
import { api } from "../../lib/api.js";
import { useAuth } from "../state/auth.js";
import { useToast } from "../state/toast.js";
import type { Geofence, LocationPoint, Medication, MedicationLog } from "../../lib/types.js";
import "./care.css";

const DEFAULT_TIMES = ["08:00"];

function timesFromSchedule(schedule: { time: string }[]): string[] {
  return schedule.length > 0 ? schedule.map((slot) => slot.time) : DEFAULT_TIMES;
}

function radiusLabel(radius: number): string {
  return radius >= 1000 ? `${(radius / 1000).toFixed(radius % 1000 === 0 ? 0 : 1)} 公里` : `${radius} 米`;
}

function notifyLabel(notifyOn: string[]): string {
  const parts: string[] = [];
  if (notifyOn.includes("exit")) parts.push("离开时提醒");
  if (notifyOn.includes("enter")) parts.push("进入时提醒");
  return parts.length > 0 ? parts.join(" · ") : "仅记录，不提醒";
}

export function FamilyCarePage() {
  const toast = useToast();
  const { me } = useAuth();
  const elderId = me?.user.elderId ?? null;
  const elderName = me?.elder?.displayName ?? "长辈";

  const [meds, setMeds] = React.useState<Medication[]>([]);
  const [logs, setLogs] = React.useState<MedicationLog[]>([]);
  const [adherence, setAdherence] = React.useState<number | null>(null);
  const [due, setDue] = React.useState(0);
  const [taken, setTaken] = React.useState(0);
  const [medsLoading, setMedsLoading] = React.useState(true);
  const [medsError, setMedsError] = React.useState<string | null>(null);
  const [medBusyId, setMedBusyId] = React.useState<string | null>(null);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [medName, setMedName] = React.useState("");
  const [medGeneric, setMedGeneric] = React.useState("");
  const [medSpec, setMedSpec] = React.useState("");
  const [medDosage, setMedDosage] = React.useState("");
  const [medTimes, setMedTimes] = React.useState<string[]>(DEFAULT_TIMES);
  const [medNotes, setMedNotes] = React.useState("");
  const [medSaving, setMedSaving] = React.useState(false);

  const [fences, setFences] = React.useState<Geofence[]>([]);
  const [fencesLoading, setFencesLoading] = React.useState(true);
  const [fencesError, setFencesError] = React.useState<string | null>(null);
  const [fenceEditingId, setFenceEditingId] = React.useState<string | null>(null);
  const [fenceOpen, setFenceOpen] = React.useState(false);
  const [fenceName, setFenceName] = React.useState("");
  const [fenceLat, setFenceLat] = React.useState("");
  const [fenceLng, setFenceLng] = React.useState("");
  const [fenceRadius, setFenceRadius] = React.useState("500");
  const [fenceExit, setFenceExit] = React.useState(true);
  const [fenceEnter, setFenceEnter] = React.useState(false);
  const [fenceSaving, setFenceSaving] = React.useState(false);
  const [latest, setLatest] = React.useState<LocationPoint | null>(null);

  const loadMeds = React.useCallback(async () => {
    if (!elderId) return;
    setMedsLoading(true);
    setMedsError(null);
    try {
      const res = await api.medications.list(elderId);
      setMeds(res.items);
      setLogs(res.logs);
      setDue(res.dueToday);
      setTaken(res.takenToday);
      setAdherence(res.adherencePct);
    } catch (err) {
      setMedsError(err instanceof Error ? err.message : "用药计划读取失败");
    } finally {
      setMedsLoading(false);
    }
  }, [elderId]);

  const loadFences = React.useCallback(async () => {
    if (!elderId) return;
    setFencesLoading(true);
    setFencesError(null);
    try {
      const [fenceRes, locationRes] = await Promise.all([
        api.safety.geofences(elderId, { all: true }),
        api.safety.latestLocation(elderId)
      ]);
      setFences(fenceRes.items);
      setLatest(locationRes.point);
    } catch (err) {
      setFencesError(err instanceof Error ? err.message : "安全区域读取失败");
    } finally {
      setFencesLoading(false);
    }
  }, [elderId]);

  React.useEffect(() => {
    void loadMeds();
    void loadFences();
  }, [loadMeds, loadFences]);

  const loggedSlots = React.useMemo(() => {
    const map = new Map<string, MedicationLog>();
    for (const entry of logs) {
      const key = `${entry.medicationId}_${entry.scheduledTime ?? ""}`;
      if (!map.has(key)) map.set(key, entry);
    }
    return map;
  }, [logs]);

  function openMedForm(medication?: Medication) {
    setEditingId(medication?.id ?? null);
    setMedName(medication?.name ?? "");
    setMedGeneric(medication?.genericName ?? "");
    setMedSpec(medication?.spec ?? "");
    setMedDosage(medication?.dosage ?? "");
    setMedTimes(medication ? timesFromSchedule(medication.schedule) : DEFAULT_TIMES);
    setMedNotes(medication?.notes ?? "");
    setFormOpen(true);
  }

  function closeMedForm() {
    setFormOpen(false);
    setEditingId(null);
  }

  async function saveMedication() {
    if (!elderId || medSaving) return;
    const name = medName.trim();
    const times = medTimes.filter((time) => /^\d{2}:\d{2}$/.test(time)).slice(0, 6);
    if (!name) {
      toast.push({ kind: "normal", title: "请填写药名" });
      return;
    }
    if (times.length === 0) {
      toast.push({ kind: "normal", title: "请至少填写一个吃药时间" });
      return;
    }
    setMedSaving(true);
    const schedule = times.map((time) => ({ time }));
    try {
      if (editingId) {
        await api.medications.update(editingId, {
          name,
          genericName: medGeneric.trim() || null,
          spec: medSpec.trim() || null,
          dosage: medDosage.trim() || null,
          notes: medNotes.trim() || null,
          schedule
        });
        toast.push({ kind: "ok", title: "用药计划已更新", detail: name });
      } else {
        await api.medications.create({
          elderId,
          name,
          schedule,
          ...(medGeneric.trim() ? { genericName: medGeneric.trim() } : {}),
          ...(medSpec.trim() ? { spec: medSpec.trim() } : {}),
          ...(medDosage.trim() ? { dosage: medDosage.trim() } : {}),
          ...(medNotes.trim() ? { notes: medNotes.trim() } : {})
        });
        toast.push({ kind: "ok", title: "已加入用药计划", detail: `${name} · ${times.join("、")}` });
      }
      closeMedForm();
      await loadMeds();
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "保存失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setMedSaving(false);
    }
  }

  async function removeMedication(medication: Medication) {
    if (medBusyId) return;
    setMedBusyId(medication.id);
    try {
      await api.medications.remove(medication.id);
      if (editingId === medication.id) closeMedForm();
      toast.push({ kind: "normal", title: "已删除用药", detail: medication.name });
      await loadMeds();
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "删除失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setMedBusyId(null);
    }
  }

  async function logDose(medication: Medication, time: string, status: "taken" | "skipped" | "late") {
    setMedBusyId(`${medication.id}_${time}`);
    try {
      await api.medications.log(medication.id, status, time);
      toast.push({
        kind: status === "taken" ? "ok" : "normal",
        title: status === "taken" ? "已帮长辈记录服药" : status === "skipped" ? "已记录跳过" : "已记录稍后",
        detail: `${medication.name} ${time}`
      });
      await loadMeds();
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "记录失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setMedBusyId(null);
    }
  }

  function openFenceForm(fence?: Geofence) {
    setFenceEditingId(fence?.id ?? null);
    setFenceName(fence?.name ?? "");
    // 后端约定 shape.center 使用 [经度, 纬度]（GeoJSON 顺序）
    setFenceLat(fence ? String(fence.shape.center[1]) : latest ? latest.lat.toFixed(5) : "");
    setFenceLng(fence ? String(fence.shape.center[0]) : latest ? latest.lng.toFixed(5) : "");
    setFenceRadius(fence ? String(fence.shape.radius) : "500");
    setFenceExit(fence ? fence.notifyOn.includes("exit") : true);
    setFenceEnter(fence ? fence.notifyOn.includes("enter") : false);
    setFenceOpen(true);
  }

  function closeFenceForm() {
    setFenceOpen(false);
    setFenceEditingId(null);
  }

  async function saveFence() {
    if (!elderId || fenceSaving) return;
    const name = fenceName.trim();
    const lat = Number(fenceLat);
    const lng = Number(fenceLng);
    const radius = Math.round(Number(fenceRadius));
    if (!name) {
      toast.push({ kind: "normal", title: "请填写区域名称", detail: "例如“家”“儿子家”“常去的公园”。" });
      return;
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      toast.push({ kind: "normal", title: "经纬度要填对", detail: "纬度 -90～90，经度 -180～180。" });
      return;
    }
    if (!Number.isFinite(radius) || radius < 50 || radius > 10_000) {
      toast.push({ kind: "normal", title: "半径请在 50 米到 10 公里之间" });
      return;
    }
    const notifyOn = [fenceExit ? "exit" : "", fenceEnter ? "enter" : ""].filter(Boolean) as ("exit" | "enter")[];
    setFenceSaving(true);
    const center: [number, number] = [lng, lat];
    try {
      if (fenceEditingId) {
        await api.safety.updateGeofence(fenceEditingId, {
          name,
          shape: { type: "circle", center, radius },
          notifyOn
        });
        toast.push({ kind: "ok", title: "安全区域已更新", detail: name });
      } else {
        await api.safety.createGeofence({
          elderId,
          name,
          shape: { type: "circle", center, radius },
          notifyOn
        });
        toast.push({ kind: "ok", title: "安全区域已添加", detail: `${name} · 半径 ${radiusLabel(radius)}` });
      }
      closeFenceForm();
      await loadFences();
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "保存失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setFenceSaving(false);
    }
  }

  async function toggleFence(fence: Geofence) {
    try {
      await api.safety.updateGeofence(fence.id, { active: !fence.active });
      await loadFences();
      toast.push({
        kind: "normal",
        title: fence.active ? "已暂停提醒" : "已开启提醒",
        detail: fence.name
      });
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "操作失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    }
  }

  async function removeFence(fence: Geofence) {
    try {
      await api.safety.deleteGeofence(fence.id);
      if (fenceEditingId === fence.id) closeFenceForm();
      await loadFences();
      toast.push({ kind: "normal", title: "已删除安全区域", detail: fence.name });
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "删除失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    }
  }

  const nowClock = new Date().toTimeString().slice(0, 5);

  if (!elderId) {
    return (
      <div className="yl-page ys-carePage">
        <section className="ys-pageHeader">
          <div>
            <p className="ys-kicker">照护设置</p>
            <h1>先添加一位长辈</h1>
            <p>有了长辈档案，才能设置用药计划和安全区域。</p>
          </div>
          <Link to="/family/elders/new" className="btn btnPrimary">去添加长辈</Link>
        </section>
      </div>
    );
  }

  return (
    <div className="yl-page ys-carePage">
      <section className="ys-pageHeader">
        <div>
          <p className="ys-kicker">照护设置 · {elderName}</p>
          <h1>用药与守护范围</h1>
          <p>在这里维护长辈的吃药计划和活动区域，改完长辈端与 小助手会立刻按新设置来提醒。</p>
        </div>
        <div className="ys-inlineActions">
          <Link to="/family/profile" className="btn">健康档案与血压血糖</Link>
          <Link to="/family" className="btn">返回概览</Link>
        </div>
      </section>

      <section className="ys-careSection">
        <div className="ys-careSectionHead">
          <div>
            <p className="ys-kicker">用药计划</p>
            <h2>
              今天 {due} 次
              <small>已记录 {taken} 次{adherence === null ? "" : ` · 按时吃药 ${adherence}%`}</small>
            </h2>
          </div>
          <button
            type="button"
            className="btn btnPrimary"
            onClick={() => (formOpen ? closeMedForm() : openMedForm())}
          >
            <Icon name="plus" size="sm" />
            {formOpen ? "收起表单" : "添加药品"}
          </button>
        </div>

        {formOpen && (
          <div className="ys-careForm">
            <div className="ys-careFormGrid">
              <label>
                <span>药名 *</span>
                <input
                  className="input"
                  value={medName}
                  maxLength={80}
                  placeholder="例如：苯磺酸氨氯地平片"
                  onChange={(e) => setMedName(e.target.value)}
                />
              </label>
              <label>
                <span>通用名</span>
                <input
                  className="input"
                  value={medGeneric}
                  maxLength={80}
                  placeholder="选填"
                  onChange={(e) => setMedGeneric(e.target.value)}
                />
              </label>
              <label>
                <span>规格</span>
                <input
                  className="input"
                  value={medSpec}
                  maxLength={40}
                  placeholder="例如：5 毫克 × 7 片"
                  onChange={(e) => setMedSpec(e.target.value)}
                />
              </label>
              <label>
                <span>每次用量</span>
                <input
                  className="input"
                  value={medDosage}
                  maxLength={120}
                  placeholder="例如：1片，早餐后"
                  onChange={(e) => setMedDosage(e.target.value)}
                />
              </label>
            </div>

            <div className="ys-careTimes">
              <span>吃药时间 *</span>
              <div className="ys-careTimeList">
                {medTimes.map((time, index) => (
                  <div key={`${time}_${index}`} className="ys-careTimeRow">
                    <input
                      className="input"
                      type="time"
                      value={time}
                      aria-label={`第 ${index + 1} 次吃药时间`}
                      onChange={(e) =>
                        setMedTimes((prev) => prev.map((item, i) => (i === index ? e.target.value : item)))
                      }
                    />
                    {medTimes.length > 1 && (
                      <button
                        type="button"
                        className="ys-careIconBtn"
                        aria-label={`删除第 ${index + 1} 个时间`}
                        onClick={() => setMedTimes((prev) => prev.filter((_, i) => i !== index))}
                      >
                        <Icon name="close" size="sm" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {medTimes.length < 6 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setMedTimes((prev) => [...prev, "20:00"])}
                >
                  <Icon name="plus" size="sm" />
                  加一个时间
                </button>
              )}
            </div>

            <label className="ys-careNotes">
              <span>备注（长辈端会看到）</span>
              <textarea
                className="input"
                rows={2}
                maxLength={300}
                value={medNotes}
                placeholder="例如：降压药，勿与葡萄柚同服"
                onChange={(e) => setMedNotes(e.target.value)}
              />
            </label>

            <div className="ys-inlineActions">
              <button
                type="button"
                className="btn btnPrimary"
                disabled={medSaving}
                onClick={() => void saveMedication()}
              >
                {medSaving ? "保存中…" : editingId ? "保存修改" : "加入计划"}
              </button>
              <button type="button" className="btn" onClick={closeMedForm}>
                取消
              </button>
              {editingId && (
                <span className="ys-finePrint">修改不会影响今天已经记录的打卡。</span>
              )}
            </div>
          </div>
        )}

        {medsLoading ? (
          <p className="ys-mutedText">正在读取用药计划…</p>
        ) : medsError ? (
          <div className="yl-errorBar">
            <Icon name="alertCircle" size="sm" />
            <span>{medsError}</span>
          </div>
        ) : meds.length === 0 ? (
          <div className="ys-emptyBlock">
            <Icon name="pill" size="xl" />
            <strong>还没有用药计划</strong>
            <p>点“添加药品”把长辈长期吃的药录进来，长辈端和 自动提醒都会用它。</p>
          </div>
        ) : (
          <div className="ys-careList">
            {meds.map((medication) => {
              const slots = timesFromSchedule(medication.schedule);
              return (
                <article key={medication.id} className="ys-careItem">
                  <div className="ys-careItemMain">
                    <strong>
                      {medication.name}
                      {medication.spec ? ` · ${medication.spec}` : ""}
                    </strong>
                    <small>{medication.dosage ?? "按医嘱服用"}</small>
                    {medication.notes && <p className="ys-careNote">{medication.notes}</p>}
                    <div className="ys-careSlots">
                      {slots.map((time, index) => {
                        const entry = loggedSlots.get(`${medication.id}_${time}`);
                        return (
                          <span
                            key={`${medication.id}_${time}_${index}`}
                            className={`ys-careSlot${entry ? ` ys-careSlot--${entry.status}` : ""}`}
                          >
                            {time}
                            {entry
                              ? entry.status === "taken"
                                ? " 已吃"
                                : entry.status === "skipped"
                                  ? " 跳过"
                                  : " 稍后"
                              : ""}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="ys-careItemActions">
                    {slots.map((time, index) => {
                      const entry = loggedSlots.get(`${medication.id}_${time}`);
                      if (entry) return null;
                      if (time > nowClock) return null;
                      return (
                        <button
                          key={`log_${medication.id}_${index}`}
                          type="button"
                          className="btn"
                          disabled={medBusyId === `${medication.id}_${time}`}
                          onClick={() => void logDose(medication, time, "taken")}
                        >
                          记录已吃
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className="btn"
                      onClick={() => openMedForm(medication)}
                    >
                      <Icon name="pencil" size="sm" />
                      编辑
                    </button>
                    <button
                      type="button"
                      className="btn btnDanger"
                      disabled={medBusyId === medication.id}
                      onClick={() => void removeMedication(medication)}
                    >
                      删除
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="ys-finePrint">
          用药计划用于提醒与忌口检查，不能替代医生处方。调整药品或剂量请先咨询医生。
        </p>
      </section>

      <section className="ys-careSection">
        <div className="ys-careSectionHead">
          <div>
            <p className="ys-kicker">安全区域</p>
            <h2>
              活动范围
              <small>{fences.length === 0 ? "尚未设置，长辈外出时不会触发离开提醒" : `已设置 ${fences.length} 个区域`}</small>
            </h2>
          </div>
          <button
            type="button"
            className="btn btnPrimary"
            onClick={() => (fenceOpen ? closeFenceForm() : openFenceForm())}
          >
            <Icon name="plus" size="sm" />
            {fenceOpen ? "收起表单" : "添加区域"}
          </button>
        </div>

        <p className="ys-finePrint">
          位置需要长辈在设备上开启定位权限后才会更新。当前最新定位：
          {latest
            ? ` ${new Date(latest.ts).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}（${latest.lat.toFixed(4)}, ${latest.lng.toFixed(4)}）`
            : " 暂无记录"}
          。
        </p>

        {fenceOpen && (
          <div className="ys-careForm">
            <div className="ys-careFormGrid">
              <label>
                <span>区域名称 *</span>
                <input
                  className="input"
                  value={fenceName}
                  maxLength={40}
                  placeholder="例如：家"
                  onChange={(e) => setFenceName(e.target.value)}
                />
              </label>
              <label>
                <span>纬度 *</span>
                <input
                  className="input"
                  value={fenceLat}
                  inputMode="decimal"
                  placeholder="31.23040"
                  onChange={(e) => setFenceLat(e.target.value)}
                />
              </label>
              <label>
                <span>经度 *</span>
                <input
                  className="input"
                  value={fenceLng}
                  inputMode="decimal"
                  placeholder="121.47370"
                  onChange={(e) => setFenceLng(e.target.value)}
                />
              </label>
              <label>
                <span>半径（米）*</span>
                <input
                  className="input"
                  value={fenceRadius}
                  inputMode="numeric"
                  min={50}
                  max={10000}
                  step={50}
                  onChange={(e) => setFenceRadius(e.target.value)}
                />
              </label>
            </div>

            <div className="ys-careChecks">
              <label>
                <input
                  type="checkbox"
                  checked={fenceExit}
                  onChange={(e) => setFenceExit(e.target.checked)}
                />
                离开这个区域时提醒家人
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={fenceEnter}
                  onChange={(e) => setFenceEnter(e.target.checked)}
                />
                回到这个区域时提醒家人
              </label>
              {latest && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setFenceLat(latest.lat.toFixed(5));
                    setFenceLng(latest.lng.toFixed(5));
                  }}
                >
                  <Icon name="mapPin" size="sm" />
                  用长辈最新位置做圆心
                </button>
              )}
            </div>

            <div className="ys-inlineActions">
              <button
                type="button"
                className="btn btnPrimary"
                disabled={fenceSaving}
                onClick={() => void saveFence()}
              >
                {fenceSaving ? "保存中…" : fenceEditingId ? "保存修改" : "添加区域"}
              </button>
              <button type="button" className="btn" onClick={closeFenceForm}>
                取消
              </button>
            </div>
          </div>
        )}

        {fencesLoading ? (
          <p className="ys-mutedText">正在读取安全区域…</p>
        ) : fencesError ? (
          <div className="yl-errorBar">
            <Icon name="alertCircle" size="sm" />
            <span>{fencesError}</span>
          </div>
        ) : fences.length === 0 ? (
          <div className="ys-emptyBlock">
            <Icon name="map" size="xl" />
            <strong>还没有安全区域</strong>
            <p>把“家”设成第一个区域，长辈超出这个范围时系统会通知您。</p>
          </div>
        ) : (
          <div className="ys-careList">
            {fences.map((fence) => (
              <article key={fence.id} className={`ys-careItem${fence.active ? "" : " ys-careItem--off"}`}>
                <div className="ys-careItemMain">
                  <strong>
                    {fence.name}
                    {!fence.active && <span className="ys-careTag">已暂停</span>}
                  </strong>
                  <small>
                    {radiusLabel(fence.shape.radius)} · 圆心 {fence.shape.center[1].toFixed(4)},{" "}
                    {fence.shape.center[0].toFixed(4)}
                  </small>
                  <p className="ys-careNote">{notifyLabel(fence.notifyOn)}</p>
                </div>
                <div className="ys-careItemActions">
                  <button type="button" className="btn" onClick={() => void toggleFence(fence)}>
                    {fence.active ? "暂停提醒" : "开启提醒"}
                  </button>
                  <button type="button" className="btn" onClick={() => openFenceForm(fence)}>
                    <Icon name="pencil" size="sm" />
                    编辑
                  </button>
                  <button
                    type="button"
                    className="btn btnDanger"
                    onClick={() => void removeFence(fence)}
                  >
                    删除
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
