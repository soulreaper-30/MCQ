import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AdminAuditLog,
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationResult,
  ExaminationWithSettings,
  Question,
  QuestionSection,
  SecurityEvent,
  StudentResponse,
} from '../types/database';

export interface AdminDatasetState {
  examinations: ExaminationWithSettings[];
  selectedExamId: string | null;
  sections: QuestionSection[];
  questions: Question[];
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  responses: StudentResponse[];
  securityEvents: SecurityEvent[];
  results: ExaminationResult[];
  auditLogs: AdminAuditLog[];
  isLoading: boolean;
  error: string | null;
}

export function useAdminExamData() {
  const [examinations, setExaminations] = useState<ExaminationWithSettings[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [sections, setSections] = useState<QuestionSection[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [registrations, setRegistrations] = useState<ExaminationRegistration[]>([]);
  const [attempts, setAttempts] = useState<ExaminationAttempt[]>([]);
  const [responses, setResponses] = useState<StudentResponse[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [results, setResults] = useState<ExaminationResult[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setIsLoading(false);
      return;
    }
    setError(null);
    try {
      const [
        examsRes,
        regsRes,
        attemptsRes,
        eventsRes,
        resultsRes,
        auditsRes,
      ] = await Promise.all([
        supabase
          .from('examinations')
          .select('*, examination_settings(*)')
          .order('created_at', { ascending: false }),
        supabase
          .from('examination_registrations')
          .select('*')
          .order('registered_at', { ascending: false }),
        supabase
          .from('examination_attempts')
          .select('*')
          .order('started_at', { ascending: false }),
        supabase
          .from('security_events')
          .select('*')
          .order('server_timestamp', { ascending: false })
          .limit(500),
        supabase
          .from('examination_results')
          .select('*')
          .order('evaluated_at', { ascending: false }),
        supabase
          .from('admin_audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      if (examsRes.error) throw examsRes.error;
      const examList = (examsRes.data ?? []).map((e) => {
        const rawSettings = (e as unknown as { examination_settings: unknown }).examination_settings;
        const normalizedSettings = Array.isArray(rawSettings) ? rawSettings[0] ?? null : rawSettings ?? null;
        return { ...e, examination_settings: normalizedSettings } as ExaminationWithSettings;
      });
      setExaminations(examList);

      setSelectedExamId((prev) => {
        if (prev && examList.some((x) => x.id === prev)) return prev;
        return examList[0]?.id ?? null;
      });

      setRegistrations((regsRes.data ?? []) as ExaminationRegistration[]);
      setAttempts((attemptsRes.data ?? []) as ExaminationAttempt[]);
      setSecurityEvents((eventsRes.data ?? []) as SecurityEvent[]);
      setResults((resultsRes.data ?? []) as ExaminationResult[]);
      setAuditLogs((auditsRes.data ?? []) as AdminAuditLog[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load examination data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadSelectedExamDetails = useCallback(async (examId: string | null) => {
    if (!examId || !isSupabaseConfigured()) {
      setSections([]);
      setQuestions([]);
      setResponses([]);
      return;
    }

    const [secRes, qRes, respRes] = await Promise.all([
      supabase
        .from('question_sections')
        .select('*')
        .eq('examination_id', examId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('questions')
        .select('*, question_options(*)')
        .eq('examination_id', examId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('student_responses')
        .select('*')
        .eq('examination_id', examId),
    ]);

    setSections((secRes.data ?? []) as QuestionSection[]);
    const sortedQs = ((qRes.data ?? []) as Question[]).map((q) => ({
      ...q,
      question_options: [...(q.question_options ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    }));
    setQuestions(sortedQs);
    setResponses((respRes.data ?? []) as StudentResponse[]);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadSelectedExamDetails(selectedExamId);
  }, [selectedExamId, loadSelectedExamDetails]);

  // Supabase Realtime subscriptions for live monitoring & admission control
  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const channel = supabase
      .channel('formguard-admin-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'examination_registrations' },
        () => {
          loadAll();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'examination_attempts' },
        () => {
          loadAll();
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'security_events' },
        () => {
          loadAll();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'examination_results' },
        () => {
          loadAll();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_responses' },
        () => {
          if (selectedExamId) loadSelectedExamDetails(selectedExamId);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAll, loadSelectedExamDetails, selectedExamId]);

  const refreshAll = useCallback(async () => {
    await loadAll();
    await loadSelectedExamDetails(selectedExamId);
  }, [loadAll, loadSelectedExamDetails, selectedExamId]);

  return {
    examinations,
    selectedExamId,
    setSelectedExamId,
    selectedExam: examinations.find((e) => e.id === selectedExamId) ?? null,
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
  };
}
