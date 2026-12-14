import { useState } from 'react';
import {
  LayoutDashboard,
  FileText,
  ListChecks,
  Users,
  UserCheck,
  Activity,
  ShieldAlert,
  Award,
  FileSpreadsheet,
  Settings,
  LogOut,
  RefreshCw,
  Menu,
  X,
  ShieldCheck,
} from 'lucide-react';
import { useAdminAuth } from '../contexts/AdminAuthContext';
import { useAdminExamData } from '../hooks/useAdminExamData';
import { exportFullExamReportXlsx } from '../lib/excelExport';
import { AdminOverviewModule, type AdminModuleKey } from '../components/admin/modules/AdminOverviewModule';
import { ExamManagementModule } from '../components/admin/modules/ExamManagementModule';
import { QuestionBankModule } from '../components/admin/modules/QuestionBankModule';
import { StudentManagementModule } from '../components/admin/modules/StudentManagementModule';
import { AdmissionControlModule } from '../components/admin/modules/AdmissionControlModule';
import { LiveMonitoringModule } from '../components/admin/modules/LiveMonitoringModule';
import { SecurityLogsModule } from '../components/admin/modules/SecurityLogsModule';
import { ResultsEvaluationModule } from '../components/admin/modules/ResultsEvaluationModule';
import { ExcelExportModule } from '../components/admin/modules/ExcelExportModule';
import { SettingsModule } from '../components/admin/modules/SettingsModule';

