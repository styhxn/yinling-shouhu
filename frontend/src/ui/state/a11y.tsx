import React from "react";
import {
  announce as announceTts,
  isTtsSupported,
  setTtsEnabled,
  setTtsRate,
  speakNow,
  stopSpeaking,
  unlockTtsInGesture
} from "../voice/tts.js";

/**
 * 无障碍（长辈友好）设置
 * -----------------------------------------------------------------------------
 * 三项能力：
 *  1. 字体放大：整页等比缩放（CSS zoom），不仅放大文字，按钮、行高、触控区同步放大，
 *     适合视力下降的长辈；浏览器不支持 zoom 时改用 --a11y-zoom 放大 body 字号。
 *     字号基准只有 styles.css 一处来源，不与长辈端基础字号叠加。
 *  2. 语音播报：全局开关 + 语速，配合工具条使用；自动播报走 announce()，
 *     手动朗读走 speakNow()，互不影响。
 *  3. 高对比度：给 <html> 挂 data-contrast="high"，由 token.css 覆盖配色变量，
 *     保证低视力长辈在强光下也能看清文字与按钮边界。
 *
 * 设置落在 localStorage（纯前端、无需后端改动），刷新与换页后保持。
 */

/** 字号档位：100% / 115% / 130% / 150% */
export const FONT_STEPS = [1, 1.15, 1.3, 1.5] as const;

/** 一键大字模式的目标档位（130%，放大明显又不会挤破布局） */
export const BIG_FONT_STEP = 2;

/** 语速档位 */
export const RATE_STEPS = [
  { label: "慢", value: 0.8 },
  { label: "正常", value: 0.95 },
  { label: "快", value: 1.15 }
] as const;

const STORAGE_KEY = "yl.a11y.v1";

type Persisted = {
  fontStep: number;
  voiceEnabled: boolean;
  rate: number;
  highContrast: boolean;
};

const DEFAULT_PERSISTED: Persisted = {
  fontStep: 0,
  voiceEnabled: true,
  rate: 0.95,
  highContrast: false
};

function readPersisted(): Persisted {
  if (typeof window === "undefined") return { ...DEFAULT_PERSISTED };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED };
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    const fontStep =
      typeof parsed.fontStep === "number" &&
      parsed.fontStep >= 0 &&
      parsed.fontStep < FONT_STEPS.length
        ? parsed.fontStep
        : DEFAULT_PERSISTED.fontStep;
    return {
      fontStep,
      voiceEnabled:
        typeof parsed.voiceEnabled === "boolean" ? parsed.voiceEnabled : DEFAULT_PERSISTED.voiceEnabled,
      rate: typeof parsed.rate === "number" ? parsed.rate : DEFAULT_PERSISTED.rate,
      // 兼容 v1 早期数据：字段缺失时视为关闭，不破坏已有偏好。
      highContrast:
        typeof parsed.highContrast === "boolean" ? parsed.highContrast : DEFAULT_PERSISTED.highContrast
    };
  } catch {
    return { ...DEFAULT_PERSISTED };
  }
}

function writePersisted(next: Persisted): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    undefined;
  }
}

/** 当前浏览器是否支持 CSS zoom（Firefox < 126 不支持） */
function supportsZoom(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return typeof CSS !== "undefined" && typeof CSS.supports === "function"
      ? CSS.supports("zoom", "1.3")
      : false;
  } catch {
    return false;
  }
}

type A11yState = {
  /** 当前缩放倍率，1 为原始大小 */
  fontScale: number;
  /** 当前档位下标 */
  fontStep: number;
  canEnlarge: boolean;
  canShrink: boolean;
  enlarge: () => void;
  shrink: () => void;
  /** 直接跳到指定字号档位（设置页用） */
  setFontStep: (step: number) => void;
  resetFont: () => void;
  /** 一键大字模式：是否处于放大档位 */
  bigFontEnabled: boolean;
  /** 一键切换大字模式（标准 ↔ 130%） */
  toggleBigFont: () => void;
  /** 自动播报开关 */
  voiceEnabled: boolean;
  toggleVoice: () => void;
  /** 语速 */
  rate: number;
  setRate: (rate: number) => void;
  /** 高对比度模式 */
  highContrast: boolean;
  toggleHighContrast: () => void;
  /** 手动朗读（无视开关） */
  say: (text: string) => void;
  /** 自动播报（受开关控制） */
  announce: (text: string) => void;
  /** 朗读当前页面正文 */
  readPage: () => void;
  /** 正在播报 / 停止 */
  stop: () => void;
  ttsSupported: boolean;
};

const Ctx = React.createContext<A11yState | null>(null);

/** 取当前页面正文（优先 main，其次整页），压成一段可朗读文本 */
function collectPageText(limit = 800): string {
  if (typeof document === "undefined") return "";
  const main = document.querySelector("main") ?? document.body;
  const raw = (main as HTMLElement).innerText ?? "";
  return raw.replace(/\s+/g, " ").trim().slice(0, limit);
}

