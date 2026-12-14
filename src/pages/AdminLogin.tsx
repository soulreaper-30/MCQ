import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldCheck, Lock, Mail, ArrowRight, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAdminAuth } from '../contexts/AdminAuthContext';
import { adminLoginSchema, adminResetPasswordSchema } from '../lib/validation';
import { SupabaseConfigAlert } from '../components/common/SupabaseConfigAlert';

export function AdminLogin() {
  const { isAuthorizedAdmin, isLoading, signIn, sendPasswordReset, authError } = useAdminAuth();
  const location = useLocation();
  const redirectPath = (location.state as { from?: string } | null)?.from ?? '/admin';

  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  if (!isLoading && isAuthorizedAdmin) {
    return <Navigate to={redirectPath} replace />;
  }

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = adminLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid login details');
      return;
    }

    setSubmitting(true);
    const { error } = await signIn(parsed.data.email, parsed.data.password);
    setSubmitting(false);

    if (error) {
      setFormError(error);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetMessage(null);

    const parsed = adminResetPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Enter a valid email');
      return;
    }

    setSubmitting(true);
    const { error } = await sendPasswordReset(parsed.data.email);
    setSubmitting(false);

    if (error) {
      setFormError(error);
    } else {
      setResetMessage('Password reset instructions have been sent to your administrator email.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F0EBF8] flex flex-col justify-center px-4 py-10">
      <SupabaseConfigAlert />

      <div className="mx-auto w-full max-w-md">
        <div className="fg-form-card fg-form-header-accent p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#673AB7] text-white shadow-sm">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#202124]">FormGuard Admin</h1>
              <p className="text-xs text-[#5F6368]">Secure Examination Control Portal</p>
            </div>
          </div>

          {(formError || authError) && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              <span>{formError || authError}</span>
            </div>
          )}

          {resetMessage && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{resetMessage}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="block text-sm font-medium text-[#3C4043] mb-1.5">
                  Administrator Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F6368]" />
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@institution.edu"
                    className="fg-touch-target w-full rounded-lg border border-[#DADCE0] bg-white pl-10 pr-3.5 py-2.5 text-sm text-[#202124] focus:border-[#673AB7] focus:outline-none focus:ring-2 focus:ring-[#673AB7]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-sm font-medium text-[#3C4043] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F6368]" />
                  <input
                    id="admin-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="fg-touch-target w-full rounded-lg border border-[#DADCE0] bg-white pl-10 pr-3.5 py-2.5 text-sm text-[#202124] focus:border-[#673AB7] focus:outline-none focus:ring-2 focus:ring-[#673AB7]/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="fg-touch-target w-full flex items-center justify-center gap-2 rounded-lg bg-[#673AB7] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#512DA8] disabled:opacity-60 transition-colors"
              >
                <span>{submitting ? 'Signing in...' : 'Sign In to Admin Portal'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setResetMessage(null);
                    setMode('reset');
                  }}
                  className="text-[#673AB7] font-medium hover:underline"
                >
                  Forgot password?
                </button>
                <span className="text-[#5F6368]">Role-verified via Supabase Auth</span>
              </div>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <p className="text-sm text-[#5F6368]">
                Enter your administrator email address to receive a password reset link.
              </p>
              <div>
                <label htmlFor="reset-email" className="block text-sm font-medium text-[#3C4043] mb-1.5">
                  Administrator Email
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F6368]" />
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@institution.edu"
                    className="fg-touch-target w-full rounded-lg border border-[#DADCE0] bg-white pl-10 pr-3.5 py-2.5 text-sm text-[#202124] focus:border-[#673AB7] focus:outline-none focus:ring-2 focus:ring-[#673AB7]/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="fg-touch-target w-full rounded-lg bg-[#673AB7] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#512DA8] disabled:opacity-60"
              >
                {submitting ? 'Sending...' : 'Send Reset Link'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setResetMessage(null);
                  setMode('login');
                }}
                className="w-full text-center text-xs font-medium text-[#5F6368] hover:text-[#202124]"
              >
                Back to sign in
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
