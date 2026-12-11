import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { ProtectedRoute } from './components/ProtectedRoute';
import { t } from './i18n/translator';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { WorldsPage } from './pages/WorldsPage';
import { useSession } from './session/SessionProvider';

// Phaser весит много: грузим карту только при входе в мир.
const WorldPage = lazy(async () => {
  const module = await import('./pages/WorldPage');
  return { default: module.WorldPage };
});

function HomeRedirect() {
  const { status } = useSession();
  return <Navigate to={status === 'authenticated' ? '/worlds' : '/login'} replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <Suspense
        fallback={
          <main className="flex min-h-dvh items-center justify-center text-sm text-[var(--hr-muted)]">
            {t('common.loading')}
          </main>
        }
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/worlds" element={<WorldsPage />} />
            <Route path="/world/:worldId" element={<WorldPage />} />
          </Route>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
