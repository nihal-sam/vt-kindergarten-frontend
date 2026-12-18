import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Megaphone,
  Users,
} from 'lucide-react';
import { teacherApi } from '../../api/teacher.api';
import { useAuth } from '../../auth/AuthContext';
import { useAppearance } from '../../context/AppearanceContext';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import type { ClassPeriod } from '../../types/school';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildCalendarGrid(year: number, monthIndex: number): (Date | null)[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (Date | null)[] = [];

  for (let i = 0; i < startWeekday; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(year, monthIndex, day));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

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

export function TeacherClassPeriodsPage() {
  const { user } = useAuth();
  const { activeColor } = useAppearance();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const today = todayISO();

  const [selectedDate, setSelectedDate] = useState(today);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // If linked directly with ?periodId=..., open that period's dedicated attendance page
  useEffect(() => {
    const param = searchParams.get('periodId');
    if (param && Number.isFinite(Number(param))) {
      navigate(`/teacher/periods/${Number(param)}/attendance`, { replace: true });
    }
  }, [searchParams, navigate]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['teacher-class-periods', user?.id, selectedDate],
    queryFn: () => teacherApi.getClassPeriods(selectedDate),
    enabled: Boolean(user),
    refetchInterval: 20000,
  });

  if (isLoading) {
    return <TableSkeleton rows={6} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">
          Unable to load your assigned class periods.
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

  const periods = data.periods;
  const markedCount = periods.filter((p) => p.isAttendanceSubmitted).length;
  const calendarCells = buildCalendarGrid(
    calendarMonth.getFullYear(),
    calendarMonth.getMonth()
  );
  const monthLabel = calendarMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)]">
            Assigned Class Calendar & Periods
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Select a date on the monthly calendar to view your Principal-assigned classes, period times, and mark attendance.
          </p>
        </div>
      </div>

      {/* Monthly Calendar Card */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--app-divider)]">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-[var(--app-accent)]" />
            <h3 className="font-display text-base font-bold text-[var(--app-text-primary)]">
              {monthLabel}
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDate(today);
              }}
              className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-inset)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() =>
                setCalendarMonth(
                  (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                )
              }
              className="p-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-inset)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setCalendarMonth(
                  (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                )
              }
              className="p-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-inset)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1.5 mb-2">
          {WEEKDAY_LABELS.map((wd) => (
            <div
              key={wd}
              className="text-center text-[11px] font-semibold uppercase tracking-wider text-[var(--app-text-muted)] py-1"
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Calendar Days Grid */}
        <div className="grid grid-cols-7 gap-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="h-14 sm:h-16" />;
            }
            const iso = toISODate(cell);
            const isToday = iso === today;
            const isSelected = iso === selectedDate;
            const isWeekend = cell.getDay() === 5 || cell.getDay() === 6;
            const count = data.dateCounts[iso] || 0;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(iso)}
                className={`h-14 sm:h-16 rounded-xl border p-1.5 flex flex-col items-center justify-between transition-all cursor-pointer ${
                  isSelected
                    ? 'text-white border-transparent shadow-sm'
                    : isWeekend
                      ? 'bg-[var(--app-bg-inset)]/60 border-[var(--app-border)]/60 text-[var(--app-text-muted)] hover:border-[var(--app-border-strong)]'
                      : 'bg-[var(--app-bg-inset)] border-[var(--app-border)] text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)]'
                } ${isToday && !isSelected ? 'ring-1 ring-[var(--app-accent)]/60' : ''}`}
                style={isSelected ? { backgroundColor: activeColor } : undefined}
              >
                <span className="text-xs font-semibold leading-none">{cell.getDate()}</span>
                {count > 0 ? (
                  <span
                    className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md leading-none ${
                      isSelected
                        ? 'bg-white/25 text-white'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {count} {count === 1 ? 'class' : 'classes'}
                  </span>
                ) : (
                  <span className="text-[10px] opacity-40 leading-none">—</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Daily Assigned Classes Section (Below Calendar) */}
      <div className="space-y-4">
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <p className="text-xs text-[var(--app-text-muted)]">Daily Assigned Classes For</p>
            <h3 className="font-display text-base font-bold text-[var(--app-text-primary)]">
              {formatDisplayDate(selectedDate)}
              {selectedDate === today && (
                <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Today
                </span>
              )}
            </h3>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[var(--app-text-muted)]">
            <span>
              Assigned: <strong className="text-[var(--app-text-primary)]">{periods.length}</strong>
            </span>
            <span>·</span>
            <span>
              Attendance Marked:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {markedCount}/{periods.length}
              </strong>
            </span>
          </div>
        </div>

        {periods.length === 0 ? (
          <EmptyState
            title={`No classes assigned for ${formatDisplayDate(selectedDate)}`}
            description="Select another highlighted date on the monthly calendar above to view your assigned periods and mark attendance."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {periods.map((period) => {
              const timing = getTimingBadge(period.timingStatus);
              const openAttendancePage = () =>
                navigate(`/teacher/periods/${period.id}/attendance`);

              return (
                <div
                  key={period.id}
                  role="button"
                  tabIndex={0}
                  onClick={openAttendancePage}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openAttendancePage();
                    }
                  }}
                  className="group bg-[var(--app-bg-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="h-10 w-10 rounded-xl flex items-center justify-center text-white font-display font-bold text-sm shrink-0 shadow-xs"
                          style={{ backgroundColor: activeColor }}
                        >
                          P{period.periodNumber}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[var(--app-accent)]">
                            {period.className} · Section {period.sectionName}
                          </p>
                          <h4 className="text-base font-bold text-[var(--app-text-primary)] leading-snug">
                            {period.subjectName}
                          </h4>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${timing.className}`}
                      >
                        {timing.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--app-text-muted)]">
                      <span className="font-mono inline-flex items-center gap-1 text-[var(--app-text-secondary)] font-semibold">
                        <Clock className="h-3.5 w-3.5 text-[var(--app-accent)]" />
                        {period.startTime} – {period.endTime}
                      </span>
                      <span>·</span>
                      <span>Room {period.roomNumber}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {period.totalStudents} students
                      </span>
                    </div>

                    {period.announcementNote && (
                      <div className="p-2.5 rounded-xl bg-[var(--app-bg-inset)] border border-[var(--app-border)] flex items-start gap-2 text-xs text-[var(--app-text-secondary)]">
                        <Megaphone className="h-3.5 w-3.5 text-[var(--app-accent)] shrink-0 mt-0.5" />
                        <p className="line-clamp-2">{period.announcementNote}</p>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[var(--app-divider)] flex items-center justify-between gap-2">
                    {period.isAttendanceSubmitted ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          Marked ({period.presentCount}P / {period.absentCount}A)
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        Attendance Pending
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--app-accent)] group-hover:translate-x-0.5 transition-transform">
                      <span>{period.isAttendanceSubmitted ? 'Update' : 'Mark Attendance'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
