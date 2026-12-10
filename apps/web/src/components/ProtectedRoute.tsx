import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useSession } from '../session/SessionProvider';

export function ProtectedRoute() {
  const { status } = useSession();
  const location = useLocation();

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
