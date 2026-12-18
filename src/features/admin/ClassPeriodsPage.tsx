import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '../../api/admin.api';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import { useAppearance } from '../../context/AppearanceContext';
import type { ClassPeriod } from '../../types/school';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';

interface PeriodFormState {
  scheduleDate: string;
  scheduleDates: string[];
  sectionId: number;
  subjectId: number;
  teacherId: number;
  periodNumber: number;
  title: string;
  startTime: string;
  endTime: string;
  announcementNote: string;
}

const DEFAULT_PERIOD_TIMES: Record<number, { start: string; end: string }> = {
  1: { start: '09:00', end: '09:45' },
  2: { start: '09:50', end: '10:35' },
  3: { start: '10:40', end: '11:25' },
  4: { start: '11:45', end: '12:30' },
  5: { start: '13:15', end: '14:00' },
  6: { start: '14:05', end: '14:50' },
  7: { start: '14:55', end: '15:40' },
};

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

function getTimingLabel(status: ClassPeriod['timingStatus']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'live':
      return {
        label: 'Live Now',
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
        label: 'Time Completed',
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

export function ClassPeriodsPage() {
  const queryClient = useQueryClient();
  const { activeColor } = useAppearance();
  const today = todayISO();

  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectionMode, setSelectionMode] = useState<'single' | 'multi'>('single');
  const [multiDates, setMultiDates] = useState<string[]>([]);
  const [sectionFilter, setSectionFilter] = useState<string>('all');

  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<ClassPeriod | null>(null);
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ClassPeriod | null>(null);

  const [formState, setFormState] = useState<PeriodFormState>({
    scheduleDate: today,
    scheduleDates: [],
    sectionId: 1,
    subjectId: 1,
    teacherId: 2,
    periodNumber: 1,
    title: '',
    startTime: '09:00',
    endTime: '09:45',
    announcementNote: '',
  });

  const [genForm, setGenForm] = useState<{
    scheduleDate: string;
    scheduleDates: string[];
    sectionId: number;
    periodCount: 6 | 7;
    firstStartTime: string;
    durationMinutes: number;
    gapMinutes: number;
  }>({
    scheduleDate: today,
    scheduleDates: [],
    sectionId: 1,
    periodCount: 7,
    firstStartTime: '09:00',
    durationMinutes: 45,
    gapMinutes: 5,
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-class-periods', selectedDate, sectionFilter],
    queryFn: () =>
      adminApi.getClassPeriods({
        date: selectedDate || today,
        sectionId: sectionFilter !== 'all' ? Number(sectionFilter) : null,
      }),
  });

  // Default to the first section once loaded so the 1-7 timetable grid is immediately visible
  useEffect(() => {
    if (data && sectionFilter === 'all' && data.sections.length > 0) {
      setSectionFilter(String(data.sections[0].id));
    }
  }, [data, sectionFilter]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-class-periods'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-class-periods'] });
  };

  const savePeriodMutation = useMutation({
    mutationFn: async (payload: PeriodFormState) => {
      if (editingPeriod) {
        const updated = await adminApi.updateClassPeriod(editingPeriod.id, payload);
        return { createdCount: 1, skippedCount: 0, periods: [updated] };
      }
      return adminApi.createClassPeriod(payload);
    },
    onSuccess: (res) => {
      invalidateAll();
      setPeriodModalOpen(false);
      setEditingPeriod(null);
      if (res.periods.length > 1 || formState.scheduleDates.length > 1) {
        toast.success(
          `Scheduled ${res.createdCount} period slot(s) across selected dates${
            res.skippedCount > 0 ? ` (${res.skippedCount} already existed)` : ''
          }.`
        );
      } else if (res.periods[0]) {
        const saved = res.periods[0];
        toast.success(
          `Period ${saved.periodNumber} (${saved.startTime}–${saved.endTime}) saved for ${formatDisplayDate(saved.scheduleDate)}.`
        );
      }
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to save class period')),
  });

  const generateMutation = useMutation({
    mutationFn: adminApi.generateDayPeriods,
    onSuccess: (res) => {
      invalidateAll();
      setGenerateModalOpen(false);
      if (res.createdCount === 0) {
        toast.info('All selected period slots are already scheduled for the chosen date(s).');
      } else {
        toast.success(
          `Scheduled ${res.createdCount} class periods${
            res.skippedCount > 0 ? ` (${res.skippedCount} existing kept)` : ''
          }.`
        );
      }
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to generate class periods')),
  });

  const copyDayMutation = useMutation({
    mutationFn: adminApi.copyDayPeriods,
    onSuccess: (res) => {
      invalidateAll();
      toast.success(
        `Copied ${res.createdCount} period(s) to selected dates${
          res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ''
        }.`
      );
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to copy timetable')),
  });

  const deleteMutation = useMutation({
    mutationFn: (periodId: number) => adminApi.deleteClassPeriod(periodId),
    onSuccess: () => {
      invalidateAll();
      setConfirmDelete(null);
      toast.success('Class period removed.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to delete class period')),
  });

  const sectionOptions = useMemo(() => {
    if (!data) return [];
    return data.sections.map((sec) => {
      const cls = data.classes.find((c) => c.id === sec.classId);
      return {
        id: sec.id,
        label: `${cls?.name || 'Class'} · Sec ${sec.name}`,
        roomNumber: sec.roomNumber,
        classTeacherId: sec.classTeacherId,
      };
    });
  }, [data]);

  const activeSectionId =
    sectionFilter !== 'all' ? Number(sectionFilter) : data?.sections[0]?.id || 1;

  // Compute suggested Subject + Teacher for each period 1..7 based on section's subject assignments
  const getSuggestedSlotMeta = (sectionId: number, periodNumber: number) => {
    const subjects = data?.subjects || [];
    const teachers = data?.teachers || [];
    const section = data?.sections.find((s) => s.id === sectionId);
    const subject = subjects.length > 0 ? subjects[(periodNumber - 1) % subjects.length] : undefined;
    const mapped = data?.subjectAssignments.find(
      (a) => a.sectionId === sectionId && a.subjectId === subject?.id
    );
    const teacherId =
      mapped?.teacherId || section?.classTeacherId || teachers[0]?.id || 2;
    const teacher = teachers.find((t) => t.id === teacherId);
    return {
      subjectId: subject?.id || 1,
      subjectName: subject?.name || 'General Activity',
      subjectCode: subject?.code || '-',
      teacherId,
      teacherName: teacher?.name || 'Class Teacher',
    };
  };

  const toggleMultiDate = (iso: string) => {
    setMultiDates((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort()
    );
  };

  const selectThisWeekWeekdays = () => {
    const base = new Date(`${selectedDate}T00:00:00`);
    const day = base.getDay();
    const sunday = new Date(base);
    sunday.setDate(base.getDate() - day);

    const weekdays: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);
      weekdays.push(toISODate(d));
    }
    setSelectionMode('multi');
    setMultiDates(weekdays);
  };

  const selectNextFiveSchoolDays = () => {
    const dates: string[] = [];
    const cursor = new Date(`${selectedDate}T00:00:00`);
    while (dates.length < 5) {
      const dow = cursor.getDay();
      if (dow !== 5 && dow !== 6) {
        dates.push(toISODate(cursor));
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    setSelectionMode('multi');
    setMultiDates(dates);
  };

  const openCreateModal = (presetPeriodNumber?: number, useMulti = false) => {
    if (!data) return;
    const targetSecId = activeSectionId;
    const existingForSection = data.periods.filter((p) => p.sectionId === targetSecId);
    const nextNum = presetPeriodNumber ?? Math.min(7, existingForSection.length + 1);
    const defaultSlot = DEFAULT_PERIOD_TIMES[nextNum] || DEFAULT_PERIOD_TIMES[1];
    const suggested = getSuggestedSlotMeta(targetSecId, nextNum);

    setEditingPeriod(null);
    setFormState({
      scheduleDate: selectedDate || today,
      scheduleDates: useMulti && multiDates.length > 0 ? multiDates : [],
      sectionId: targetSecId,
      subjectId: suggested.subjectId,
      teacherId: suggested.teacherId,
      periodNumber: nextNum,
      title: '',
      startTime: defaultSlot.start,
      endTime: defaultSlot.end,
      announcementNote: '',
    });
    setPeriodModalOpen(true);
  };

  const openEditModal = (period: ClassPeriod) => {
    setEditingPeriod(period);
    setFormState({
      scheduleDate: period.scheduleDate,
      scheduleDates: [],
      sectionId: period.sectionId,
      subjectId: period.subjectId,
      teacherId: period.teacherId,
      periodNumber: period.periodNumber,
      title: period.title,
      startTime: period.startTime,
      endTime: period.endTime,
      announcementNote: period.announcementNote,
    });
    setPeriodModalOpen(true);
  };

  const openGenerateModal = (useMulti = false) => {
    setGenForm((prev) => ({
      ...prev,
      scheduleDate: selectedDate || today,
      scheduleDates: useMulti && multiDates.length > 0 ? multiDates : [],
      sectionId: activeSectionId,
    }));
    setGenerateModalOpen(true);
  };

  if (isLoading) {
    return <TableSkeleton rows={6} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">
          Unable to load class period schedule.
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

  const calendarCells = buildCalendarGrid(
    calendarMonth.getFullYear(),
    calendarMonth.getMonth()
  );
  const monthLabel = calendarMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const submittedCount = data.periods.filter((p) => p.isAttendanceSubmitted).length;

  return (
    <div className="space-y-6">
      {/* Header & Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)]">
            Class Periods & Timetable Calendar
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Select any date to manage Periods 1–7, or switch to Multi-Date Select to assign schedules across multiple days at once.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => openGenerateModal(multiDates.length > 0)}>
            <Sparkles className="h-4 w-4 text-[var(--app-accent)]" />
            <span>
              {multiDates.length > 0
                ? `Auto-Setup ${multiDates.length} Dates`
                : 'Quick-Setup 6 / 7 Periods'}
            </span>
          </Button>
          <Button size="sm" onClick={() => openCreateModal(undefined, multiDates.length > 0)}>
            <Plus className="h-4 w-4" />
            <span>{multiDates.length > 0 ? `Add to ${multiDates.length} Dates` : 'Add Class Period'}</span>
          </Button>
        </div>
      </div>

      {/* Main Split Layout: Premium Calendar (Left) + 1–7 Period Timetable (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Calendar + Multi-Date Selection */}
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-5 shadow-sm">
            {/* Mode Switcher */}
            <div className="flex items-center justify-between gap-2 pb-4 mb-4 border-b border-[var(--app-divider)]">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--app-bg-inset)] border border-[var(--app-border)] w-full">
                <button
                  type="button"
                  onClick={() => setSelectionMode('single')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    selectionMode === 'single'
                      ? 'text-white shadow-xs'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                  }`}
                  style={selectionMode === 'single' ? { backgroundColor: activeColor } : undefined}
                >
                  <CalendarIcon className="h-3.5 w-3.5" />
                  <span>Inspect Day</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectionMode('multi')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    selectionMode === 'multi'
                      ? 'text-white shadow-xs'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                  }`}
                  style={selectionMode === 'multi' ? { backgroundColor: activeColor } : undefined}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Multi-Date ({multiDates.length})</span>
                </button>
              </div>
            </div>

            {/* Month Navigation */}
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-sm font-bold text-[var(--app-text-primary)]">
                {monthLabel}
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedDate(today);
                  }}
                  className="px-2 py-1 text-[11px] font-semibold rounded-md border border-[var(--app-border)] bg-[var(--app-bg-inset)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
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
                  <ChevronLeft className="h-3.5 w-3.5" />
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
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 mb-1.5">
              {WEEKDAY_LABELS.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[10px] font-semibold uppercase tracking-wider text-[var(--app-text-muted)] py-1"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="h-11" />;
                }
                const iso = toISODate(cell);
                const isToday = iso === today;
                const isActive = iso === selectedDate;
                const isMultiSelected = multiDates.includes(iso);
                const isWeekend = cell.getDay() === 0 || cell.getDay() === 6;
                const count = data.dateCounts[iso] || 0;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      if (selectionMode === 'multi') {
                        toggleMultiDate(iso);
                      } else {
                        setSelectedDate(iso);
                      }
                    }}
                    className={`relative h-11 rounded-xl border text-xs font-medium transition-all flex flex-col items-center justify-center cursor-pointer ${
                      isMultiSelected
                        ? 'text-white border-transparent shadow-sm'
                        : isActive
                          ? 'bg-[var(--app-accent-soft)] border-[var(--app-accent)] text-[var(--app-accent)] font-bold'
                          : isWeekend
                            ? 'bg-[var(--app-bg-inset)]/60 border-[var(--app-border)]/60 text-[var(--app-text-muted)] hover:border-[var(--app-border-strong)]'
                            : 'bg-[var(--app-bg-inset)] border-[var(--app-border)] text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)]'
                    } ${isToday && !isMultiSelected ? 'ring-1 ring-[var(--app-accent)]/50' : ''}`}
                    style={isMultiSelected ? { backgroundColor: activeColor } : undefined}
                  >
                    <span className="leading-none">{cell.getDate()}</span>
                    {count > 0 && (
                      <span
                        className={`mt-1 text-[9px] font-mono leading-none px-1 py-0.5 rounded ${
                          isMultiSelected
                            ? 'bg-white/25 text-white'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {count}p
                      </span>
                    )}
                    {isMultiSelected && (
                      <Check className="h-2.5 w-2.5 absolute top-1 right-1 opacity-90" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Quick Multi-Select Helpers */}
            <div className="mt-4 pt-3 border-t border-[var(--app-divider)] space-y-2">
              <p className="text-[11px] font-medium text-[var(--app-text-muted)]">
                Quick Multi-Date Shortcuts
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={selectThisWeekWeekdays}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
                >
                  Mon–Fri (Week)
                </button>
                <button
                  type="button"
                  onClick={selectNextFiveSchoolDays}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
                >
                  Next 5 School Days
                </button>
                {multiDates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMultiDates([])}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                  >
                    Clear ({multiDates.length})
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Multi-Date Bulk Action Card */}
          {multiDates.length > 0 && (
            <div className="bg-[var(--app-bg-surface)] border-2 border-[var(--app-accent)]/40 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--app-text-primary)]">
                  {multiDates.length} Date{multiDates.length > 1 ? 's' : ''} Selected for Bulk Assignment
                </p>
                <button
                  type="button"
                  onClick={() => setMultiDates([])}
                  className="text-[11px] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {multiDates.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono bg-[var(--app-accent-soft)] text-[var(--app-accent)] border border-[var(--app-accent)]/30"
                  >
                    {d}
                    <button
                      type="button"
                      onClick={() => toggleMultiDate(d)}
                      className="hover:opacity-70 cursor-pointer"
                      aria-label={`Remove ${d}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <Button size="sm" onClick={() => openGenerateModal(true)} className="w-full">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Generate 1–7 Timetable for {multiDates.length} Dates</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openCreateModal(undefined, true)}
                  className="w-full"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  <span>Assign Single Period to {multiDates.length} Dates</span>
                </Button>
                {sectionFilter !== 'all' && data.periods.length > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    isLoading={copyDayMutation.isPending}
                    onClick={() =>
                      copyDayMutation.mutate({
                        sourceDate: selectedDate,
                        sectionId: activeSectionId,
                        targetDates: multiDates,
                      })
                    }
                    className="w-full"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy {formatDisplayDate(selectedDate)} → {multiDates.length} Dates</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: 1–7 Periods Timetable for Selected Date */}
        <div className="xl:col-span-8 space-y-4">
          {/* Section Filter Pills + Day Summary */}
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[var(--app-text-muted)]">
                  Inspecting Timetable For
                </p>
                <h3 className="font-display text-lg font-bold text-[var(--app-text-primary)]">
                  {formatDisplayDate(selectedDate)}
                  {selectedDate === today && (
                    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      Today
                    </span>
                  )}
                </h3>
              </div>

              <div className="flex items-center gap-3 text-xs text-[var(--app-text-muted)] font-mono tabular-nums">
                <span>
                  Scheduled: <strong className="text-[var(--app-text-primary)]">{data.periods.length}</strong>
                </span>
                <span>·</span>
                <span>
                  Marked:{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {submittedCount}/{data.periods.length}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--app-divider)]">
              {sectionOptions.map((sec) => {
                const isSelected = sectionFilter === String(sec.id);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setSectionFilter(String(sec.id))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? 'text-white border-transparent shadow-xs'
                        : 'bg-[var(--app-bg-inset)] border-[var(--app-border)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)]'
                    }`}
                    style={isSelected ? { backgroundColor: activeColor } : undefined}
                  >
                    {sec.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setSectionFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  sectionFilter === 'all'
                    ? 'text-white border-transparent shadow-xs'
                    : 'bg-[var(--app-bg-inset)] border-[var(--app-border)] text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-hover)]'
                }`}
                style={sectionFilter === 'all' ? { backgroundColor: activeColor } : undefined}
              >
                All Sections
              </button>
            </div>
          </div>

          {/* 1 to 7 Periods Timetable View (when a specific section is selected) */}
          {sectionFilter !== 'all' ? (
            <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[var(--app-text-primary)]">
                    Periods 1 – 7 Daily Timetable
                  </h4>
                  <p className="text-[11px] text-[var(--app-text-muted)]">
                    Fixed time slots with assigned subject and teacher. Empty slots show pre-mapped defaults ready to assign.
                  </p>
                </div>
                {data.periods.length < 7 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openGenerateModal(false)}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--app-accent)]" />
                    <span>Auto-Fill 1–7</span>
                  </Button>
                )}
              </div>

              <div className="divide-y divide-[var(--app-divider)]">
                {[1, 2, 3, 4, 5, 6, 7].map((num) => {
                  const period = data.periods.find((p) => p.periodNumber === num);
                  const defaultSlot = DEFAULT_PERIOD_TIMES[num] || DEFAULT_PERIOD_TIMES[1];
                  const suggested = getSuggestedSlotMeta(activeSectionId, num);

                  if (period) {
                    const timing = getTimingLabel(period.timingStatus);
                    return (
                      <div
                        key={num}
                        className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-[var(--app-bg-hover)]/40 transition-colors"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div
                            className="h-10 w-10 rounded-xl flex items-center justify-center text-white font-display font-bold text-sm shrink-0 shadow-xs"
                            style={{ backgroundColor: activeColor }}
                          >
                            P{num}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-[var(--app-text-primary)]">
                                {period.subjectName}
                              </span>
                              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-[var(--app-text-secondary)] inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {period.startTime} – {period.endTime}
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${timing.className}`}
                              >
                                {timing.label}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-[var(--app-text-muted)]">
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--app-text-secondary)]">
                                <UserCheck className="h-3.5 w-3.5 text-[var(--app-accent)]" />
                                {period.teacherName}
                              </span>
                              <span>·</span>
                              <span className="truncate">{period.title}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-auto">
                          <span className="font-mono text-[11px] text-[var(--app-text-muted)] mr-1 hidden sm:inline">
                            {period.isAttendanceSubmitted
                              ? `Marked ${period.markedCount}/${period.totalStudents}`
                              : 'Pending'}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(period)}
                            aria-label={`Edit Period ${num}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmDelete(period)}
                            aria-label={`Delete Period ${num}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={num}
                      className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 bg-[var(--app-bg-inset)]/40"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="h-10 w-10 rounded-xl border border-dashed border-[var(--app-border-strong)] bg-[var(--app-bg-surface)] flex items-center justify-center font-display font-bold text-sm text-[var(--app-text-muted)] shrink-0">
                          P{num}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-[var(--app-text-secondary)]">
                              {suggested.subjectName}
                            </span>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--app-bg-surface)] border border-[var(--app-border)] text-[var(--app-text-muted)] inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {defaultSlot.start} – {defaultSlot.end}
                            </span>
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                              Unassigned Slot
                            </span>
                          </div>
                          <p className="text-xs text-[var(--app-text-muted)] mt-1">
                            Suggested Teacher: <strong className="text-[var(--app-text-secondary)]">{suggested.teacherName}</strong>
                          </p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openCreateModal(num, multiDates.length > 0)}
                        className="shrink-0 ml-auto"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Assign P{num}</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : data.periods.length === 0 ? (
            <EmptyState
              title={`No class periods scheduled for ${formatDisplayDate(selectedDate)}`}
              description="Select a section above to view its 1–7 period slots, or click Quick-Setup to generate periods."
              actionLabel="Quick-Setup 6 / 7 Periods"
              onAction={() => openGenerateModal(false)}
            />
          ) : (
            <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-semibold text-[var(--app-text-muted)]">
                      <th className="py-3 px-4">Period & Time</th>
                      <th className="py-3 px-4">Class & Subject</th>
                      <th className="py-3 px-4">Teacher</th>
                      <th className="py-3 px-4">Timing / Attendance</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--app-divider)] text-sm">
                    {data.periods.map((period) => {
                      const timing = getTimingLabel(period.timingStatus);
                      return (
                        <tr key={period.id} className="hover:bg-[var(--app-bg-hover)] transition-colors">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="font-semibold text-[var(--app-text-primary)]">
                              Period {period.periodNumber}
                            </p>
                            <p className="font-mono text-xs text-[var(--app-text-muted)] mt-0.5 inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {period.startTime} – {period.endTime}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[var(--app-text-primary)]">
                              {period.className} · Sec {period.sectionName}
                            </p>
                            <p className="text-xs text-[var(--app-text-muted)]">{period.subjectName}</p>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-sm text-[var(--app-text-primary)]">
                            {period.teacherName}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${timing.className}`}
                            >
                              {timing.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button size="sm" variant="outline" onClick={() => openEditModal(period)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setConfirmDelete(period)}>
                                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Single or Multi-Date Class Period Modal */}
      <Modal
        open={periodModalOpen}
        onClose={() => {
          setPeriodModalOpen(false);
          setEditingPeriod(null);
        }}
        title={editingPeriod ? `Edit Period ${editingPeriod.periodNumber}` : 'Assign Class Period & Time Slot'}
        subtitle="Fix the date(s), period number (1–7), time slot, subject, and assigned teacher."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            savePeriodMutation.mutate(formState);
          }}
          className="space-y-4"
        >
          {!editingPeriod && formState.scheduleDates.length > 0 ? (
            <div className="p-3 rounded-xl bg-[var(--app-accent-soft)] border border-[var(--app-accent)]/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--app-accent)]">
                  Applying to {formState.scheduleDates.length} Selected Dates
                </span>
                <button
                  type="button"
                  onClick={() => setFormState((p) => ({ ...p, scheduleDates: [] }))}
                  className="text-[11px] underline text-[var(--app-text-muted)] cursor-pointer"
                >
                  Switch to single date
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {formState.scheduleDates.map((d) => (
                  <span
                    key={d}
                    className="px-2 py-0.5 rounded bg-[var(--app-bg-surface)] text-[11px] font-mono text-[var(--app-text-primary)] border border-[var(--app-border)]"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {formState.scheduleDates.length === 0 && (
              <div>
                <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                  Schedule Date
                </label>
                <input
                  type="date"
                  required
                  value={formState.scheduleDate}
                  onChange={(e) => setFormState((p) => ({ ...p, scheduleDate: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm font-mono text-[var(--app-text-primary)]"
                />
              </div>
            )}

            <div className={formState.scheduleDates.length > 0 ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Period Number (1 – 7)
              </label>
              <select
                value={formState.periodNumber}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  const slot = DEFAULT_PERIOD_TIMES[num] || DEFAULT_PERIOD_TIMES[1];
                  setFormState((p) => ({
                    ...p,
                    periodNumber: num,
                    startTime: editingPeriod ? p.startTime : slot.start,
                    endTime: editingPeriod ? p.endTime : slot.end,
                  }));
                }}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((num) => (
                  <option key={num} value={num}>
                    Period {num}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Class & Section
              </label>
              <select
                value={formState.sectionId}
                onChange={(e) => {
                  const secId = Number(e.target.value);
                  const defaultTeacher =
                    data.sections.find((s) => s.id === secId)?.classTeacherId || formState.teacherId;
                  setFormState((p) => ({
                    ...p,
                    sectionId: secId,
                    teacherId: defaultTeacher,
                  }));
                }}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              >
                {sectionOptions.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Subject
              </label>
              <select
                value={formState.subjectId}
                onChange={(e) => setFormState((p) => ({ ...p, subjectId: Number(e.target.value) }))}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              >
                {data.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Assigned Teacher
              </label>
              <select
                value={formState.teacherId}
                onChange={(e) => setFormState((p) => ({ ...p, teacherId: Number(e.target.value) }))}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              >
                {data.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Start Time
              </label>
              <input
                type="time"
                required
                value={formState.startTime}
                onChange={(e) => setFormState((p) => ({ ...p, startTime: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm font-mono text-[var(--app-text-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                End Time
              </label>
              <input
                type="time"
                required
                value={formState.endTime}
                onChange={(e) => setFormState((p) => ({ ...p, endTime: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm font-mono text-[var(--app-text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Period Title (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Morning Circle & Phonics"
              value={formState.title}
              onChange={(e) => setFormState((p) => ({ ...p, title: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Class Period Announcement for Teacher
            </label>
            <textarea
              rows={2}
              placeholder="Write instructions or topic notes shown to the assigned teacher..."
              value={formState.announcementNote}
              onChange={(e) => setFormState((p) => ({ ...p, announcementNote: e.target.value }))}
              className="w-full p-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPeriodModalOpen(false);
                setEditingPeriod(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" isLoading={savePeriodMutation.isPending}>
              {editingPeriod
                ? 'Update Period'
                : formState.scheduleDates.length > 0
                  ? `Save to ${formState.scheduleDates.length} Dates`
                  : 'Save & Notify Teacher'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Quick-Setup 6 or 7 Periods Modal (Single or Multi-Date) */}
      <Modal
        open={generateModalOpen}
        onClose={() => setGenerateModalOpen(false)}
        title="Quick-Setup Daily Class Periods"
        subtitle="Automatically generate 6 or 7 periods with assigned subjects, teachers, and fixed time slots."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generateMutation.mutate(genForm);
          }}
          className="space-y-4"
        >
          {genForm.scheduleDates.length > 0 && (
            <div className="p-3 rounded-xl bg-[var(--app-accent-soft)] border border-[var(--app-accent)]/30 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--app-accent)]">
                  Generating for {genForm.scheduleDates.length} Selected Dates
                </span>
                <button
                  type="button"
                  onClick={() => setGenForm((p) => ({ ...p, scheduleDates: [] }))}
                  className="text-[11px] underline text-[var(--app-text-muted)] cursor-pointer"
                >
                  Single date instead
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {genForm.scheduleDates.map((d) => (
                  <span
                    key={d}
                    className="px-2 py-0.5 rounded bg-[var(--app-bg-surface)] text-[11px] font-mono border border-[var(--app-border)]"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {genForm.scheduleDates.length === 0 && (
              <div>
                <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                  Schedule Date
                </label>
                <input
                  type="date"
                  required
                  value={genForm.scheduleDate}
                  onChange={(e) => setGenForm((p) => ({ ...p, scheduleDate: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm font-mono text-[var(--app-text-primary)]"
                />
              </div>
            )}

            <div className={genForm.scheduleDates.length > 0 ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Class & Section
              </label>
              <select
                value={genForm.sectionId}
                onChange={(e) => setGenForm((p) => ({ ...p, sectionId: Number(e.target.value) }))}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              >
                {sectionOptions.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Daily Periods
              </label>
              <select
                value={genForm.periodCount}
                onChange={(e) =>
                  setGenForm((p) => ({ ...p, periodCount: Number(e.target.value) as 6 | 7 }))
                }
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              >
                <option value={6}>6 Periods</option>
                <option value={7}>7 Periods</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                First Period Start
              </label>
              <input
                type="time"
                required
                value={genForm.firstStartTime}
                onChange={(e) => setGenForm((p) => ({ ...p, firstStartTime: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm font-mono text-[var(--app-text-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Duration (mins)
              </label>
              <input
                type="number"
                min={20}
                max={90}
                value={genForm.durationMinutes}
                onChange={(e) =>
                  setGenForm((p) => ({ ...p, durationMinutes: Number(e.target.value) || 45 }))
                }
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm font-mono text-[var(--app-text-primary)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setGenerateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" isLoading={generateMutation.isPending}>
              {genForm.scheduleDates.length > 0
                ? `Generate for ${genForm.scheduleDates.length} Dates`
                : 'Generate Daily Timetable'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Modal */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete Class Period?"
        subtitle="This removes the scheduled period slot and any period attendance recorded for it."
      >
        {confirmDelete && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--app-text-secondary)]">
              Remove <strong>Period {confirmDelete.periodNumber}</strong> ({confirmDelete.startTime}–
              {confirmDelete.endTime}) for <strong>{confirmDelete.className} · Sec {confirmDelete.sectionName}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                isLoading={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(confirmDelete.id)}
              >
                Delete Period
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
