import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

export function AdminProtectedRoute({ children }: { children: ReactNode }) {
  const { isLoading, isAuthorizedAdmin } = useAdminAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F5FA]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 rounded-full border-3 border-[#673AB7] border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-[#5F6368]">Verifying administrator session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}
