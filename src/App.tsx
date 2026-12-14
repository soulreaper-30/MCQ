import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminProtectedRoute } from './components/admin/AdminProtectedRoute';
import { AdminAuthProvider } from './contexts/AdminAuthContext';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminLogin } from './pages/AdminLogin';
import { LandingPage } from './pages/LandingPage';
import { StudentPortal } from './pages/StudentPortal';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/exam/:examId" element={<StudentPortal />} />
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        path="/admin"
        element={
          <AdminProtectedRoute>
            <AdminDashboard />
          </AdminProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <AppRoutes />
      </AdminAuthProvider>
    </BrowserRouter>
  );
}
