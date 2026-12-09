import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdminAuthProvider } from '../contexts/AdminAuthContext';
import { AdminProtectedRoute } from '../components/admin/AdminProtectedRoute';
import { StartWindow } from '../pages/StartWindow';
import { AdminLogin } from '../pages/AdminLogin';

describe('Five-screen portal routing and security guards', () => {
  it('redirects unauthenticated users away from protected /admin/dashboard', async () => {
    render(
      <AdminAuthProvider>
        <MemoryRouter initialEntries={['/admin/dashboard']}>
          <Routes>
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route
              path="/admin/dashboard"
              element={
                <AdminProtectedRoute>
                  <div>Protected Admin Dashboard</div>
                </AdminProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AdminAuthProvider>,
    );

    expect(screen.queryByText('Protected Admin Dashboard')).not.toBeInTheDocument();
    expect(await screen.findByText('Admin Portal')).toBeInTheDocument();
    expect(screen.getByText('Unlock Admin Dashboard')).toBeInTheDocument();
  });

  it('renders reference StartWindow with ML Foundations Assessment details and Student entry form', () => {
    render(
      <MemoryRouter>
        <StartWindow />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: /Machine Learning Foundations Assessment/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('10 Questions')).toBeInTheDocument();
    expect(screen.getByText('60 Seconds Per Question')).toBeInTheDocument();
    expect(screen.getByText('10 Minutes Total Duration')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter your full name')).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('24cu0390001@student.hindustanuniv.ac.in'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start Assessment/i })).toBeDisabled();
  });
});
