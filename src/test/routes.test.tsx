import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App';
import { AdminAuthProvider } from '../contexts/AdminAuthContext';
import * as supabaseLib from '../lib/supabase';

describe('Routing & Security Authorization Guards', () => {
  it('redirects unauthenticated visitors away from /admin to /admin/login', async () => {
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminAuthProvider>
          <AppRoutes />
        </AdminAuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Sign In to Admin Portal/i)).toBeInTheDocument();
  });

  it('renders the Landing Page at /', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminAuthProvider>
          <AppRoutes />
        </AdminAuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Enter Your Examination/i)).toBeInTheDocument();
  });
});
