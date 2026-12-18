import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCheck,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { teacherApi } from '../../api/teacher.api';
import { useAuth } from '../../auth/AuthContext';
import type { AttendanceStatus } from '../../types/school';
import { todayISO } from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { TableSkeleton } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';

interface RowState {
  status: AttendanceStatus | null;
  remark: string;
}

export function MarkAttendancePage() {
  const { sectionId } = useParams<{ sectionId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const numericSectionId = Number(sectionId || 1);
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [entries, setEntries] = useState<Record<number, RowState>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['teacher-roster', numericSectionId, selectedDate],
    queryFn: () => teacherApi.getSectionRosterForDate(numericSectionId, selectedDate),
  });

  useEffect(() => {
    if (!data) return;
    const initial: Record<number, RowState> = {};
    for (const row of data.students) {
      initial[row.student.id] = {
        status: row.existingStatus,
        remark: row.existingRemark,
      };
    }
    setEntries(initial);
    setIsDirty(false);
  }, [data]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const submitMutation = useMutation({
    mutationFn: teacherApi.submitAttendance,
    onSuccess: (res) => {
      setIsDirty(false);
      queryClient.invalidateQueries({ queryKey: ['teacher-roster', numericSectionId, selectedDate] });
      queryClient.invalidateQueries({ queryKey: ['teacher-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      toast.success(`Attendance saved for ${res.savedCount} students.`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err)),
  });

  const counts = useMemo(() => {
    if (!data) {
      return { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0, total: 0 };
    }
    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    let unmarked = 0;

    for (const row of data.students) {
      const st = entries[row.student.id]?.status ?? null;
      if (st === 'present') present += 1;
      else if (st === 'absent') absent += 1;
      else if (st === 'late') late += 1;
      else if (st === 'excused') excused += 1;
      else unmarked += 1;
    }

    return {
      present,
      absent,
      late,
      excused,
      unmarked,
      total: data.students.length,
    };
  }, [data, entries]);

  const setRowStatus = (studentId: number, status: AttendanceStatus) => {
    if (data?.isLocked) return;
    setEntries((prev) => ({
      ...prev,
      [studentId]: {
        status,
        remark: prev[studentId]?.remark || '',
      },
    }));
    setIsDirty(true);
  };

  const setRowRemark = (studentId: number, remark: string) => {
    if (data?.isLocked) return;
    setEntries((prev) => ({
      ...prev,
      [studentId]: {
        status: prev[studentId]?.status ?? null,
        remark,
      },
    }));
    setIsDirty(true);
  };

  const handleMarkAllPresent = () => {
    if (!data || data.isLocked) return;
    setEntries((prev) => {
      const next: Record<number, RowState> = { ...prev };
      for (const row of data.students) {
        const current = next[row.student.id];
        if (row.hasApprovedLeave && current?.status === 'excused') continue;
        next[row.student.id] = {
          status: 'present',
          remark: current?.remark || '',
        };
      }
      return next;
    });
    setIsDirty(true);
  };

  const handleBack = () => {
    if (isDirty) {
      setConfirmLeaveOpen(true);
    } else {
      navigate('/teacher/dashboard');
    }
  };

  const handleSubmit = () => {
    if (!data || !user) return;
    if (counts.unmarked > 0) {
      toast.error(`Please mark all students before submitting (${counts.unmarked} unmarked).`);
      return;
    }
    submitMutation.mutate({
      sectionId: data.section.id,
      date: selectedDate,
      markedBy: user.id,
      entries: data.students.map((row) => ({
        studentId: row.student.id,
        status: entries[row.student.id]!.status!,
        remark: entries[row.student.id]?.remark || '',
      })),
    });
  };

  if (isLoading) {
    return <TableSkeleton rows={8} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load section roster.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify your teacher permissions or server connection and retry.')}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/teacher/dashboard')}>
            Back
          </Button>
          <Button size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="h-9 w-9 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-surface)] text-[var(--app-text-primary)] inline-flex items-center justify-center hover:bg-[var(--app-bg-hover)] cursor-pointer"
            aria-label="Back to teacher dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
              {data.classInfo.name} · Section {data.section.name}
            </h2>
            <p className="text-xs text-[var(--app-text-muted)]">
              {data.section.roomNumber} · {counts.total} enrolled students
              {data.isAlreadySubmitted ? ' · Previously submitted (editing)' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="attendance-date" className="text-xs font-medium text-[var(--app-text-muted)]">
            Date:
          </label>
          <input
            id="attendance-date"
            type="date"
            max={todayISO()}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[var(--app-bg-surface)] border border-[var(--app-border)] text-xs font-mono text-[var(--app-text-primary)]"
          />
        </div>
      </div>

      {/* Policy Lock Notice */}
      {data.isLocked && (
        <div className="bg-amber-500/12 border border-amber-500/35 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0 text-amber-500" />
          <span>
            Read-only mode: Attendance records older than 7 days or set in the future are locked by school policy.
          </span>
        </div>
      )}

      {/* Sticky Top Summary Bar */}
      <div className="sticky top-16 z-20 bg-[var(--app-bg-surface)]/95 backdrop-blur-md border border-[var(--app-border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
          <span className="font-semibold text-emerald-600 dark:text-emerald-400">Present: {counts.present}</span>
          <span className="text-[var(--app-border-strong)]" aria-hidden="true">|</span>
          <span className="font-semibold text-rose-600 dark:text-rose-400">Absent: {counts.absent}</span>
          <span className="text-[var(--app-border-strong)]" aria-hidden="true">|</span>
          <span className="font-semibold text-amber-600 dark:text-amber-400">Late: {counts.late}</span>
          {counts.excused > 0 && (
            <>
              <span className="text-[var(--app-border-strong)]" aria-hidden="true">|</span>
              <span className="font-semibold text-sky-600 dark:text-sky-400">Excused: {counts.excused}</span>
            </>
          )}
          <span className="text-[var(--app-border-strong)]" aria-hidden="true">|</span>
          <span className="text-[var(--app-text-muted)]">Total: {counts.total}</span>
          {counts.unmarked > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300 font-sans font-medium">
              <AlertTriangle className="h-3.5 w-3.5" />
              {counts.unmarked} unmarked
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            disabled={data.isLocked}
            onClick={handleMarkAllPresent}
          >
            <CheckCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Mark All Present</span>
          </Button>
          <Button
            size="sm"
            disabled={data.isLocked || counts.unmarked > 0}
            isLoading={submitMutation.isPending}
            onClick={handleSubmit}
          >
            {data.isAlreadySubmitted ? 'Update Attendance' : 'Submit Attendance'}
          </Button>
        </div>
      </div>

      {/* Student Roster List */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl divide-y divide-[var(--app-divider)] shadow-sm">
        {data.students.map((row) => {
          const entry = entries[row.student.id] || { status: null, remark: '' };
          const initials = row.student.name
            .split(' ')
            .map((p) => p[0])
            .slice(0, 2)
            .join('');

          return (
            <div
              key={row.student.id}
              className={`p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[var(--app-bg-hover)]/50 transition-colors ${
                !entry.status ? 'bg-amber-500/5 border-l-4 border-l-amber-500' : ''
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="font-mono text-xs text-[var(--app-accent)] font-semibold w-16 shrink-0">
                  {row.student.rollNo}
                </span>
                <div className="h-9 w-9 rounded-full bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-xs font-semibold flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--app-text-primary)] truncate">
                    {row.student.name}
                  </p>
                  {row.hasApprovedLeave ? (
                    <p className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 mt-0.5">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Approved leave: {row.leaveReason}</span>
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--app-text-muted)]">
                      Guardian: {row.student.guardianName}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
                <div
                  className="inline-flex items-center p-1 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)]"
                  role="group"
                  aria-label={`Attendance status for ${row.student.name}`}
                >
                  {(
                    [
                      { key: 'present', short: 'P', full: 'Present', active: 'bg-emerald-600 text-white' },
                      { key: 'absent', short: 'A', full: 'Absent', active: 'bg-rose-600 text-white' },
                      { key: 'late', short: 'L', full: 'Late', active: 'bg-amber-500 text-white' },
                      ...(row.hasApprovedLeave || entry.status === 'excused'
                        ? [
                            {
                              key: 'excused' as const,
                              short: 'E',
                              full: 'Excused',
                              active: 'bg-sky-600 text-white',
                            },
                          ]
                        : []),
                    ] as const
                  ).map((opt) => {
                    const isSelected = entry.status === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={data.isLocked}
                        title={opt.full}
                        onClick={() => setRowStatus(row.student.id, opt.key)}
                        className={`h-8 min-w-9 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? opt.active
                            : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)]'
                        }`}
                      >
                        {opt.short}
                      </button>
                    );
                  })}
                </div>

                {/* Remark Input */}
                <input
                  type="text"
                  disabled={data.isLocked}
                  value={entry.remark}
                  onChange={(e) => setRowRemark(row.student.id, e.target.value)}
                  placeholder="Optional remark (e.g. Called parent)"
                  className="h-9 w-full sm:w-56 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Unsaved Changes Modal */}
      <Modal
        open={confirmLeaveOpen}
        onClose={() => setConfirmLeaveOpen(false)}
        title="Unsaved Attendance Changes"
      >
        <p className="text-sm text-[var(--app-text-secondary)]">
          You have marked changes on this classroom roster that haven’t been submitted yet. Discard changes and leave?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmLeaveOpen(false)}>
            Stay & Save
          </Button>
          <Button variant="danger" onClick={() => navigate('/teacher/dashboard')}>
            Discard Changes
          </Button>
        </div>
      </Modal>
    </div>
  );
}
