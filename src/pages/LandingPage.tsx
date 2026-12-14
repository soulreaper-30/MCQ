import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, ArrowRight, Lock, UserCheck, FileSpreadsheet, Smartphone } from 'lucide-react';

export function LandingPage() {
  const [examInput, setExamInput] = useState('');
  const navigate = useNavigate();

  const handleJoinExam = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = examInput.trim();
    if (!cleaned) return;
    // Support pasting either a full URL or just the examId / share code
    const match = cleaned.match(/\/exam\/([^/?#]+)/i);
    const targetId = match ? match[1] : cleaned;
    navigate(`/exam/${encodeURIComponent(targetId)}`);
  };

  return (
    <div className="min-h-screen bg-[#F0EBF8] flex flex-col justify-between px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#673AB7] text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold text-[#202124]">FormGuard</span>
              <p className="text-xs text-[#5F6368]">Secure Online MCQ Examination Platform</p>
            </div>
          </div>
          <Link
            to="/admin"
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-lg border border-[#DADCE0] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#3C4043] hover:bg-gray-50 shadow-xs"
          >
            <Lock className="h-3.5 w-3.5 text-[#673AB7]" /> Admin Portal
          </Link>
        </header>

        <div className="fg-form-card fg-form-header-accent p-6 sm:p-8 space-y-5">
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#202124]">
              Enter Your Examination
            </h1>
            <p className="text-sm text-[#5F6368] leading-relaxed">
              Paste the shareable examination link or enter the examination code provided by your instructor to enter the
              verification and waiting room workflow.
            </p>
          </div>

          <form onSubmit={handleJoinExam} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={examInput}
              onChange={(e) => setExamInput(e.target.value)}
              placeholder="Paste exam link or enter examination ID / code"
              className="fg-touch-target flex-1 rounded-lg border border-[#DADCE0] bg-white px-4 py-2.5 text-sm text-[#202124] focus:border-[#673AB7] focus:outline-none focus:ring-2 focus:ring-[#673AB7]/20"
            />
            <button
              type="submit"
              className="fg-touch-target inline-flex items-center justify-center gap-2 rounded-lg bg-[#673AB7] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#512DA8]"
            >
              <span>Open Exam</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="fg-form-card p-5 space-y-2">
            <UserCheck className="h-5 w-5 text-[#673AB7]" />
            <h2 className="text-sm font-bold text-[#202124]">Admin Admission Control</h2>
            <p className="text-xs text-[#5F6368] leading-relaxed">
              Students verify their identity and enter a live Realtime waiting room until explicitly admitted.
            </p>
          </div>
          <div className="fg-form-card p-5 space-y-2">
            <Smartphone className="h-5 w-5 text-[#673AB7]" />
            <h2 className="text-sm font-bold text-[#202124]">Mobile-First Google Forms UX</h2>
            <p className="text-xs text-[#5F6368] leading-relaxed">
              Clean card-based MCQs optimized for Android Chrome and iPhone Safari with offline answer sync.
            </p>
          </div>
          <div className="fg-form-card p-5 space-y-2">
            <FileSpreadsheet className="h-5 w-5 text-[#673AB7]" />
            <h2 className="text-sm font-bold text-[#202124]">6-Sheet Excel Analytics</h2>
            <p className="text-xs text-[#5F6368] leading-relaxed">
              Server-side scoring, professor mark adjustments, security audit logs, and one-click XLSX reports.
            </p>
          </div>
        </div>
      </div>

      <footer className="mt-10 text-center text-xs text-[#5F6368]">
        FormGuard Examination Platform · Secured with Supabase RLS & Edge Functions
      </footer>
    </div>
  );
}
