import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

export function AdminProtectedRoute({ children }: { children: React.ReactNode }) {
  const { loading, isAuthorizedAdmin } = useAdminAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-warm-ivory text-deep-teal font-label text-label-lg">
        Verifying administrator session...
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    return <Navigate to="/admin/login" replace />;
  }

  return <>{children}</>;
}
