import React from "react";
import { api } from "../../lib/api.js";
import type { MoodSummary } from "../../lib/types.js";
import { Icon } from "./Icon.js";

/**
 * 家人的心情提示。
 * -----------------------------------------------------------------------------
 * 只陈述从真实对话里观察到的倾向，不做诊断、不贴标签。
 * 没有足够记录或心情平稳时不打扰家人；低落时才给一句可执行的关心建议。
 */
export function MoodCard() {
  const [summary, setSummary] = React.useState<MoodSummary | null>(null);

  React.useEffect(() => {
    let alive = true;
    api.care
      .mood({ days: 7 })
      .then((res) => {
        if (alive) setSummary(res.summary);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  // 记录不足或心情平稳时不出卡片，避免家人误读成"有问题"。
  if (!summary || summary.signals === 0 || (!summary.suggestContact && summary.mood !== "upbeat")) {
    return null;
  }

  const isLow = summary.suggestContact;
  return (
    <section
      className={`ys-moodCard ${isLow ? "ys-moodCard--low" : ""}`}
      aria-label="心情提示"
    >
      <div className="ys-moodCardIcon">
        <Icon name={isLow ? "heart" : "sun"} size="sm" />
      </div>
      <div className="ys-moodCardBody">
        <h3>{isLow ? "多关心一句" : "最近心情不错"}</h3>
        <p>{summary.note}</p>
        <small>根据最近 {summary.windowDays} 天的聊天内容整理，仅供参考。</small>
      </div>
    </section>
  );
}
