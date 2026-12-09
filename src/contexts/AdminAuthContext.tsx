import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

export type AdminRole = 'super_admin' | 'admin' | 'proctor';

interface AdminAuthContextValue {
  user: User | null;
  session: Session | null;
  role: AdminRole | null;
  loading: boolean;
  isAuthorizedAdmin: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>;
  refreshRole: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchAdminRole = useCallback(async (userId: string | undefined): Promise<AdminRole | null> => {
    if (!userId || !isSupabaseConfigured()) return null;
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('admin_roles')
      .select('role, is_active')
      .eq('user_id', userId)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) return null;
    return data.role as AdminRole;
  }, []);

  const refreshRole = useCallback(async () => {
    if (!user) {
      setRole(null);
      return;
    }
    const r = await fetchAdminRole(user.id);
    setRole(r);
  }, [user, fetchAdminRole]);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const currentSession = data.session ?? null;
      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      if (currentSession?.user) {
        const r = await fetchAdminRole(currentSession.user.id);
        if (mounted) setRole(r);
      } else {
        setRole(null);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        const r = await fetchAdminRole(nextSession.user.id);
        if (mounted) setRole(r);
      } else {
        setRole(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [fetchAdminRole]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ error: string | null }> => {
      if (!isSupabaseConfigured()) {
        return { error: 'Supabase is not configured. Check your .env credentials.' };
      }
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { error: error.message };
      if (!data.user) return { error: 'Authentication failed.' };

      const assignedRole = await fetchAdminRole(data.user.id);
      if (!assignedRole) {
        await supabase.auth.signOut();
        setRole(null);
        return {
          error:
            'Your account does not have an active administrator role in admin_roles. Access denied.',
        };
      }
      setRole(assignedRole);
      return { error: null };
    },
    [fetchAdminRole],
  );

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setRole(null);
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<{ error: string | null }> => {
    if (!isSupabaseConfigured()) {
      return { error: 'Supabase is not configured.' };
    }
    const supabase = getSupabaseClient();
    const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${basePath}/admin/login`,
    });
    return { error: error ? error.message : null };
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        session,
        role,
        loading,
        isAuthorizedAdmin: Boolean(user && role),
        signIn,
        signOut,
        sendPasswordReset,
        refreshRole,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