const NAV_ITEMS: Array<{ key: AdminModuleKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'examinations', label: 'Examinations', icon: FileText },
  { key: 'questions', label: 'Question Bank', icon: ListChecks },
  { key: 'students', label: 'Students', icon: Users },
  { key: 'admission', label: 'Admission Control', icon: UserCheck },
  { key: 'monitoring', label: 'Live Monitoring', icon: Activity },
  { key: 'security', label: 'Security Logs', icon: ShieldAlert },
  { key: 'results', label: 'Results & Evaluation', icon: Award },
  { key: 'export', label: 'Excel Export Centre', icon: FileSpreadsheet },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export function AdminDashboard() {
  const { profile, user, signOut } = useAdminAuth();
  const {
    examinations,
    selectedExamId,
    setSelectedExamId,
    selectedExam,
    sections,
    questions,
    registrations,
    attempts,
    responses,
    securityEvents,
    results,
    auditLogs,
    isLoading,
    error,
    refreshAll,
  } = useAdminExamData();

  const [activeModule, setActiveModule] = useState<AdminModuleKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    await refreshAll();
    setSyncing(false);
  };

  const handleQuickExport = () => {
    if (!selectedExam) {
      setActiveModule('export');
      return;
    }
    exportFullExamReportXlsx({
      examination: selectedExam,
      passPercentage: Number(selectedExam.examination_settings?.pass_percentage ?? 40),
      registrations: registrations.filter((r) => r.examination_id === selectedExam.id),
      attempts: attempts.filter((a) => a.examination_id === selectedExam.id),
      results: results.filter((r) => r.examination_id === selectedExam.id),
      questions,
      responses,
      securityEvents: securityEvents.filter((s) => s.examination_id === selectedExam.id),
    });
  };

  const waitingBadgeCount = selectedExam
    ? registrations.filter((r) => r.examination_id === selectedExam.id && r.admission_status === 'WAITING').length
    : registrations.filter((r) => r.admission_status === 'WAITING').length;

  return (
    <div className="min-h-screen bg-[#F6F5FA] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#DADCE0]">
        <div className="flex items-center gap-2.5 px-5 py-4 border-b border-[#DADCE0]">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#673AB7] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#202124]">FormGuard</p>
            <p className="text-[11px] text-[#5F6368]">Admin Portal</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveModule(item.key)}
                className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#F0EBF8] text-[#673AB7] font-semibold'
                    : 'text-[#3C4043] hover:bg-gray-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </span>
                {item.key === 'admission' && waitingBadgeCount > 0 && (
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                    {waitingBadgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#DADCE0] p-4 space-y-2">
          <div className="text-xs">
            <p className="font-semibold text-[#202124] truncate">{profile?.full_name || profile?.email}</p>
            <p className="text-[#5F6368] uppercase text-[10px]">{profile?.role}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#DADCE0] px-3 py-2 text-xs font-semibold text-[#3C4043] hover:bg-gray-50"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between bg-white border-b border-[#DADCE0] px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-2 rounded-lg text-[#3C4043] hover:bg-gray-100"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-bold text-[#202124] text-sm">FormGuard Admin</span>
        </div>
        <button
          type="button"
          onClick={handleSync}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DADCE0] px-2.5 py-1.5 text-xs font-semibold text-[#3C4043]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} /> Sync
        </button>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[80vw] bg-white h-full flex flex-col p-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#DADCE0]">
              <span className="font-bold text-[#202124]">FormGuard Menu</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium ${
                      activeModule === item.key ? 'bg-[#F0EBF8] text-[#673AB7] font-semibold' : 'text-[#3C4043]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.key === 'admission' && waitingBadgeCount > 0 && (
                      <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                        {waitingBadgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={signOut}
              className="flex items-center justify-center gap-2 rounded-lg border border-[#DADCE0] px-3 py-2.5 text-xs font-semibold text-[#3C4043]"
            >
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 min-w-0">
        <div className="border-b border-[#DADCE0] bg-white px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <label htmlFor="active-exam-select" className="text-xs font-semibold uppercase tracking-wide text-[#5F6368] shrink-0">
              Active Exam:
            </label>
            <select
              id="active-exam-select"
              value={selectedExamId ?? ''}
              onChange={(e) => setSelectedExamId(e.target.value || null)}
              className="fg-touch-target max-w-xs sm:max-w-sm truncate rounded-lg border border-[#DADCE0] bg-[#FAF9FC] px-3 py-1.5 text-sm font-medium text-[#202124]"
            >
              {examinations.length === 0 ? (
                <option value="">No examinations yet</option>
              ) : (
                examinations.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.status})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="hidden lg:flex items-center gap-2">
            <button
              type="button"
              onClick={handleSync}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DADCE0] bg-white px-3 py-1.5 text-xs font-semibold text-[#3C4043] hover:bg-gray-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sync Live Data</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 max-w-7xl mx-auto">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
          )}

          {isLoading ? (
            <div className="py-20 text-center text-sm text-[#5F6368]">Loading FormGuard database records...</div>
          ) : (
            <>
              {activeModule === 'dashboard' && (
                <AdminOverviewModule
                  examinations={examinations}
                  registrations={registrations}
                  attempts={attempts}
                  results={results}
                  securityEvents={securityEvents}
                  onNavigateModule={setActiveModule}
                  onQuickExport={handleQuickExport}
                />
              )}
              {activeModule === 'examinations' && (
                <ExamManagementModule
                  examinations={examinations}
                  selectedExamId={selectedExamId}
                  onSelectExam={setSelectedExamId}
                  onRefresh={refreshAll}
                  adminUserId={user?.id ?? ''}
                />
              )}
              {activeModule === 'questions' && (
                <QuestionBankModule
                  selectedExam={selectedExam}
                  sections={sections}
                  questions={questions}
                  onRefresh={refreshAll}
                  adminUserId={user?.id ?? ''}
                />
              )}
              {activeModule === 'students' && (
                <StudentManagementModule
                  selectedExam={selectedExam}
                  registrations={registrations}
                  attempts={attempts}
                  onRefresh={refreshAll}
                />
              )}
              {activeModule === 'admission' && (
                <AdmissionControlModule
                  selectedExam={selectedExam}
                  registrations={registrations}
                  attempts={attempts}
                  onRefresh={refreshAll}
                />
              )}
              {activeModule === 'monitoring' && (
                <LiveMonitoringModule
                  selectedExam={selectedExam}
                  registrations={registrations}
                  attempts={attempts}
                  questions={questions}
                  responses={responses}
                  securityEvents={securityEvents}
                  onRefresh={refreshAll}
                />
              )}
              {activeModule === 'security' && (
                <SecurityLogsModule
                  selectedExam={selectedExam}
                  registrations={registrations}
                  securityEvents={securityEvents}
                  auditLogs={auditLogs}
                />
              )}
              {activeModule === 'results' && (
                <ResultsEvaluationModule
                  selectedExam={selectedExam}
                  registrations={registrations}
                  attempts={attempts}
                  results={results}
                  questions={questions}
                  responses={responses}
                  securityEvents={securityEvents}
                  onRefresh={refreshAll}
                />
              )}
              {activeModule === 'export' && (
                <ExcelExportModule
                  selectedExam={selectedExam}
                  registrations={registrations}
                  attempts={attempts}
                  results={results}
                  questions={questions}
                  responses={responses}
                  securityEvents={securityEvents}
                />
              )}
              {activeModule === 'settings' && <SettingsModule />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
