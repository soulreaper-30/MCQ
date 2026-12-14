import { useState } from 'react';
import { format } from 'date-fns';
import { ShieldAlert, Search, ClipboardList } from 'lucide-react';
import type {
  AdminAuditLog,
  ExaminationRegistration,
  ExaminationWithSettings,
  SecurityEvent,
  SecurityEventType,
} from '../../../types/database';

interface SecurityLogsProps {
  selectedExam: ExaminationWithSettings | null;
  registrations: ExaminationRegistration[];
  securityEvents: SecurityEvent[];
  auditLogs: AdminAuditLog[];
}

const EVENT_TYPES: SecurityEventType[] = [
  'TAB_SWITCH',
  'PAGE_HIDDEN',
  'COPY_ATTEMPT',
  'CUT_ATTEMPT',
  'PASTE_ATTEMPT',
  'RESTRICTED_SHORTCUT',
  'FULLSCREEN_EXIT',
  'FOCUS_LOST',
  'NETWORK_DISCONNECTED',
  'NETWORK_RECONNECTED',
  'SESSION_EXPIRED',
  'EXAM_SUBMITTED',
  'EXAM_TERMINATED',
];

export function SecurityLogsModule({
  selectedExam,
  registrations,
  securityEvents,
  auditLogs,
}: SecurityLogsProps) {
  const [tab, setTab] = useState<'security' | 'audit'>('security');
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState<'ALL' | SecurityEventType>('ALL');

  const examEvents = selectedExam
    ? securityEvents.filter((e) => e.examination_id === selectedExam.id)
    : securityEvents;

  const filteredEvents = examEvents.filter((ev) => {
    if (eventFilter !== 'ALL' && ev.event_type !== eventFilter) return false;
    const reg = registrations.find((r) => r.student_id === ev.student_id);
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      ev.event_type.toLowerCase().includes(q) ||
      (reg?.registration_number ?? '').toLowerCase().includes(q) ||
      (reg?.student_name ?? '').toLowerCase().includes(q)
    );
  });

  const filteredAudits = auditLogs.filter((a) => {
    if (selectedExam && a.examination_id && a.examination_id !== selectedExam.id) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return a.action.toLowerCase().includes(q) || a.target_type.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#202124]">Security Activity & Audit Logs</h2>
          <p className="text-sm text-[#5F6368]">
            Immutable server-timestamped security events and administrator audit trails.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('security')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === 'security'
                ? 'bg-[#673AB7] text-white'
                : 'border border-[#DADCE0] bg-white text-[#3C4043]'
            }`}
          >
            <ShieldAlert className="h-4 w-4" /> Security Events ({examEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === 'audit'
                ? 'bg-[#673AB7] text-white'
                : 'border border-[#DADCE0] bg-white text-[#3C4043]'
            }`}
          >
            <ClipboardList className="h-4 w-4" /> Admin Audit ({filteredAudits.length})
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F6368]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by registration number, student, or event..."
            className="fg-touch-target w-full rounded-lg border border-[#DADCE0] bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
        {tab === 'security' && (
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value as 'ALL' | SecurityEventType)}
            className="fg-touch-target rounded-lg border border-[#DADCE0] bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">All Event Categories</option>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
      </div>

      {tab === 'security' ? (
        <div className="overflow-x-auto rounded-xl border border-[#DADCE0] bg-white shadow-xs">
          <table className="min-w-full divide-y divide-[#DADCE0] text-sm">
            <thead className="bg-[#FAF9FC] text-left text-xs font-semibold uppercase text-[#5F6368]">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Event Type</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3">Question ID</th>
                <th className="px-4 py-3">Elapsed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DADCE0]">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#5F6368]">
                    No matching security events found.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => {
                  const reg = registrations.find((r) => r.student_id === ev.student_id);
                  return (
                    <tr key={ev.id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3 text-xs text-[#5F6368] whitespace-nowrap">
                        {format(new Date(ev.server_timestamp), 'yyyy-MM-dd HH:mm:ss')}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#202124]">{reg?.student_name ?? 'Student'}</p>
                        <p className="text-xs font-mono text-[#5F6368]">{reg?.registration_number ?? ev.student_id}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#202124]">
                        {ev.event_type}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            ev.enforcement_outcome === 'TERMINATED'
                              ? 'bg-red-100 text-red-800'
                              : ev.enforcement_outcome === 'BLOCKED'
                              ? 'bg-orange-100 text-orange-800'
                              : ev.enforcement_outcome === 'WARNED'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {ev.enforcement_outcome}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#5F6368]">
                        {ev.question_id ? ev.question_id.slice(0, 8) : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#5F6368]">
                        {ev.elapsed_seconds !== null ? `${ev.elapsed_seconds}s` : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#DADCE0] bg-white shadow-xs">
          <table className="min-w-full divide-y divide-[#DADCE0] text-sm">
            <thead className="bg-[#FAF9FC] text-left text-xs font-semibold uppercase text-[#5F6368]">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DADCE0]">
              {filteredAudits.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[#5F6368]">
                    No audit records found.
                  </td>
                </tr>
              ) : (
                filteredAudits.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3 text-xs text-[#5F6368] whitespace-nowrap">
                      {format(new Date(log.created_at), 'yyyy-MM-dd HH:mm:ss')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#673AB7]">{log.action}</td>
                    <td className="px-4 py-3 text-xs text-[#3C4043]">
                      {log.target_type} ({log.target_id?.slice(0, 8) ?? '—'})
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#5F6368]">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
