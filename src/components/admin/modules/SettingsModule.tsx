import { Shield, Info, UserCheck } from 'lucide-react';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';

export function SettingsModule() {
  const { profile, sendPasswordReset } = useAdminAuth();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-lg font-bold text-[#202124]">Application Settings & Security Disclosures</h2>
        <p className="text-sm text-[#5F6368]">
          Administrator account details, authorization model, and documented browser monitoring boundaries.
        </p>
      </div>

      {/* Admin Profile Card */}
      <div className="rounded-xl border border-[#DADCE0] bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <UserCheck className="h-5 w-5 text-[#673AB7]" />
          <h3 className="text-sm font-bold text-[#202124]">Authenticated Administrator Profile</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="text-xs text-[#5F6368]">Full Name</p>
            <p className="font-semibold text-[#202124]">{profile?.full_name || 'Administrator'}</p>
          </div>
          <div>
            <p className="text-xs text-[#5F6368]">Email</p>
            <p className="font-semibold text-[#202124]">{profile?.email}</p>
          </div>
          <div>
            <p className="text-xs text-[#5F6368]">Role</p>
            <span className="inline-flex rounded-full bg-[#F0EBF8] px-2.5 py-0.5 text-xs font-semibold text-[#673AB7] uppercase">
              {profile?.role}
            </span>
          </div>
        </div>
        <div>
          <button
            type="button"
            onClick={() => profile?.email && sendPasswordReset(profile.email)}
            className="rounded-lg border border-[#DADCE0] px-3.5 py-2 text-xs font-semibold text-[#3C4043] hover:bg-gray-50"
          >
            Send Password Reset Email
          </button>
        </div>
      </div>

      {/* Documented Security Boundaries */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 space-y-3">
        <div className="flex items-center gap-2 text-amber-900">
          <Info className="h-5 w-5 shrink-0" />
          <h3 className="text-sm font-bold">Documented Web Browser Monitoring Capabilities & Limitations</h3>
        </div>
        <p className="text-xs text-amber-900 leading-relaxed">
          FormGuard runs in standard Android Chrome, iPhone Safari, and desktop web browsers without requiring a native
          application. Per browser security sandboxes, the following limitations are transparently documented:
        </p>
        <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
          <li>
            <strong>Reliably Detected:</strong> Tab switching / backgrounding (<code className="font-mono">visibilitychange</code>{' '}
            hidden), <code className="font-mono">copy</code> and <code className="font-mono">cut</code> events,{' '}
            <code className="font-mono">paste</code> events, <code className="font-mono">fullscreenchange</code> exits,
            online/offline transitions, and best-effort keyboard shortcut blocks.
          </li>
          <li>
            <strong>Cannot Be Reliably Detected by Any Standard Web App:</strong> Browser menu Find-in-Page, AI browser
            side panels (e.g., Monica), third-party browser extensions reading DOM, OS-level screenshots or OCR, a second
            physical device, or another person in the room.
          </li>
          <li>
            <strong>Offline Termination:</strong> If a student loses internet connectivity, termination evidence is queued
            locally and reconciled with the backend upon reconnection; guaranteed instantaneous server termination is not
            claimed while the device is offline.
          </li>
        </ul>
      </div>

      <div className="rounded-xl border border-[#DADCE0] bg-white p-5 shadow-xs space-y-2">
        <div className="flex items-center gap-2 text-[#202124]">
          <Shield className="h-4 w-4 text-[#673AB7]" />
          <h3 className="text-sm font-bold">Backend Authorization & RLS</h3>
        </div>
        <p className="text-xs text-[#5F6368] leading-relaxed">
          All 14 PostgreSQL tables are protected with Supabase Row Level Security (RLS). Question answer keys (
          <code className="font-mono">question_options.is_correct</code>) are restricted strictly to authenticated
          administrators and Edge Functions using the server-side service role.
        </p>
      </div>
    </div>
  );
}
