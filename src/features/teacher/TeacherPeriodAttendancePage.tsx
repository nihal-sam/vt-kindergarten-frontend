import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  Clock,
  Lock,
  Megaphone,
  Save,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { teacherApi } from '../../api/teacher.api';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import type { AttendanceStatus, ClassPeriod } from '../../types/school';
import { formatDisplayDate } from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';

interface RowState {
  status: AttendanceStatus | null;
  remark: string;
}

const STATUS_OPTIONS: {
  value: AttendanceStatus;
  label: string;
  activeClass: string;
}[] = [
  {
    value: 'present',
    label: 'Present',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  },
  {
    value: 'absent',
    label: 'Absent',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
  },
  {
    value: 'late',
    label: 'Late',
    activeClass: 'bg-amber-500 text-white border-amber-500 shadow-xs',
  },
  {
    value: 'excused',
    label: 'Excused',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-xs',
  },
];

function getTimingBadge(status: ClassPeriod['timingStatus']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'live':
      return {
        label: 'Live Class Now',
        className: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300',
      };
    case 'starting_soon':
      return {
        label: 'Starting Soon',
        className: 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300',
      };
    case 'upcoming':
      return {
        label: 'Upcoming Today',
        className: 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300',
      };
    case 'completed':
      return {
        label: 'Class Completed',
        className: 'bg-[var(--app-bg-subtle)] border-[var(--app-border)] text-[var(--app-text-muted)]',
      };
    case 'scheduled':
      return {
        label: 'Scheduled',
        className: 'bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300',
      };
    default:
      return {
        label: 'Past Date',
        className: 'bg-[var(--app-bg-subtle)] border-[var(--app-border)] text-[var(--app-text-muted)]',
      };
  }
}

