import {
  FileText,
  Users,
  Clock,
  CheckCircle2,
  ShieldAlert,
  PlayCircle,
  TrendingUp,
  PlusCircle,
  ListChecks,
  UserCheck,
  Activity,
  Award,
  FileSpreadsheet,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import { computeScoreDistribution, computeSecurityViolationChart } from '../../../lib/analytics';
import type {
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationResult,
  ExaminationWithSettings,
  SecurityEvent,
} from '../../../types/database';

export type AdminModuleKey =
  | 'dashboard'
  | 'examinations'
  | 'questions'
  | 'students'
  | 'admission'
  | 'monitoring'
  | 'security'
  | 'results'
  | 'export'
  | 'settings';

interface AdminOverviewProps {
  examinations: ExaminationWithSettings[];
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  results: ExaminationResult[];
  securityEvents: SecurityEvent[];
  onNavigateModule: (module: AdminModuleKey) => void;
  onQuickExport: () => void;
}

const PIE_COLORS = ['#673AB7', '#10B981', '#F59E0B', '#EF4444'];

export function AdminOverviewModule({
  examinations,
  registrations,
  attempts,
  results,
  securityEvents,
  onNavigateModule,
  onQuickExport,
}: AdminOverviewProps) {
  const activeAttempts = attempts.filter((a) => !a.is_reset_archived);

  const totalExaminations = examinations.length;
  const activeExaminations = examinations.filter((e) => ['published', 'active'].includes(e.status)).length;
  const totalRegistered = registrations.length;
  const waitingAdmission = registrations.filter((r) => r.admission_status === 'WAITING').length;
  const admittedCount = registrations.filter((r) => r.admission_status === 'APPROVED').length;
  const currentlyAttempting = activeAttempts.filter((a) => a.status === 'IN_PROGRESS').length;
  const completedExams = activeAttempts.filter((a) => a.status === 'SUBMITTED' || a.status === 'AUTO_SUBMITTED').length;
  const terminatedAttempts = activeAttempts.filter((a) => a.status === 'TERMINATED').length;

  const avgScore =
    results.length > 0
      ? results.reduce((sum, r) => sum + Number(r.percentage), 0) / results.length
      : 0;

  const participationData = [
    { stage: 'Waiting', count: waitingAdmission },
    { stage: 'Admitted', count: admittedCount },
    { stage: 'Attempting', count: currentlyAttempting },
    { stage: 'Completed', count: completedExams },
    { stage: 'Terminated', count: terminatedAttempts },
  ];

  const completionData = [
    { name: 'Completed', value: completedExams },
    { name: 'Attempting', value: currentlyAttempting },
    { name: 'Waiting', value: waitingAdmission },
    { name: 'Terminated', value: terminatedAttempts },
  ].filter((d) => d.value > 0);

  const scoreDistData = computeScoreDistribution(results);
  const violationsData = computeSecurityViolationChart(securityEvents);

  const kpis = [
    { label: 'Total Examinations', value: totalExaminations, icon: FileText, color: 'text-[#673AB7] bg-[#F0EBF8]' },
    { label: 'Active Examinations', value: activeExaminations, icon: PlayCircle, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'Registered Students', value: totalRegistered, icon: Users, color: 'text-blue-700 bg-blue-50' },
    { label: 'Waiting for Admission', value: waitingAdmission, icon: Clock, color: 'text-amber-700 bg-amber-50' },
    { label: 'Students Admitted', value: admittedCount, icon: UserCheck, color: 'text-indigo-700 bg-indigo-50' },
    { label: 'Currently Attempting', value: currentlyAttempting, icon: Activity, color: 'text-purple-700 bg-purple-50' },
    { label: 'Completed Attempts', value: completedExams, icon: CheckCircle2, color: 'text-teal-700 bg-teal-50' },
    { label: 'Terminated Attempts', value: terminatedAttempts, icon: ShieldAlert, color: 'text-red-700 bg-red-50' },
    { label: 'Average Score (%)', value: `${avgScore.toFixed(1)}%`, icon: TrendingUp, color: 'text-violet-700 bg-violet-50' },
  ];

  const quickActions = [
    { label: 'Create Examination', icon: PlusCircle, onClick: () => onNavigateModule('examinations') },
    { label: 'Manage Questions', icon: ListChecks, onClick: () => onNavigateModule('questions') },
    { label: 'Open Admission Control', icon: UserCheck, onClick: () => onNavigateModule('admission') },
    { label: 'Monitor Examination', icon: Activity, onClick: () => onNavigateModule('monitoring') },
    { label: 'View Results', icon: Award, onClick: () => onNavigateModule('results') },
    { label: 'Export Excel Report', icon: FileSpreadsheet, onClick: onQuickExport },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Actions */}
      <div className="rounded-xl border border-[#DADCE0] bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#5F6368] mb-3">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.label}
                type="button"
                onClick={act.onClick}
                className="fg-touch-target flex items-center gap-2 rounded-lg border border-[#DADCE0] bg-[#FAF9FC] px-3 py-2.5 text-left text-xs font-semibold text-[#202124] hover:border-[#673AB7] hover:bg-[#F0EBF8] transition-colors"
              >
                <Icon className="h-4 w-4 shrink-0 text-[#673AB7]" />
                <span className="leading-tight">{act.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 9 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="rounded-xl border border-[#DADCE0] bg-white p-4 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-[#5F6368]">{kpi.label}</p>
                <p className="mt-1 text-2xl font-bold text-[#202124]">{kpi.value}</p>
              </div>
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${kpi.color}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* 4 Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-[#DADCE0] bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-[#202124] mb-4">Student Participation Funnel</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={participationData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#673AB7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#DADCE0] bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-[#202124] mb-4">Score Distribution (%)</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreDistData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="range" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#DADCE0] bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-[#202124] mb-4">Examination Completion Breakdown</h3>
          {completionData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-[#5F6368]">
              No examination attempts recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={completionData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                    {completionData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#DADCE0] bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-[#202124] mb-4">Security Violations by Event Type</h3>
          {violationsData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-[#5F6368]">
              No security violations recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={violationsData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis dataKey="eventType" type="category" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#EF4444" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
