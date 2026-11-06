import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { startSessionKeepAlive } from './services/session';
import { useAuthStore } from './store/authStore';
import { OnboardingScreen } from './components/Auth/OnboardingScreen';
import { AlignResultPage } from './components/Align/AlignResultPage';
import { AlignStartPage } from './components/Align/AlignStartPage';
import { CanvasPage } from './components/Canvas/CanvasPage';
import { DashboardPage } from './components/Dashboard/DashboardPage';
import { GuidedCanvasPage } from './components/Guided/GuidedCanvasPage';
import { NextPage } from './components/Dashboard/NextPage';
import { ProtectedRoute, PublicOnlyRoute } from './components/Common/ProtectedRoute';
import { SettingsPage } from './components/Settings/SettingsPage';
import { PricingPage } from './pages/PricingPage';
import { PrivacyPage } from './pages/PrivacyPage';

/** /canvas?go=<section> (an old link to a section of the form) opens the Advanced editor there; plain /canvas is guided. */
function GuidedOrDeepLink() {
  const { search } = useLocation();
  if (new URLSearchParams(search).get('go')) return <Navigate to={`/canvas/advanced${search}`} replace />;
  return <GuidedCanvasPage />;
}

export default function App() {
  // While logged in, activity keeps the session alive; 7 days without activity end it.
  const loggedIn = useAuthStore((s) => !!s.token);
  useEffect(() => (loggedIn ? startSessionKeepAlive() : undefined), [loggedIn]);
  return (
    <Routes>
      <Route path="/" element={<PublicOnlyRoute><OnboardingScreen /></PublicOnlyRoute>} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/next" element={<NextPage />} />
        <Route path="/align" element={<AlignStartPage />} />
        <Route path="/align/:id" element={<AlignResultPage />} />
        {/* The guided Canvas is the main screen (docs/GUIDED_CANVAS_PLAN.md, stage 6). The form is the Advanced editor. */}
        <Route path="/canvas" element={<GuidedOrDeepLink />} />
        <Route path="/canvas/advanced" element={<CanvasPage />} />
        <Route path="/canvas/guided" element={<Navigate to="/canvas" replace />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