export function A11yProvider({ children }: { children: React.ReactNode }) {
  const initial = React.useMemo<Persisted>(() => readPersisted(), []);

  const [fontStep, setFontStep] = React.useState<number>(initial.fontStep);
  const [voiceEnabled, setVoiceEnabled] = React.useState<boolean>(initial.voiceEnabled);
  const [rate, setRateState] = React.useState<number>(initial.rate);
  const [highContrast, setHighContrast] = React.useState<boolean>(initial.highContrast);
  const ttsSupported = React.useMemo(() => isTtsSupported(), []);

  const fontScale = FONT_STEPS[fontStep] ?? 1;

  /* ------------------------------------------------ 应用整页缩放
     字号只有一个来源：styles.css 的 body { font-size: calc(16px * var(--font-scale) * var(--a11y-zoom)) }。
     - 支持 CSS zoom（Chrome/Edge/Safari/新 Firefox）：设 html 的 zoom 整页等比放大，
       --a11y-zoom 保持 1，避免与 zoom 双重放大。
     - 不支持 zoom（旧 Firefox）：不设 zoom，改设 --a11y-zoom 让 body 的 calc 放大；
       因为项目样式以 px 为主，rem 方案覆盖不全，倍率变量是当前最稳的兜底。
     两条路径最终视觉倍率一致，且不会叠加长辈端基础字号。 */
  React.useEffect(() => {
    const root = document.documentElement;
    if (supportsZoom()) {
      root.style.setProperty("zoom", String(fontScale));
      root.style.removeProperty("--a11y-zoom");
    } else {
      root.style.removeProperty("zoom");
      if (fontScale === 1) root.style.removeProperty("--a11y-zoom");
      else root.style.setProperty("--a11y-zoom", String(fontScale));
    }
    root.dataset.a11yZoom = fontScale === 1 ? "off" : "on";
    return () => {
      root.style.removeProperty("zoom");
      root.style.removeProperty("--a11y-zoom");
      delete root.dataset.a11yZoom;
    };
  }, [fontScale]);

  /* ------------------------------------------------ 应用高对比度 */
  React.useEffect(() => {
    const root = document.documentElement;
    if (highContrast) root.dataset.contrast = "high";
    else delete root.dataset.contrast;
    return () => {
      delete root.dataset.contrast;
    };
  }, [highContrast]);

  /* ------------------------------------------------ 同步语音引擎 + 持久化 */
  React.useEffect(() => {
    setTtsEnabled(voiceEnabled);
  }, [voiceEnabled]);

  React.useEffect(() => {
    setTtsRate(rate);
  }, [rate]);

  React.useEffect(() => {
    writePersisted({ fontStep, voiceEnabled, rate, highContrast });
  }, [fontStep, voiceEnabled, rate, highContrast]);

  /* ------------------------------------------------ 操作 */
  const enlarge = React.useCallback(() => {
    setFontStep((prev) => Math.min(FONT_STEPS.length - 1, prev + 1));
  }, []);

  const shrink = React.useCallback(() => {
    setFontStep((prev) => Math.max(0, prev - 1));
  }, []);

  const setFontStepAt = React.useCallback((step: number) => {
    setFontStep(Math.max(0, Math.min(FONT_STEPS.length - 1, Math.round(step))));
  }, []);

  const resetFont = React.useCallback(() => {
    setFontStep(0);
  }, []);

  const bigFontEnabled = fontStep >= BIG_FONT_STEP;

  const toggleBigFont = React.useCallback(() => {
    setFontStep((prev) => (prev >= BIG_FONT_STEP ? 0 : BIG_FONT_STEP));
  }, []);

  const toggleVoice = React.useCallback(() => {
    // 必须在用户手势内预热，否则 iOS 后续自动播报会被静音策略拦掉
    unlockTtsInGesture();
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (next) {
      // 先打开引擎再播报，避免 announce 仍读到旧的 enabled=false
      setTtsEnabled(true);
      announceTts("语音播报已打开。");
    } else {
      stopSpeaking();
    }
  }, [voiceEnabled]);

  const toggleHighContrast = React.useCallback(() => {
    setHighContrast((prev) => !prev);
  }, []);

  const say = React.useCallback((text: string) => {
    unlockTtsInGesture();
    speakNow(text);
  }, []);

  const announce = React.useCallback((text: string) => {
    announceTts(text);
  }, []);

  const readPage = React.useCallback(() => {
    unlockTtsInGesture();
    const text = collectPageText();
    if (text === "") {
      speakNow("这一页没有可以朗读的文字。");
      return;
    }
    speakNow(text);
  }, []);

  const stop = React.useCallback(() => {
    stopSpeaking();
  }, []);

  const value = React.useMemo<A11yState>(
    () => ({
      fontScale,
      fontStep,
      canEnlarge: fontStep < FONT_STEPS.length - 1,
      canShrink: fontStep > 0,
      enlarge,
      shrink,
      setFontStep: setFontStepAt,
      resetFont,
      bigFontEnabled,
      toggleBigFont,
      voiceEnabled,
      toggleVoice,
      rate,
      setRate: setRateState,
      highContrast,
      toggleHighContrast,
      say,
      announce,
      readPage,
      stop,
      ttsSupported
    }),
    [
      fontScale,
      fontStep,
      enlarge,
      shrink,
      setFontStepAt,
      resetFont,
      bigFontEnabled,
      toggleBigFont,
      voiceEnabled,
      toggleVoice,
      rate,
      highContrast,
      toggleHighContrast,
      say,
      announce,
      readPage,
      stop,
      ttsSupported
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useA11y(): A11yState {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("A11yProvider missing");
  return ctx;
}
