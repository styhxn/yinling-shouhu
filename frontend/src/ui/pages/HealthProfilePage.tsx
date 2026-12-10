import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon.js";
import { api } from "../../lib/api.js";
import { useToast } from "../state/toast.js";
import type { VitalRecord } from "../../lib/types.js";
import "./care.css";

const CONDITIONS = ["高血压", "2型糖尿病", "高血脂", "痛风", "慢性肾病", "冠心病", "骨质疏松"];

function splitTags(text: string) {
  return text
    .split(/[、,，;；\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function HealthProfilePage() {
  const toast = useToast();
  const nav = useNavigate();
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [conditions, setConditions] = React.useState<string[]>([]);
  const [customCondition, setCustomCondition] = React.useState("");
  const [allergies, setAllergies] = React.useState("");
  const [dietNotes, setDietNotes] = React.useState("");
  const [homeAddress, setHomeAddress] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [vitals, setVitals] = React.useState<VitalRecord[]>([]);
  const [vitalsLoading, setVitalsLoading] = React.useState(true);
  const [systolic, setSystolic] = React.useState("");
  const [diastolic, setDiastolic] = React.useState("");
  const [glucose, setGlucose] = React.useState("");
  const [vitalSaving, setVitalSaving] = React.useState(false);

  const loadVitals = React.useCallback(async () => {
    try {
      const res = await api.healthProfile.vitals();
      setVitals(res.items);
    } catch {
      // 指标读取失败不影响健康档案编辑。
    } finally {
      setVitalsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadVitals();
  }, [loadVitals]);

  React.useEffect(() => {
    let alive = true;
    api.healthProfile
      .get()
      .then((res) => {
        if (!alive) return;
        const profile = res.profile;
        const known = profile.conditions.filter((item) => CONDITIONS.includes(item));
        const custom = profile.conditions.filter((item) => !CONDITIONS.includes(item));
        setConditions(known);
        setCustomCondition(custom.join("、"));
        setAllergies(profile.allergies.join("、"));
        setDietNotes(profile.dietNotes ?? "");
        setHomeAddress(profile.homeAddress ?? "");
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "健康档案读取失败");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  function toggleCondition(item: string) {
    setConditions((prev) =>
      prev.includes(item) ? prev.filter((value) => value !== item) : [...prev, item]
    );
  }

  async function addVital() {
    const s = systolic.trim() ? Number(systolic) : undefined;
    const d = diastolic.trim() ? Number(diastolic) : undefined;
    const g = glucose.trim() ? Number(glucose) : undefined;
    if (typeof s === "undefined" && typeof g === "undefined") {
      toast.push({ kind: "normal", title: "请先填写血压或血糖" });
      return;
    }
    if ((typeof s === "number") !== (typeof d === "number")) {
      toast.push({ kind: "normal", title: "血压要填完整", detail: "高压和低压需要一起填写。" });
      return;
    }
    setVitalSaving(true);
    try {
      await api.healthProfile.addVitals({
        ...(typeof s === "number" ? { systolic: s } : {}),
        ...(typeof d === "number" ? { diastolic: d } : {}),
        ...(typeof g === "number" ? { glucose: g } : {})
      });
      setSystolic("");
      setDiastolic("");
      setGlucose("");
      await loadVitals();
      toast.push({ kind: "ok", title: "健康记录已保存", detail: "长辈端和 小助手也能看到这次记录。" });
    } catch (err) {
      toast.push({
        kind: "danger",
        title: "记录失败",
        detail: err instanceof Error ? err.message : "请稍后再试"
      });
    } finally {
      setVitalSaving(false);
    }
  }

  function vitalStatus(record: VitalRecord) {
    if (record.systolic === null || record.diastolic === null) return null;
    if (record.systolic >= 140 || record.diastolic >= 90) return { text: "偏高", tone: "is-high" };
    if (record.systolic <= 90 || record.diastolic <= 60) return { text: "偏低", tone: "is-low" };
    return { text: "正常", tone: "is-ok" };
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const merged = Array.from(new Set([...conditions, ...splitTags(customCondition)]));
      await api.healthProfile.update({
        conditions: merged,
        allergies: splitTags(allergies),
        dietNotes: dietNotes.trim() || null,
        homeAddress: homeAddress.trim() || null
      });
      toast.push({
        kind: "ok",
        title: "健康档案已保存",
        detail: "饮食建议和用药提醒会按新档案调整。"
      });
      nav("/family");
    } catch (err) {
      const message = err instanceof Error ? err.message : "保存失败，请稍后再试";
      setError(message);
      toast.push({ kind: "danger", title: "保存失败", detail: message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="yl-page ys-healthProfile">
      <section className="ys-pageHeader">
        <div>
          <p className="ys-kicker">家人照护 · 健康档案</p>
          <h1>先把身体情况记清楚</h1>
          <p>这里的记录会用来给出饮食建议和用药提醒。信息只用于照护，不对外公开。</p>
        </div>
        <Link to="/family" className="btn">返回概览</Link>
      </section>

      {loading ? (
        <p className="ys-mutedText">正在读取健康档案…</p>
      ) : (
        <>
        <section className="ys-healthCard ys-vitalsCard">
          <div className="ys-healthField">
            <span className="ys-kicker">最近血压与血糖</span>
            <p className="ys-finePrint">家人探访时量好的血压、血糖，可以记在这里；长辈端的记录也会同步过来。</p>
          </div>
          <div className="ys-vitalsForm">
            <label>
              高压
              <input className="input" inputMode="numeric" value={systolic} onChange={(event) => setSystolic(event.target.value)} placeholder="如 132" />
            </label>
            <label>
              低压
              <input className="input" inputMode="numeric" value={diastolic} onChange={(event) => setDiastolic(event.target.value)} placeholder="如 82" />
            </label>
            <label>
              血糖
              <input className="input" inputMode="decimal" value={glucose} onChange={(event) => setGlucose(event.target.value)} placeholder="如 6.2" />
            </label>
            <button type="button" className="btn" disabled={vitalSaving} onClick={() => void addVital()}>
              {vitalSaving ? "保存中…" : "记录一次"}
            </button>
          </div>
          {vitalsLoading ? (
            <p className="ys-mutedText">正在读取健康记录…</p>
          ) : vitals.length === 0 ? (
            <p className="ys-mutedText">还没有记录。下次量完血压或血糖，记一笔就能看到变化。</p>
          ) : (
            <ul className="ys-vitalsList">
              {vitals.slice(0, 6).map((record) => {
                const status = vitalStatus(record);
                return (
                  <li key={record.id}>
                    <span className="ys-vitalsTime">
                      {new Date(record.ts).toLocaleString("zh-CN", {
                        month: "numeric",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit"
                      })}
                    </span>
                    <strong>
                      {record.systolic !== null && record.diastolic !== null
                        ? `${record.systolic}/${record.diastolic}`
                        : "—"}
                    </strong>
                    <span>{record.glucose !== null ? `${record.glucose} mmol/L` : "—"}</span>
                    {status ? <span className={`ys-tag ${status.tone}`}>{status.text}</span> : <span />}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="ys-healthCard">
          <div className="ys-healthField">
            <span className="ys-kicker">慢病情况</span>
            <div className="ys-healthChips">
              {CONDITIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={conditions.includes(item) ? "ys-healthChip is-on" : "ys-healthChip"}
                  aria-pressed={conditions.includes(item)}
                  onClick={() => toggleCondition(item)}
                >
                  {conditions.includes(item) && <Icon name="check" size="sm" />}
                  {item}
                </button>
              ))}
            </div>
            <input
              className="input"
              value={customCondition}
              onChange={(event) => setCustomCondition(event.target.value)}
              placeholder="其他情况，用顿号分隔，例如：青光眼、帕金森"
            />
          </div>

          <div className="ys-healthField">
            <label className="ys-kicker" htmlFor="allergies">食物或药物过敏</label>
            <input
              id="allergies"
              className="input"
              value={allergies}
              onChange={(event) => setAllergies(event.target.value)}
              placeholder="例如：海鲜、青霉素；没有就留空"
            />
          </div>

          <div className="ys-healthField">
            <label className="ys-kicker" htmlFor="dietNotes">医生交代的饮食要求</label>
            <textarea
              id="dietNotes"
              className="ys-healthTextarea"
              value={dietNotes}
              onChange={(event) => setDietNotes(event.target.value)}
              placeholder="例如：少盐少油、主食适量、晚饭七分饱"
              rows={3}
            />
          </div>

          <div className="ys-healthField">
            <label className="ys-kicker" htmlFor="homeAddress">家庭地址（走失求助时使用）</label>
            <input
              id="homeAddress"
              className="input"
              value={homeAddress}
              onChange={(event) => setHomeAddress(event.target.value)}
              placeholder="例如：南京市鼓楼区湖南路街道 3 号院 2 栋"
            />
          </div>

          {error && (
            <div className="yl-errorBar">
              <Icon name="alertCircle" size="sm" />
              <span>{error}</span>
            </div>
          )}

          <div className="ys-healthActions">
            <button type="button" className="btn btnPrimary" disabled={saving} onClick={() => void save()}>
              {saving ? "保存中…" : "保存健康档案"}
            </button>
            <span className="ys-finePrint">
              修改后，长辈端的饮食建议会在下次打开时重新生成。
            </span>
          </div>
        </section>
        </>
      )}
    </div>
  );
}
