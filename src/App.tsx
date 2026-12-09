import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminAuthProvider } from './contexts/AdminAuthContext';
import { AdminProtectedRoute } from './components/admin/AdminProtectedRoute';
import { StartWindow } from './pages/StartWindow';
import { ActiveTestWindow } from './pages/ActiveTestWindow';
import { ResultScreen } from './pages/ResultScreen';
import { AdminLogin } from './pages/AdminLogin';
import { AdminDashboard } from './pages/AdminDashboard';

const rawBase = import.meta.env.BASE_URL || '/';
const routerBasename = rawBase === '/' ? '/' : rawBase.replace(/\/+$/, '');

export function App() {
  return (
    <AdminAuthProvider>
      <BrowserRouter basename={routerBasename}>
        <Routes>
          {/* 5 Primary Reference Screens */}
          <Route path="/" element={<StartWindow />} />
          <Route path="/exam" element={<ActiveTestWindow />} />
          <Route path="/exam/:id" element={<ActiveTestWindow />} />
          <Route path="/result" element={<ResultScreen />} />
          <Route path="/result/:id" element={<ResultScreen />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route
            path="/admin/dashboard"
            element={
              <AdminProtectedRoute>
                <AdminDashboard />
              </AdminProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AdminAuthProvider>
  );
}

export default App;
