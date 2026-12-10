import React from "react";

type ToastKind = "normal" | "danger" | "ok";
type ToastItem = { id: string; title: string; detail?: string; kind: ToastKind };

type ToastApi = {
  push(input: Omit<ToastItem, "id">): void;
  dismiss(id: string): void;
};

const Ctx = React.createContext<ToastApi | null>(null);

function uid() {
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

const LIFETIME_MS = 6000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const timers = React.useRef(new Map<string, number>());

  const dismiss = React.useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const api = React.useMemo<ToastApi>(() => {
    return {
      push(input) {
        const item: ToastItem = { id: uid(), ...input };
        setItems((prev) => [item, ...prev].slice(0, 5));
        timers.current.set(
          item.id,
          window.setTimeout(() => {
            timers.current.delete(item.id);
            setItems((prev) => prev.filter((x) => x.id !== item.id));
          }, LIFETIME_MS)
        );
      },
      dismiss
    };
  }, [dismiss]);

  React.useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) window.clearTimeout(timer);
      map.clear();
    };
  }, []);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toastWrap" role="status" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === "danger" ? "alert" : "status"}
            className={[
              "toast",
              t.kind === "danger" ? "toastDanger" : "",
              t.kind === "ok" ? "toastOk" : ""
            ].join(" ")}
          >
            <div className="toastTitle">{t.title}</div>
            {t.detail ? <div className="muted">{t.detail}</div> : null}
            <button
              type="button"
              className="toastClose"
              aria-label="关闭这条提示"
              onClick={() => dismiss(t.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("ToastProvider missing");
  return ctx;
}