export function TeacherPeriodAttendancePage() {
  const { periodId } = useParams<{ periodId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const numericPeriodId = Number(periodId);

  const [entries, setEntries] = useState<Record<number, RowState>>({});

  const {
    data: roster,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['teacher-period-roster', numericPeriodId],
    queryFn: () => teacherApi.getPeriodRoster(numericPeriodId),
    enabled: Number.isFinite(numericPeriodId) && numericPeriodId > 0,
  });

  useEffect(() => {
    if (!roster) return;
    const initial: Record<number, RowState> = {};
    for (const row of roster.students) {
      initial[row.student.id] = {
        status: row.existingStatus,
        remark: row.existingRemark || '',
      };
    }
    setEntries(initial);
  }, [roster]);

  const acknowledgeMutation = useMutation({
    mutationFn: (id: number) => teacherApi.acknowledgeClassPeriod(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teacher-class-periods'] });
      queryClient.invalidateQueries({ queryKey: ['teacher-period-roster', numericPeriodId] });
      queryClient.invalidateQueries({ queryKey: ['layout-teacher-periods'] });
      toast.success('Class period notice marked as read.');
    },
  });

  const submitMutation = useMutation({
    mutationFn: (payload: { studentId: number; status: AttendanceStatus; remark?: string }[]) =>
      teacherApi.submitPeriodAttendance(numericPeriodId, payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['teacher-class-periods'] });
      queryClient.invalidateQueries({ queryKey: ['teacher-period-roster', numericPeriodId] });
      queryClient.invalidateQueries({ queryKey: ['layout-teacher-periods'] });
      queryClient.invalidateQueries({ queryKey: ['parent-period-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['parent-period-updates'] });
      toast.success(
        `Saved Period ${res.period.periodNumber} attendance for ${res.savedCount} students.`
      );
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to save period attendance')),
  });

  const counts = useMemo(() => {
    if (!roster) {
      return { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0, total: 0 };
    }
    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    let unmarked = 0;

    for (const row of roster.students) {
      const st = entries[row.student.id]?.status ?? null;
      if (st === 'present') present += 1;
      else if (st === 'absent') absent += 1;
      else if (st === 'late') late += 1;
      else if (st === 'excused') excused += 1;
      else unmarked += 1;
    }

    return { present, absent, late, excused, unmarked, total: roster.students.length };
  }, [roster, entries]);

  const setRowStatus = (studentId: number, status: AttendanceStatus) => {
    if (roster?.isLocked) return;
    setEntries((prev) => ({
      ...prev,
      [studentId]: {
        status,
        remark: prev[studentId]?.remark || '',
      },
    }));
  };

  const setRowRemark = (studentId: number, remark: string) => {
    if (roster?.isLocked) return;
    setEntries((prev) => ({
      ...prev,
      [studentId]: {
        status: prev[studentId]?.status ?? null,
        remark,
      },
    }));
  };

  const handleMarkAllPresent = () => {
    if (!roster || roster.isLocked) return;
    setEntries((prev) => {
      const next = { ...prev };
      for (const row of roster.students) {
        const cur = next[row.student.id];
        if (row.hasApprovedLeave && cur?.status === 'excused') continue;
        next[row.student.id] = { status: 'present', remark: cur?.remark || '' };
      }
      return next;
    });
  };

  const handleSubmit = () => {
    if (!roster || roster.isLocked) return;
    const unmarkedStudents = roster.students.filter((row) => !entries[row.student.id]?.status);
    if (unmarkedStudents.length > 0) {
      toast.error(
        `Please mark attendance for all students (${unmarkedStudents.length} remaining).`
      );
      return;
    }

    const payload = roster.students.map((row) => ({
      studentId: row.student.id,
      status: entries[row.student.id].status!,
      remark: entries[row.student.id].remark.trim() || undefined,
    }));
    submitMutation.mutate(payload);
  };

  if (isLoading) {
    return <TableSkeleton rows={7} />;
  }

  if (isError || !roster) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center space-y-3">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">
          Unable to load this class period attendance sheet.
        </p>
        <p className="text-xs text-[var(--app-text-muted)]">
          {extractApiErrorMessage(error, 'Verify the period exists and try again.')}
        </p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/teacher/periods')}>
            Back to Class Periods
          </Button>
          <Button size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const { period, classInfo, section } = roster;
  const timing = getTimingBadge(period.timingStatus);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" onClick={() => navigate('/teacher/periods')}>
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Class Periods</span>
        </Button>

        {!roster.isLocked && roster.students.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" size="sm" onClick={handleMarkAllPresent}>
              <CheckCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Mark All Present</span>
            </Button>
            <Button
              size="sm"
              isLoading={submitMutation.isPending}
              onClick={handleSubmit}
            >
              <Save className="h-4 w-4" />
              <span>Save Period Attendance</span>
            </Button>
          </div>
        )}
      </div>

      {/* Period & Standard Header Card */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-[var(--app-accent-soft)] text-[var(--app-accent)] border border-[var(--app-accent)]/30">
                Period {period.periodNumber}
              </span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${timing.className}`}
              >
                {timing.label}
              </span>
              {period.isAttendanceSubmitted && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Saved
                </span>
              )}
            </div>

            <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)]">
              {classInfo.name} · Section {section.name} — {period.subjectName}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--app-text-muted)] mt-1">
              <span className="font-mono inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {period.startTime} – {period.endTime}
              </span>
              <span>·</span>
              <span>Date: {formatDisplayDate(period.scheduleDate)}</span>
              <span>·</span>
              <span>Room: {section.roomNumber}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                {counts.total} Students
              </span>
            </div>
          </div>

          {roster.isLocked && (
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs font-medium text-amber-700 dark:text-amber-300">
              <Lock className="h-4 w-4" />
              <span>Attendance locked for this date (7-day policy / future date)</span>
            </div>
          )}
        </div>

        {period.announcementNote && (
          <div className="p-3.5 rounded-xl bg-[var(--app-bg-inset)] border border-[var(--app-border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-[var(--app-text-secondary)]">
              <Megaphone className="h-4 w-4 text-[var(--app-accent)] shrink-0 mt-0.5" />
              <p className="leading-relaxed">{period.announcementNote}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              isLoading={acknowledgeMutation.isPending}
              onClick={() => acknowledgeMutation.mutate(period.id)}
            >
              Mark Notice Read
            </Button>
          </div>
        )}

        {/* Live Attendance Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
          <div className="rounded-xl p-3 bg-emerald-500/10 border border-emerald-500/25">
            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Present</p>
            <p className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
              {counts.present}
            </p>
          </div>
          <div className="rounded-xl p-3 bg-rose-500/10 border border-rose-500/25">
            <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">Absent</p>
            <p className="font-mono text-xl font-bold text-rose-700 dark:text-rose-300 mt-0.5">
              {counts.absent}
            </p>
          </div>
          <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/25">
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">Late</p>
            <p className="font-mono text-xl font-bold text-amber-700 dark:text-amber-300 mt-0.5">
              {counts.late}
            </p>
          </div>
          <div className="rounded-xl p-3 bg-sky-500/10 border border-sky-500/25">
            <p className="text-[11px] font-medium text-sky-700 dark:text-sky-300">Excused</p>
            <p className="font-mono text-xl font-bold text-sky-700 dark:text-sky-300 mt-0.5">
              {counts.excused}
            </p>
          </div>
          <div className="rounded-xl p-3 bg-[var(--app-bg-inset)] border border-[var(--app-border)] col-span-2 sm:col-span-1">
            <p className="text-[11px] font-medium text-[var(--app-text-muted)]">Unmarked</p>
            <p className="font-mono text-xl font-bold text-[var(--app-text-primary)] mt-0.5">
              {counts.unmarked}
            </p>
          </div>
        </div>
      </div>

      {/* Student Roster Attendance Sheet */}
      {roster.students.length === 0 ? (
        <EmptyState
          title="No active students in this section"
          description="Ask the Principal to enroll students into this class section."
          actionLabel="Back to Class Periods"
          onAction={() => navigate('/teacher/periods')}
        />
      ) : (
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-semibold text-[var(--app-text-muted)]">
                  <th className="py-3.5 px-5">Roll No</th>
                  <th className="py-3.5 px-4">Student</th>
                  <th className="py-3.5 px-4">Attendance Status</th>
                  <th className="py-3.5 px-5">Remark (Optional)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-divider)] text-sm">
                {roster.students.map((row) => {
                  const current = entries[row.student.id] || { status: null, remark: '' };
                  return (
                    <tr
                      key={row.student.id}
                      className="hover:bg-[var(--app-bg-hover)]/40 transition-colors"
                    >
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-[var(--app-text-secondary)] whitespace-nowrap">
                        {row.student.rollNo}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-[var(--app-text-primary)]">
                          {row.student.name}
                        </p>
                        <p className="text-xs text-[var(--app-text-muted)]">
                          Guardian: {row.student.guardianName}
                        </p>
                        {row.hasApprovedLeave && (
                          <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                            Approved Leave{row.leaveReason ? `: ${row.leaveReason}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {STATUS_OPTIONS.map((opt) => {
                            const isSelected = current.status === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={roster.isLocked}
                                onClick={() => setRowStatus(row.student.id, opt.value)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                  isSelected
                                    ? opt.activeClass
                                    : 'bg-[var(--app-bg-inset)] border-[var(--app-border)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-3.5 px-5">
                        <input
                          type="text"
                          disabled={roster.isLocked}
                          placeholder="Add note..."
                          value={current.remark}
                          onChange={(e) => setRowRemark(row.student.id, e.target.value)}
                          className="w-full min-w-[160px] h-9 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)] disabled:opacity-50"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!roster.isLocked && (
            <div className="px-6 py-4 border-t border-[var(--app-border)] bg-[var(--app-bg-subtle)] flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--app-text-muted)]">
                {counts.unmarked === 0
                  ? 'All students marked and ready to save.'
                  : `${counts.unmarked} student(s) still unmarked.`}
              </p>
              <Button
                size="sm"
                isLoading={submitMutation.isPending}
                onClick={handleSubmit}
              >
                <Save className="h-4 w-4" />
                <span>Save Period Attendance</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
