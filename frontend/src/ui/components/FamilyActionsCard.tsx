import React from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api.js";
import type { FamilyAction } from "../../lib/types.js";
import { Icon } from "./Icon.js";

const PRIORITY_LABEL: Record<FamilyAction["priority"], string> = {
  now: "先办",
  today: "今天",
  later: "有空时"
};

const KIND_ICON = {
  safety: "alertCircle",
  confirm: "alertCircle",
  medication: "pill",
  health: "heart",
  mood: "heart",
  contact: "bell",
  story: "sparkles"
} as const satisfies Record<FamilyAction["kind"], string>;

/**
 * 今天可以做的几件事。
 * -----------------------------------------------------------------------------
 * 把照护概览从「发生了什么」变成「你该做什么」：每条都来自真实记录，
 * 点开有依据、能直接跳到对应页面。没有急事时给一条温和的陪伴提醒。
 */
export function FamilyActionsCard() {
  const [actions, setActions] = React.useState<FamilyAction[]>([]);
  const [headline, setHeadline] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let alive = true;
    api.family
      .actions()
      .then((res) => {
        if (!alive) return;
        setActions(res.actions);
        setHeadline(res.headline);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (loading) {
    return (
      <section className="ys-actionsCard" aria-label="今日建议">
        <p className="ys-actionsEmpty">正在整理今天可以做的事…</p>
      </section>
    );
  }

  return (
    <section className="ys-actionsCard" aria-label="今日建议">
      <header className="ys-actionsHead">
        <h2>{headline || "今天可以做的几件事"}</h2>
        <p>根据家里的真实记录整理，点开能看到依据。</p>
      </header>
      <ol className="ys-actionsList">
        {actions.map((action) => (
          <li key={action.id} className={`ys-actionItem ys-actionItem--${action.priority}`}>
            <div className="ys-actionIcon">
              <Icon name={KIND_ICON[action.kind] ?? "sparkles"} size="sm" />
            </div>
            <div className="ys-actionBody">
              <div className="ys-actionTop">
                <span className={`ys-actionPriority ys-actionPriority--${action.priority}`}>
                  {PRIORITY_LABEL[action.priority]}
                </span>
                <h3>{action.title}</h3>
              </div>
              <p>{action.detail}</p>
              <small>依据：{action.basis}</small>
            </div>
            <Link to={action.href} className="ys-actionLink">
              {action.actionLabel} <Icon name="arrowRight" size="sm" />
            </Link>
          </li>
        ))}
      </ol>
      <p className="ys-actionsFoot">
        这些建议只是照护参考，身体不适请以医生意见为准，遇到危险请联系警方。
      </p>
    </section>
  );
}
