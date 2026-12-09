import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAdminAuth } from '../contexts/AdminAuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { SupabaseConfigAlert } from '../components/common/SupabaseConfigAlert';

export function AdminLogin() {
  const navigate = useNavigate();
  const { isAuthorizedAdmin, signIn, sendPasswordReset } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthorizedAdmin) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);

    if (!email.trim() || !password) {
      setError('Enter both administrator email and password.');
      return;
    }

    setSubmitting(true);
    const { error: authErr } = await signIn(email.trim(), password);
    setSubmitting(false);

    if (authErr) {
      setError(authErr);
      return;
    }

    navigate('/admin/dashboard', { replace: true });
  };

  const handleReset = async () => {
    setError(null);
    setResetMessage(null);
    if (!email.trim()) {
      setError('Enter your administrator email above to send a password reset link.');
      return;
    }
    const { error: resetErr } = await sendPasswordReset(email.trim());
    if (resetErr) {
      setError(resetErr);
    } else {
      setResetMessage(`Password reset link sent to ${email.trim()}.`);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-warm-ivory text-deep-teal">
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-4 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-crisp-card border border-deep-teal-border text-deep-teal font-label text-label-md hover:bg-surface-tint"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Assessment</span>
        </Link>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 gap-6">
        <div className="w-full max-w-md">
          <SupabaseConfigAlert />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
          className="w-full max-w-md bg-crisp-card border border-deep-teal-border rounded-xl p-6 sm:p-8 shadow-sm flex flex-col gap-6"
        >
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-md bg-deep-teal text-on-deep-teal flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                admin_panel_settings
              </span>
            </span>
            <div className="flex flex-col">
              <h1 className="font-headline text-headline-md text-deep-teal">Admin Portal</h1>
              <span className="font-body text-body-md text-deep-teal-muted">
                Enter administrator credentials to manage the student roster.
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
            <label className="flex flex-col gap-2 w-full">
              <span className="font-label text-label-md text-deep-teal">Administrator Email</span>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-title-lg text-deep-teal-muted absolute left-3.5 pointer-events-none"
                >
                  mail
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="admin@hindustanuniv.ac.in"
                  autoFocus
                  className="w-full pl-11 pr-4 py-3.5 rounded-md bg-warm-ivory/60 border border-deep-teal-border text-deep-teal font-mono text-mono-md placeholder:text-deep-teal-muted/70 focus:bg-crisp-card focus:border-deep-teal focus:ring-2 focus:ring-deep-teal/20 focus:outline-none"
                />
              </div>
            </label>

            <label className="flex flex-col gap-2 w-full">
              <span className="font-label text-label-md text-deep-teal">Admin Password</span>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-title-lg text-deep-teal-muted absolute left-3.5 pointer-events-none"
                >
                  key
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Enter admin password"
                  className="w-full pl-11 pr-12 py-3.5 rounded-md bg-warm-ivory/60 border border-deep-teal-border text-deep-teal font-mono text-mono-md placeholder:text-deep-teal-muted/70 focus:bg-crisp-card focus:border-deep-teal focus:ring-2 focus:ring-deep-teal/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 p-1.5 rounded-md text-deep-teal-muted hover:text-deep-teal hover:bg-surface-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </label>

            <div className="flex justify-end -mt-2">
              <button
                type="button"
                onClick={() => void handleReset()}
                className="font-label text-label-md text-deep-teal-muted hover:text-deep-teal underline underline-offset-2"
              >
                Forgot password?
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md bg-coral-tint border border-coral-orange p-3 flex items-start gap-2 text-coral-orange"
              >
                <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                  error
                </span>
                <span className="font-label text-label-md">{error}</span>
              </div>
            )}

            {resetMessage && (
              <div
                role="status"
                className="rounded-md bg-success-container text-on-success-container p-3 font-label text-label-md"
              >
                {resetMessage}
              </div>
            )}

            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.985 }}
              type="submit"
              disabled={submitting || !isSupabaseConfigured()}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-md bg-coral-orange text-on-coral-orange font-label text-label-lg hover:opacity-90 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            >
              <span>{submitting ? 'Authenticating...' : 'Unlock Admin Dashboard'}</span>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                arrow_forward
              </span>
            </motion.button>
          </form>
        </motion.div>
      </main>

      <footer className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-5 text-center border-t border-deep-teal-border/60">
        <span className="font-label text-label-md text-deep-teal-muted">
          Protected Cohort Management
        </span>
      </footer>
    </div>
  );
}
