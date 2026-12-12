import React from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api.js";
import type { CareNudge } from "../../lib/types.js";
import { useRealtime } from "../state/realtime.js";
import { Icon } from "./Icon.js";

/**
 * 主动关怀留言。
 * -----------------------------------------------------------------------------
 * 只显示与当前角色对应的关怀：长辈看到问候、用药、天气、回忆；
 * 家人看到长辈状态小结。有新关怀送达时刷新列表，点开即标记已读。
 */
export function CareNudgeCard({ limit = 3 }: { limit?: number }) {
  const [items, setItems] = React.useState<CareNudge[]>([]);
  const [loading, setLoading] = React.useState(true);
  const { lastEvent } = useRealtime();

  const load = React.useCallback(async () => {
    try {
      const res = await api.care.nudges({ limit });
      setItems(res.items.filter((item) => !item.read).slice(0, limit));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    if (lastEvent?.type === "care.nudge") void load();
  }, [lastEvent, load]);

  async function open(nudge: CareNudge) {
    setItems((prev) => prev.filter((item) => item.id !== nudge.id));
    try {
      await api.care.markRead(nudge.id);
    } catch {
      void load();
    }
  }

  if (!loading && items.length === 0) return null;

  return (
    <section className="ys-careNudges" aria-label="贴心关怀">
      <div className="ys-careNudgesHead">
        <Icon name="sparkles" size="sm" />
        <span>小助手想跟您说</span>
      </div>
      {loading ? (
        <p className="ys-careNudgeEmpty">正在看看有没有新的关怀…</p>
      ) : (
        <div className="ys-careNudgeList">
          {items.map((nudge) => (
            <article key={nudge.id} className="ys-careNudge">
              <div className="ys-careNudgeBody">
                <h3>{nudge.title}</h3>
                <p>{nudge.content}</p>
              </div>
              {nudge.href ? (
                <Link to={nudge.href} className="ys-careNudgeLink" onClick={() => void open(nudge)}>
                  去看看 <Icon name="arrowRight" size="sm" />
                </Link>
              ) : (
                <button type="button" className="ys-careNudgeLink" onClick={() => void open(nudge)}>
                  知道了 <Icon name="arrowRight" size="sm" />
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
