import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, RequireRole } from "./state/auth.js";
import { ToastProvider, useToast } from "./state/toast.js";
import { ElderLayout, FamilyLayout } from "./layouts/AppLayouts.js";
import { A11yProvider } from "./state/a11y.js";
import { A11yDock } from "./components/A11yDock.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { RealtimeProvider } from "./state/realtime.js";

/**
 * 页面按路由分包：首屏只下载角色页所需的 chunk，长辈端与家人端互不加载对方代码。
 * 统一的 Suspense 占位保证慢网下也有明确的「正在打开」反馈，而不是白屏。
 */
const RoleSelectPage = React.lazy(() =>
  import("./pages/RoleSelectPage.js").then((m) => ({ default: m.RoleSelectPage }))
);
const FamilyLoginPage = React.lazy(() =>
  import("./pages/FamilyLoginPage.js").then((m) => ({ default: m.FamilyLoginPage }))
);
const ElderJoinPage = React.lazy(() =>
  import("./pages/ElderJoinPage.js").then((m) => ({ default: m.ElderJoinPage }))
);
const AddElderPage = React.lazy(() =>
  import("./pages/AddElderPage.js").then((m) => ({ default: m.AddElderPage }))
);
const FamilyInvitePage = React.lazy(() =>
  import("./pages/FamilyInvitePage.js").then((m) => ({ default: m.FamilyInvitePage }))
);
const KioskPage = React.lazy(() =>
  import("./pages/KioskPage.js").then((m) => ({ default: m.KioskPage }))
);
const SmartCompanionPage = React.lazy(() =>
  import("./pages/SmartCompanionPage.js").then((m) => ({ default: m.SmartCompanionPage }))
);
const ElderHomePage = React.lazy(() =>
  import("./pages/ElderHomePage.js").then((m) => ({ default: m.ElderHomePage }))
);
const DietPage = React.lazy(() => import("./pages/DietPage.js").then((m) => ({ default: m.DietPage })));
const HelpHomePage = React.lazy(() =>
  import("./pages/HelpHomePage.js").then((m) => ({ default: m.HelpHomePage }))
);
const AgentChatPage = React.lazy(() =>
  import("./pages/AgentChatPage.js").then((m) => ({ default: m.AgentChatPage }))
);
const SafetyHomePage = React.lazy(() =>
  import("./pages/SafetyHomePage.js").then((m) => ({ default: m.SafetyHomePage }))
);
const ScamCheckPage = React.lazy(() =>
  import("./pages/ScamCheckPage.js").then((m) => ({ default: m.ScamCheckPage }))
);
const RoleplayPage = React.lazy(() =>
  import("./pages/RoleplayPage.js").then((m) => ({ default: m.RoleplayPage }))
);
const MemoryListPage = React.lazy(() =>
  import("./pages/MemoryListPage.js").then((m) => ({ default: m.MemoryListPage }))
);
const MemoryInterviewPage = React.lazy(() =>
  import("./pages/MemoryInterviewPage.js").then((m) => ({ default: m.MemoryInterviewPage }))
);
const StoryChapterPage = React.lazy(() =>
  import("./pages/StoryChapterPage.js").then((m) => ({ default: m.StoryChapterPage }))
);
const MedicationsPage = React.lazy(() =>
  import("./pages/MedicationsPage.js").then((m) => ({ default: m.MedicationsPage }))
);
const FamilyDashboardPage = React.lazy(() =>
  import("./pages/FamilyDashboardPage.js").then((m) => ({ default: m.FamilyDashboardPage }))
);
const HealthProfilePage = React.lazy(() =>
  import("./pages/HealthProfilePage.js").then((m) => ({ default: m.HealthProfilePage }))
);
const FamilyCarePage = React.lazy(() =>
  import("./pages/FamilyCarePage.js").then((m) => ({ default: m.FamilyCarePage }))
);
const AgentTracePage = React.lazy(() =>
  import("./pages/AgentTracePage.js").then((m) => ({ default: m.AgentTracePage }))
);
const SettingsPage = React.lazy(() =>
  import("./pages/SettingsPage.js").then((m) => ({ default: m.SettingsPage }))
);

function GlobalDock() {
  return <A11yDock />;
}

function SessionExpiryNotice() {
  const toast = useToast();
  React.useEffect(() => {
    const onUnauthorized = () => {
      toast.push({ kind: "danger", title: "登录已过期", detail: "请重新登录后继续使用" });
    };
    window.addEventListener("yl:unauthorized", onUnauthorized);
    return () => window.removeEventListener("yl:unauthorized", onUnauthorized);
  }, [toast]);
  return null;
}

function PageFallback() {
  return <div className="yl-loading" role="status">正在打开…</div>;
}

export function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ErrorBoundary>
        <A11yProvider>
          <AuthProvider>
            <ToastProvider>
              <RealtimeProvider>
                <React.Suspense fallback={<PageFallback />}>
                  <Routes>
                    <Route path="/" element={<RoleSelectPage />} />
                    <Route path="/login/family" element={<FamilyLoginPage />} />
                    <Route path="/login/elder" element={<ElderJoinPage />} />
                    <Route path="/smart-companion" element={<SmartCompanionPage />} />

                    <Route
                      path="/elder"
                      element={
                        <RequireRole role="elder">
                          <ElderLayout />
                        </RequireRole>
                      }
                    >
                      <Route index element={<KioskPage />} />
                      <Route path="today" element={<ElderHomePage />} />
                      <Route path="chat" element={<AgentChatPage />} />
                      <Route path="diet" element={<DietPage />} />
                      <Route path="story" element={<MemoryListPage />} />
                      <Route path="story/new" element={<MemoryInterviewPage />} />
                      <Route path="story/:id" element={<StoryChapterPage />} />
                      <Route path="meds" element={<MedicationsPage />} />
                      <Route path="safety" element={<SafetyHomePage />} />
                      <Route path="safety/scam" element={<ScamCheckPage />} />
                      <Route path="safety/help" element={<HelpHomePage />} />
                      <Route path="safety/roleplay" element={<RoleplayPage />} />
                      <Route path="settings" element={<SettingsPage />} />
                      <Route path="trace/:id" element={<AgentTracePage />} />
                    </Route>

                    <Route
                      path="/family"
                      element={
                        <RequireRole role="family">
                          <FamilyLayout />
                        </RequireRole>
                      }
                    >
                      <Route index element={<FamilyDashboardPage />} />
                      <Route path="care" element={<FamilyCarePage />} />
                      <Route path="profile" element={<HealthProfilePage />} />
                      <Route path="elders/new" element={<AddElderPage />} />
                      <Route path="invite" element={<FamilyInvitePage />} />
                      <Route path="settings" element={<SettingsPage />} />
                      <Route path="trace/:id" element={<AgentTracePage />} />
                    </Route>

                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </React.Suspense>
                <GlobalDock />
                <SessionExpiryNotice />
              </RealtimeProvider>
            </ToastProvider>
          </AuthProvider>
        </A11yProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
