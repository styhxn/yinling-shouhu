import { useEffect, useState } from "react";

// 陪伴屏与内页使用同一个本地时间边界，设备从后台唤醒时立即刷新。
export function useLocalClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const hour = now.getHours();
  return { now, scene: hour >= 6 && hour < 18 ? "day" : "night" };
}
