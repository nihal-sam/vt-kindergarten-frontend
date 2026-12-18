import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { parentApi } from '../../api/parent.api';
import { useParentChild } from './ParentChildContext';
import {
  formatClockTime,
  formatDisplayDate,
  formatMonthYear,
  getDaysInMonth,
  todayISO,
} from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { AttendanceBadge } from '../../components/shared/AttendanceBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import type { AttendanceStatus, DailyPeriodCountSummary } from '../../types/school';

const cellStyles: Record<AttendanceStatus, string> = {
  present: 'bg-emerald-500/12 border-emerald-500/40 text-emerald-700 dark:text-emerald-300',
  absent: 'bg-rose-500/12 border-rose-500/40 text-rose-700 dark:text-rose-300',
  late: 'bg-amber-500/14 border-amber-500/45 text-amber-800 dark:text-amber-300',
  excused: 'bg-sky-500/12 border-sky-500/40 text-sky-700 dark:text-sky-300',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function resolveCalendarCellTone(
  dailyStatus: AttendanceStatus | undefined,
  pSum: DailyPeriodCountSummary | undefined
): AttendanceStatus | null {
  if (pSum && pSum.markedPeriods > 0) {
    if (pSum.present === 0 && pSum.late === 0 && pSum.absent > 0) return 'absent';
    if (pSum.present === 0 && pSum.late === 0 && pSum.absent === 0 && pSum.excused > 0) {
      return 'excused';
    }
    if (pSum.late > 0 || pSum.absent > 0) return 'late';
    return 'present';
  }
  return dailyStatus ?? null;
}

export function ParentAttendancePage() {
  const { selectedChild, isLoading: childrenLoading } = useParentChild();
  const now = new Date();
  const today = todayISO();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selectedPeriodDate, setSelectedPeriodDate] = useState<string>(today);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['parent-attendance', selectedChild?.student.id, year, month],
    queryFn: () =>
      parentApi.getChildAttendance(selectedChild!.student.id, year, month),
    enabled: Boolean(selectedChild),
  });

  const {
    data: periodData,
    isLoading: periodsLoading,
    refetch: refetchPeriods,
  } = useQuery({
    queryKey: ['parent-period-attendance', selectedChild?.student.id, selectedPeriodDate],
    queryFn: () =>
      parentApi.getChildPeriodAttendance(selectedChild!.student.id, selectedPeriodDate),
    enabled: Boolean(selectedChild),
    refetchInterval: 10000,
  });

  const activeDailyRecord = useMemo(
    () => data?.monthRecords.find((r) => r.date === selectedPeriodDate) ?? null,
    [data?.monthRecords, selectedPeriodDate]
  );

  const selectedDatePeriodStats = useMemo(() => {
    const periods = periodData?.periods || [];
    const present = periods.filter((p) => p.status === 'present');
    const late = periods.filter((p) => p.status === 'late');
    const absent = periods.filter((p) => p.status === 'absent');
    const excused = periods.filter((p) => p.status === 'excused');
    const pending = periods.filter((p) => p.status === null);
    return { periods, present, late, absent, excused, pending };
  }, [periodData?.periods]);

  const syncDateAndCalendarMonth = (iso: string) => {
    setSelectedPeriodDate(iso);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (match) {
      setYear(Number(match[1]));
      setMonth(Number(match[2]) - 1);
    }
  };

  if (childrenLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!selectedChild) {
    return (
      <EmptyState
        title="No enrolled child linked"
        description="Contact the school office to link your child’s student profile to your parent account."
      />
    );
  }

  if (isError) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">
          Unable to load attendance calendar.
        </p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the school server connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const handlePrevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const daysInMonth = getDaysInMonth(year, month);
  const firstDayOffset = new Date(year, month, 1).getDay();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const selectedWeekday = new Date(`${selectedPeriodDate}T00:00:00`).getDay();
  const isSelectedWeeklyOff = selectedWeekday === 0 || selectedWeekday === 6;

  return (
    <div className="space-y-6">
      {/* Child Identity Header */}
      <div>
        <p className="text-xs text-[var(--app-text-muted)]">
          {selectedChild.classInfo.name} · Section {selectedChild.section.name} · Class Teacher:{' '}
          <span className="text-[var(--app-accent)] font-semibold">{selectedChild.teacherName}</span>
        </p>
        <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)] mt-0.5">
          {selectedChild.student.name}
        </h2>
      </div>

      {/* 1. UPPER SECTION: Daily Class Period Updates (Periods 1-6/7) */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
                Daily Class Period Updates ({formatDisplayDate(selectedPeriodDate)})
              </h3>
              {selectedDatePeriodStats.periods.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-semibold">
                  {selectedDatePeriodStats.present.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      P:{selectedDatePeriodStats.present.length}
                    </span>
                  )}
                  {selectedDatePeriodStats.late.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                      L:{selectedDatePeriodStats.late.length}
                    </span>
                  )}
                  {selectedDatePeriodStats.absent.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                      A:{selectedDatePeriodStats.absent.length}
                    </span>
                  )}
                  {selectedDatePeriodStats.excused.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                      E:{selectedDatePeriodStats.excused.length}
                    </span>
                  )}
                </div>
              )}
            </div>
            <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
              Live period-by-period Present, Late, Absent, and marked time details for the selected day.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Calendar className="h-3.5 w-3.5 text-[var(--app-text-muted)] pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                value={selectedPeriodDate}
                onChange={(e) => syncDateAndCalendarMonth(e.target.value || today)}
                aria-label="Select date for class period updates"
                className="h-8 pl-8 pr-2.5 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs font-mono text-[var(--app-text-primary)]"
              />
            </div>
            <button
              type="button"
              onClick={() => refetchPeriods()}
              aria-label="Refresh class period updates"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {periodsLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        ) : !periodData || periodData.periods.length === 0 ? (
          <p className="text-xs text-[var(--app-text-muted)] py-3">
            {isSelectedWeeklyOff
              ? `${formatDisplayDate(selectedPeriodDate)} is a weekly off day (Saturday / Sunday). Select any Monday–Friday school day on the calendar below.`
              : `No class periods scheduled for ${selectedChild.student.name} on ${formatDisplayDate(selectedPeriodDate)}.`}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {periodData.periods.map((item) => {
              const markedTime = formatClockTime(item.updatedAt);
              const isAlert = item.status === 'late' || item.status === 'absent';
              return (
                <div
                  key={item.periodId}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-2.5 ${
                    item.status === 'absent'
                      ? 'border-rose-500/40 bg-rose-500/5'
                      : item.status === 'late'
                        ? 'border-amber-500/40 bg-amber-500/5'
                        : 'border-[var(--app-border)] bg-[var(--app-bg-subtle)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono tabular-nums text-[var(--app-text-muted)] inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[var(--app-accent)] shrink-0" />
                        Period {item.periodNumber} · {item.startTime}–{item.endTime}
                      </p>
                      <h4 className="text-sm font-semibold text-[var(--app-text-primary)] mt-0.5 truncate">
                        {item.title}
                      </h4>
                      <p className="text-xs text-[var(--app-text-muted)] truncate">
                        {item.subjectName} · {item.teacherName}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {item.status ? (
                        <AttendanceBadge status={item.status} />
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--app-border)] bg-[var(--app-bg-surface)] text-[11px] font-medium text-[var(--app-text-muted)]">
                          Pending
                        </span>
                      )}
                      {markedTime && (
                        <span
                          className={`text-[10px] font-mono tabular-nums ${
                            isAlert
                              ? 'text-[var(--app-text-primary)] font-semibold'
                              : 'text-[var(--app-text-muted)]'
                          }`}
                        >
                          Marked {markedTime}
                        </span>
                      )}
                    </div>
                  </div>

                  {(item.remark || item.announcementNote) && (
                    <p className="text-xs text-[var(--app-text-secondary)] border-t border-[var(--app-divider)] pt-2">
                      {item.remark ? `Teacher Remark: ${item.remark}` : item.announcementNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. UPPER SECTION: Main Attendance Calendar + Clicked Day Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
                {formatMonthYear(year, month)}
              </h3>
              <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
                Click any date to inspect Present marked time, Late periods, and Absent classes.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => syncDateAndCalendarMonth(today)}
                className="h-9 px-3 inline-flex items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-semibold text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-[var(--app-text-muted)] mb-2">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {Array.from({ length: firstDayOffset }).map((_, idx) => (
              <div key={`empty-${idx}`} className="min-h-[4.5rem] sm:min-h-[5.25rem]" />
            ))}

            {Array.from({ length: daysInMonth }, (_, idx) => {
              const day = idx + 1;
              const iso = `${monthPrefix}-${String(day).padStart(2, '0')}`;
              const dow = new Date(`${iso}T00:00:00`).getDay();
              const isWeekend = dow === 0 || dow === 6;
              const rec = data?.monthRecords.find((r) => r.date === iso);
              const pSum = data?.periodSummaryByDate?.[iso];
              const tone = resolveCalendarCellTone(rec?.status, pSum);
              const isSelected = selectedPeriodDate === iso;
              const hasPeriods = Boolean(pSum && pSum.markedPeriods > 0);

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedPeriodDate(iso)}
                  className={`min-h-[4.5rem] sm:min-h-[5.25rem] rounded-lg border p-1.5 flex flex-col items-start justify-between text-left transition-all cursor-pointer ${
                    tone
                      ? `${cellStyles[tone]} hover:opacity-95 ${
                          isSelected ? 'ring-2 ring-[var(--app-accent)] shadow-sm' : ''
                        }`
                      : `bg-[var(--app-bg-inset)] border-[var(--app-divider)] text-[var(--app-text-muted)] ${
                          isWeekend ? 'opacity-60' : 'opacity-80 hover:opacity-100'
                        } ${isSelected ? 'ring-2 ring-[var(--app-accent)] opacity-100' : ''}`
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-semibold tabular-nums">{day}</span>
                    {iso === today && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--app-accent)] shrink-0" />
                    )}
                  </div>

                  {hasPeriods && pSum ? (
                    <div className="w-full flex flex-wrap gap-1 mt-1">
                      {pSum.present > 0 && (
                        <span className="px-1 py-0.5 rounded text-[10px] font-mono font-bold leading-none bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30">
                          P:{pSum.present}
                        </span>
                      )}
                      {pSum.late > 0 && (
                        <span className="px-1 py-0.5 rounded text-[10px] font-mono font-bold leading-none bg-amber-500/25 text-amber-900 dark:text-amber-200 border border-amber-500/40">
                          L:{pSum.late}
                        </span>
                      )}
                      {pSum.absent > 0 && (
                        <span className="px-1 py-0.5 rounded text-[10px] font-mono font-bold leading-none bg-rose-500/20 text-rose-800 dark:text-rose-200 border border-rose-500/35">
                          A:{pSum.absent}
                        </span>
                      )}
                      {pSum.excused > 0 && (
                        <span className="px-1 py-0.5 rounded text-[10px] font-mono font-bold leading-none bg-sky-500/20 text-sky-800 dark:text-sky-200 border border-sky-500/35">
                          E:{pSum.excused}
                        </span>
                      )}
                    </div>
                  ) : rec ? (
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-tight">
                      {rec.status === 'present'
                        ? 'P:All'
                        : rec.status === 'late'
                          ? 'L:1'
                          : rec.status === 'absent'
                            ? 'A:All'
                            : 'E:All'}
                    </span>
                  ) : isWeekend ? (
                    <span className="text-[9px] font-medium opacity-75">Off</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--app-divider)] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--app-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-emerald-500/25 border border-emerald-500/45" />
              P = Present Periods
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-amber-500/25 border border-amber-500/45" />
              L = Late Periods
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-rose-500/25 border border-rose-500/45" />
              A = Absent Periods
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-sky-500/25 border border-sky-500/45" />
              E = Excused Leave
            </span>
          </div>
        </div>

        {/* Selected Day Details & Period Time Breakdown */}
        <div className="lg:col-span-4 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[var(--app-text-primary)]">Day Details</h3>
              <p className="text-xs font-medium text-[var(--app-text-muted)] mt-0.5">
                {formatDisplayDate(selectedPeriodDate)}
              </p>
            </div>
            {activeDailyRecord && <AttendanceBadge status={activeDailyRecord.status} />}
          </div>

          {/* Daily Class Teacher Remark */}
          {activeDailyRecord ? (
            <div className="rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--app-text-muted)]">
                Daily Roll Call Remark
              </p>
              <p className="text-xs text-[var(--app-text-secondary)]">
                {activeDailyRecord.remark || 'Marked present cleanly for daily roll call.'}
              </p>
            </div>
          ) : (
            <div className="rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] p-3">
              <p className="text-xs text-[var(--app-text-muted)]">
                {isSelectedWeeklyOff
                  ? 'Weekly Off (Saturday / Sunday) — no classes scheduled.'
                  : 'No daily roll-call record logged for this date yet.'}
              </p>
            </div>
          )}

          {/* Highlighted Late / Absent Period Alerts */}
          {(selectedDatePeriodStats.late.length > 0 ||
            selectedDatePeriodStats.absent.length > 0) && (
            <div className="space-y-2">
              {selectedDatePeriodStats.late.map((item) => (
                <div
                  key={`late-${item.periodId}`}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-amber-900 dark:text-amber-200">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Late · Period {item.periodNumber} ({item.subjectName})
                    </span>
                    <span className="font-mono text-[11px]">
                      {formatClockTime(item.updatedAt) || item.startTime}
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                    {item.startTime}–{item.endTime}
                    {item.remark ? ` · ${item.remark}` : ''}
                  </p>
                </div>
              ))}

              {selectedDatePeriodStats.absent.map((item) => (
                <div
                  key={`abs-${item.periodId}`}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-rose-900 dark:text-rose-200">
                    <span className="inline-flex items-center gap-1.5">
                      <XCircle className="h-3.5 w-3.5 shrink-0" />
                      Absent · Period {item.periodNumber} ({item.subjectName})
                    </span>
                    <span className="font-mono text-[11px]">
                      {formatClockTime(item.updatedAt) || item.startTime}
                    </span>
                  </div>
                  <p className="text-[11px] text-rose-800/90 dark:text-rose-300/90">
                    {item.startTime}–{item.endTime}
                    {item.remark ? ` · ${item.remark}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Complete Period-wise Time & Status List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-[var(--app-text-primary)]">
                Period Times & Marked Status
              </p>
              {selectedDatePeriodStats.periods.length > 0 && (
                <span className="text-[11px] font-mono text-[var(--app-text-muted)]">
                  {selectedDatePeriodStats.present.length}P · {selectedDatePeriodStats.late.length}L ·{' '}
                  {selectedDatePeriodStats.absent.length}A
                  {selectedDatePeriodStats.excused.length > 0
                    ? ` · ${selectedDatePeriodStats.excused.length}E`
                    : ''}
                </span>
              )}
            </div>

            {periodsLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-12 rounded-lg" />
                ))}
              </div>
            ) : selectedDatePeriodStats.periods.length === 0 ? (
              <p className="text-xs text-[var(--app-text-muted)]">
                No period attendance logged for {formatDisplayDate(selectedPeriodDate)}.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                {selectedDatePeriodStats.periods.map((item) => {
                  const markedAt = formatClockTime(item.updatedAt);
                  return (
                    <div
                      key={`detail-${item.periodId}`}
                      className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--app-text-primary)] truncate">
                          P{item.periodNumber} · {item.subjectName}
                        </p>
                        <p className="text-[11px] font-mono text-[var(--app-text-muted)]">
                          {item.startTime}–{item.endTime}
                          {markedAt ? ` · Marked ${markedAt}` : ''}
                        </p>
                      </div>
                      {item.status ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.status === 'present' && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 hidden sm:inline" />
                          )}
                          <AttendanceBadge status={item.status} />
                        </div>
                      ) : (
                        <span className="text-[11px] text-[var(--app-text-muted)]">Pending</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. LOWER SECTION: Monthly Summary Data */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--app-text-muted)] uppercase tracking-wider">
          Monthly Summary ({formatMonthYear(year, month)})
        </h3>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
            <p className="text-xs font-medium text-[var(--app-text-muted)]">Total School Days</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[var(--app-text-primary)] mt-2">
              {isLoading ? '—' : data?.summary.totalSchoolDays ?? 0}
            </p>
          </div>
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
            <p className="text-xs font-medium text-[var(--app-text-muted)]">Days Present</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-600 dark:text-emerald-400 mt-2">
              {isLoading ? '—' : data?.summary.presentDays ?? 0}
            </p>
          </div>
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
            <p className="text-xs font-medium text-[var(--app-text-muted)]">Days Late</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-amber-600 dark:text-amber-400 mt-2">
              {isLoading ? '—' : data?.summary.lateDays ?? 0}
            </p>
          </div>
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
            <p className="text-xs font-medium text-[var(--app-text-muted)]">Days Absent</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-rose-600 dark:text-rose-400 mt-2">
              {isLoading ? '—' : data?.summary.absentDays ?? 0}
            </p>
          </div>
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm col-span-2 lg:col-span-1">
            <p className="text-xs font-medium text-[var(--app-text-muted)]">Monthly Attendance</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[var(--app-accent)] mt-2">
              {isLoading ? '—' : `${data?.summary.attendancePct ?? 100}%`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
