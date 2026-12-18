import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  PieChart as PieChartIcon,
  Search,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { apiClient } from '../../api/axios';
import { TableSkeleton } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';

interface StudentSummaryItem {
  studentId: number;
  rollNo: string;
  name: string;
  className: string;
  sectionName: string;
  count: number;
  dates: string[];
}

interface AnalyticsResponse {
  classes: { id: number; name: string }[];
  sections: { id: number; class_id: number; name: string }[];
  students: {
    id: number;
    rollNo: string;
    name: string;
    sectionId: number;
    className: string;
    sectionName: string;
  }[];
  selectedStudent: {
    id: number;
    rollNo: string;
    name: string;
    sectionId: number;
    className: string;
    sectionName: string;
    guardianName: string;
    guardianPhone: string;
  } | null;
  markedDates: string[];
  holidays: Record<string, string>;
  range: { startDate: string; endDate: string };
  summary: {
    totalDays: number;
    schoolDays: number;
    holidaysCount: number;
    weekendDaysCount: number;
    markedDays: number;
    presentCount: number;
    absentCount: number;
    unmarkedCount: number;
    attendancePct: number;
  };
  presentList: StudentSummaryItem[];
  absentList: StudentSummaryItem[];
  daily: {
    date: string;
    dayType: 'school' | 'weekend' | 'holiday';
    holidayName?: string;
    status: string;
    remark: string;
  }[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function StudentAnalyticsPage() {
  const today = todayISO();
  const [startDate, setStartDate] = useState<string>('2026-07-01');
  const [endDate, setEndDate] = useState<string>(today);
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calYear, setCalYear] = useState<number>(Number(today.slice(0, 4)));
  const [calMonth, setCalMonth] = useState<number>(Number(today.slice(5, 7)) - 1);

  const [classId, setClassId] = useState<string>('all');
  const [sectionId, setSectionId] = useState<string>('all');
  const [studentId, setStudentId] = useState<string>('all');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [studentDropdownOpen, setStudentDropdownOpen] = useState<boolean>(false);

  const [dayFilter, setDayFilter] = useState<'all' | 'school' | 'holiday'>('all');
  const [listModal, setListModal] = useState<'present' | 'absent' | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['student-analytics', classId, sectionId, studentId, startDate, endDate],
    queryFn: async () => {
      const params: Record<string, string> = {
        start_date: startDate,
        end_date: endDate,
        class_id: classId,
        section_id: sectionId,
        student_id: studentId || 'all',
      };
      const res = await apiClient.get<AnalyticsResponse>('/student-analytics', { params });
      return res.data;
    },
  });

  const markedDateSet = useMemo(() => new Set(data?.markedDates || []), [data?.markedDates]);

  const filteredSections = useMemo(() => {
    if (!data) return [];
    if (classId === 'all') return data.sections;
    return data.sections.filter((s) => s.class_id === Number(classId));
  }, [data, classId]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const allowedSecIds = new Set(filteredSections.map((s) => s.id));
    const q = studentSearch.trim().toLowerCase();
    return data.students.filter((st) => {
      const secMatch = sectionId !== 'all' ? st.sectionId === Number(sectionId) : allowedSecIds.has(st.sectionId);
      if (!secMatch) return false;
      if (!q) return true;
      return st.name.toLowerCase().includes(q) || st.rollNo.toLowerCase().includes(q);
    });
  }, [data, filteredSections, sectionId, studentSearch]);

  const pieData = useMemo(() => {
    if (!data) return [];
    const { presentCount, absentCount, markedDays } = data.summary;
    if (markedDays === 0) return [];
    return [
      { name: 'Present', value: presentCount, color: '#10b981' },
      { name: 'Absent', value: absentCount, color: '#ef4444' },
    ].filter((item) => item.value > 0);
  }, [data]);

  const displayedDays = useMemo(() => {
    if (!data) return [];
    if (dayFilter === 'school') return data.daily.filter((d) => d.dayType === 'school');
    if (dayFilter === 'holiday') return data.daily.filter((d) => d.dayType !== 'school');
    return data.daily;
  }, [data, dayFilter]);

  const calendarCells = useMemo(() => {
    const firstDow = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstDow; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(`${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    return cells;
  }, [calYear, calMonth]);

  const handleDateCellClick = (iso: string) => {
    if (!draftStart) {
      setDraftStart(iso);
      return;
    }
    if (iso < draftStart) {
      setStartDate(iso);
      setEndDate(draftStart);
    } else {
      setStartDate(draftStart);
      setEndDate(iso);
    }
    setDraftStart(null);
    setCalendarOpen(false);
  };

  if (isLoading) return <TableSkeleton rows={8} />;

  if (isError || !data) {
    return (
      <div className="p-6 rounded-xl border border-rose-500/30 bg-rose-500/10 text-sm text-rose-500">
        Unable to load student attendance analytics.
      </div>
    );
  }

  const selectCls =
    'h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs font-medium text-[var(--app-text-primary)]';

  const modalItems = listModal === 'present' ? data.presentList : data.absentList;

  const activeTitle = data.selectedStudent
    ? data.selectedStudent.name
    : classId !== 'all'
      ? `${data.classes.find((c) => c.id === Number(classId))?.name || 'Class'}${
          sectionId !== 'all'
            ? ` · Section ${data.sections.find((s) => s.id === Number(sectionId))?.name || ''}`
            : ' — All Sections'
        }`
      : 'All Classes — Attendance Summary';

  const activeSubtitle = data.selectedStudent
    ? `${data.selectedStudent.className} · Section ${data.selectedStudent.sectionName} · Roll ${data.selectedStudent.rollNo}`
    : `${filteredStudents.length} student(s) in selected scope`;

  return (
    <div className="space-y-6 pt-2">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)] flex items-center gap-2">
            <PieChartIcon className="h-6 w-6 text-[var(--app-accent)]" />
            <span>Student Analytics</span>
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Select any date range on the calendar and inspect Present vs. Absent percentages
          </p>
        </div>
      </div>

      {/* Date Range Calendar Picker + Class & Section Filters */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Premium Calendar Date Range Dropdown */}
          <div className="relative md:col-span-5">
            <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">
              Date Range Selection
            </label>
            <button
              type="button"
              onClick={() => setCalendarOpen((v) => !v)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] hover:border-[var(--app-accent)] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--app-text-primary)] transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <CalendarDays className="h-4 w-4 text-[var(--app-accent)] shrink-0" />
                <span>
                  {formatDisplayDate(startDate)} → {formatDisplayDate(endDate)}
                </span>
              </span>
              <ChevronDown className="h-4 w-4 text-[var(--app-text-muted)] shrink-0" />
            </button>

            {calendarOpen && (
              <div className="absolute left-0 top-full mt-2 z-50 w-80 sm:w-96 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl shadow-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth === 0) {
                        setCalMonth(11);
                        setCalYear((y) => y - 1);
                      } else {
                        setCalMonth((m) => m - 1);
                      }
                    }}
                    className="p-1.5 rounded-lg hover:bg-[var(--app-bg-subtle)] text-[var(--app-text-secondary)]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-sm font-bold text-[var(--app-text-primary)]">
                    {MONTH_NAMES[calMonth]} {calYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth === 11) {
                        setCalMonth(0);
                        setCalYear((y) => y + 1);
                      } else {
                        setCalMonth((m) => m + 1);
                      }
                    }}
                    className="p-1.5 rounded-lg hover:bg-[var(--app-bg-subtle)] text-[var(--app-text-secondary)]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[var(--app-text-muted)] mb-1">
                  {WEEKDAYS.map((w) => (
                    <div key={w} className="py-1">{w}</div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {calendarCells.map((iso, idx) => {
                    if (!iso) return <div key={`empty-${idx}`} />;
                    const dayNum = Number(iso.slice(8, 10));
                    const dow = new Date(`${iso}T00:00:00`).getDay();
                    const isWeekend = dow === 0 || dow === 6;
                    const holidayName = data.holidays[iso];
                    const isMarked = markedDateSet.has(iso);
                    const activeStart = draftStart || startDate;
                    const activeEnd = draftStart ? draftStart : endDate;
                    const isEdge = iso === activeStart || iso === activeEnd;
                    const isInRange = iso >= activeStart && iso <= activeEnd;

                    return (
                      <button
                        key={iso}
                        type="button"
                        title={holidayName || (isMarked ? 'Attendance marked' : isWeekend ? 'Weekly Off' : iso)}
                        onClick={() => handleDateCellClick(iso)}
                        className={`relative h-9 rounded-lg text-xs font-medium flex flex-col items-center justify-center transition-colors ${
                          isEdge
                            ? 'bg-[var(--app-accent)] text-white font-bold shadow-xs'
                            : isInRange
                              ? 'bg-[var(--app-accent)]/15 text-[var(--app-text-primary)]'
                              : holidayName
                                ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30'
                                : isWeekend
                                  ? 'text-[var(--app-text-muted)]/60'
                                  : isMarked
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                    : 'text-[var(--app-text-primary)] hover:bg-[var(--app-bg-subtle)]'
                        }`}
                      >
                        <span>{dayNum}</span>
                        <span className="flex gap-0.5 mt-0.5">
                          {isMarked && !isEdge && (
                            <span className="h-1 w-1 rounded-full bg-emerald-500" />
                          )}
                          {holidayName && !isEdge && (
                            <span className="h-1 w-1 rounded-full bg-purple-500" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 pt-3 border-t border-[var(--app-border)] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--app-text-muted)]">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" /> Marked
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-purple-500" /> Holiday
                    </span>
                  </div>
                  <span>
                    {draftStart ? 'Click end date' : 'Click start then end date'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">Class</label>
            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSectionId('all');
                setStudentId('all');
                setStudentSearch('');
                setStudentDropdownOpen(false);
              }}
              className={`${selectCls} w-full`}
            >
              <option value="all">All Classes</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">Section</label>
            <select
              value={sectionId}
              onChange={(e) => {
                setSectionId(e.target.value);
                setStudentId('all');
                setStudentSearch('');
                setStudentDropdownOpen(false);
              }}
              className={`${selectCls} w-full`}
            >
              <option value="all">All Sections</option>
              {filteredSections.map((s) => {
                const cls = data.classes.find((c) => c.id === s.class_id);
                return (
                  <option key={s.id} value={s.id}>
                    {cls ? `${cls.name} · Section ${s.name}` : `Section ${s.name}`}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Separate Wider Student Dropdown with Search Box */}
        <div className="relative pt-2 border-t border-[var(--app-border)]">
          <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">
            Select Student (Search by Name or Roll No)
          </label>
          <button
            type="button"
            onClick={() => setStudentDropdownOpen((v) => !v)}
            className="w-full h-11 px-3.5 rounded-xl bg-[var(--app-bg-subtle)] border border-[var(--app-border)] hover:border-[var(--app-accent)] flex items-center justify-between gap-3 text-sm font-medium text-[var(--app-text-primary)]"
          >
            <span className="truncate">
              {data.selectedStudent
                ? `${data.selectedStudent.rollNo} — ${data.selectedStudent.name} (${data.selectedStudent.className} · Sec ${data.selectedStudent.sectionName})`
                : `All Students (${filteredStudents.length} students)`}
            </span>
            <ChevronDown className="h-4 w-4 text-[var(--app-text-muted)] shrink-0" />
          </button>

          {studentDropdownOpen && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl shadow-xl p-3">
              <div className="relative mb-2">
                <Search className="h-4 w-4 text-[var(--app-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Type student name or roll no..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)]"
                />
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-[var(--app-divider)]">
                <button
                  type="button"
                  onClick={() => {
                    setStudentId('all');
                    setStudentDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs rounded-lg hover:bg-[var(--app-bg-subtle)] ${
                    studentId === 'all' ? 'font-bold text-[var(--app-accent)]' : 'text-[var(--app-text-primary)]'
                  }`}
                >
                  All Students (Class / Section Summary)
                </button>
                {filteredStudents.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setStudentId(String(st.id));
                      setStudentDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-[var(--app-bg-subtle)] ${
                      studentId === String(st.id)
                        ? 'font-bold text-[var(--app-accent)]'
                        : 'text-[var(--app-text-primary)]'
                    }`}
                  >
                    <span>
                      <span className="font-mono text-[var(--app-accent)] mr-2">{st.rollNo}</span>
                      {st.name}
                    </span>
                    <span className="text-[11px] text-[var(--app-text-muted)]">
                      {st.className} · Sec {st.sectionName}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Selected Student / Scope Title directly below dropdown */}
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-[var(--app-text-primary)]">{activeTitle}</h3>
              <p className="text-xs text-[var(--app-text-muted)]">{activeSubtitle}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Analytics Grid: Wider Pie Chart + Clickable Present/Absent KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Round 100% Pie Chart Card (wider: lg:col-span-6) */}
        <div className="lg:col-span-6 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--app-accent)]">
                <Sparkles className="h-3.5 w-3.5" />
                100% Attendance Breakdown
              </span>
              <h3 className="text-base font-bold text-[var(--app-text-primary)] mt-1">
                {activeTitle}
              </h3>
            </div>
            <div className="text-right shrink-0">
              <div className="text-2xl font-bold text-emerald-500 tabular-nums">
                {data.summary.attendancePct}%
              </div>
              <div className="text-[11px] text-[var(--app-text-muted)]">Present Rate</div>
            </div>
          </div>

          <div className="h-72 w-full mt-4">
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 10, right: 24, bottom: 10, left: 24 }}>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={92}
                    paddingAngle={2}
                    label={({ name, percent }) =>
                      `${name} ${Math.round((percent || 0) * 1000) / 10}%`
                    }
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, name) => [`${value ?? 0} mark(s)`, String(name ?? '')]}
                  />
                  <Legend verticalAlign="bottom" height={32} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[var(--app-text-muted)]">
                <Calendar className="h-8 w-8 mb-2 opacity-50" />
                No marked school-day attendance in this date range.
              </div>
            )}
          </div>
        </div>

        {/* Clickable KPI Cards (Only Present, Absent, School Days, Holidays & Offs) */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setListModal('present')}
            className="text-left bg-[var(--app-bg-surface)] border border-[var(--app-border)] hover:border-emerald-500 rounded-2xl p-5 shadow-sm transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold text-[var(--app-text-muted)]">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span>Present</span>
              </span>
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                View List →
              </span>
            </div>
            <div className="text-3xl font-bold text-[var(--app-text-primary)] mt-3 tabular-nums">
              {data.summary.presentCount}
            </div>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
              {data.summary.markedDays > 0
                ? `${Math.round((data.summary.presentCount / data.summary.markedDays) * 100)}% of marked days`
                : '0%'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setListModal('absent')}
            className="text-left bg-[var(--app-bg-surface)] border border-[var(--app-border)] hover:border-rose-500 rounded-2xl p-5 shadow-sm transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold text-[var(--app-text-muted)]">
                <XCircle className="h-4 w-4 text-rose-500" />
                <span>Absent</span>
              </span>
              <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                View List →
              </span>
            </div>
            <div className="text-3xl font-bold text-[var(--app-text-primary)] mt-3 tabular-nums">
              {data.summary.absentCount}
            </div>
            <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
              {data.summary.markedDays > 0
                ? `${Math.round((data.summary.absentCount / data.summary.markedDays) * 100)}% of marked days`
                : '0%'}
            </p>
          </button>

          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--app-text-muted)]">
              <UserCheck className="h-4 w-4 text-[var(--app-accent)]" />
              <span>School Days</span>
            </div>
            <div className="text-3xl font-bold text-[var(--app-text-primary)] mt-3 tabular-nums">
              {data.summary.schoolDays}
            </div>
            <p className="text-xs text-[var(--app-text-muted)] mt-1">
              {data.summary.markedDays} marked · {data.summary.unmarkedCount} unmarked
            </p>
          </div>

          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--app-text-muted)]">
              <Calendar className="h-4 w-4 text-purple-500" />
              <span>Holidays & Offs</span>
            </div>
            <div className="text-3xl font-bold text-[var(--app-text-primary)] mt-3 tabular-nums">
              {data.summary.holidaysCount + data.summary.weekendDaysCount}
            </div>
            <p className="text-xs text-[var(--app-text-muted)] mt-1">
              {data.summary.holidaysCount} school holidays · {data.summary.weekendDaysCount} Sat/Sun
            </p>
          </div>
        </div>
      </div>

      {/* Day-by-Day Log */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[var(--app-border)] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[var(--app-text-primary)]">
            Day-by-Day Attendance & Holiday Log ({displayedDays.length} days)
          </h3>
          <div className="inline-flex items-center gap-1 bg-[var(--app-bg-subtle)] p-1 rounded-lg">
            {(['all', 'school', 'holiday'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setDayFilter(f)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                  dayFilter === f
                    ? 'bg-[var(--app-bg-surface)] text-[var(--app-text-primary)] shadow-xs'
                    : 'text-[var(--app-text-muted)]'
                }`}
              >
                {f === 'all' ? 'All Days' : f === 'school' ? 'School Days' : 'Holidays & Weekends'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 bg-[var(--app-bg-subtle)] border-b border-[var(--app-border)] text-xs text-[var(--app-text-muted)]">
              <tr>
                <th className="py-2.5 px-5">Date</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5">Remarks / Holiday</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-divider)]">
              {displayedDays.map((d) => {
                const badgeCls =
                  d.status === 'present'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                    : d.status === 'absent'
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                      : d.status === 'holiday'
                        ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                        : 'bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)]';

                return (
                  <tr key={d.date} className="hover:bg-[var(--app-bg-hover)]/40">
                    <td className="py-2.5 px-5 font-mono text-xs text-[var(--app-text-primary)]">
                      {formatDisplayDate(d.date)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--app-text-secondary)] capitalize">
                      {d.dayType}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${badgeCls}`}>
                        {d.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-5 text-xs text-[var(--app-text-muted)]">
                      {d.remark || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Present / Absent Student List Modal */}
      <Modal
        open={!!listModal}
        onClose={() => setListModal(null)}
        title={listModal === 'present' ? 'Present Students List' : 'Absent Students List'}
      >
        <div className="space-y-3 max-h-96 overflow-y-auto">
          {modalItems.length === 0 ? (
            <p className="text-xs text-[var(--app-text-muted)] py-4 text-center">
              No {listModal} records found in this date range.
            </p>
          ) : (
            modalItems.map((item) => (
              <div
                key={item.studentId}
                className="p-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-bg-subtle)] flex items-start justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-[var(--app-text-primary)]">
                    <span className="font-mono text-xs text-[var(--app-accent)] mr-2">{item.rollNo}</span>
                    {item.name}
                  </div>
                  <div className="text-xs text-[var(--app-text-muted)]">
                    {item.className} · Section {item.sectionName}
                  </div>
                  <div className="text-[11px] text-[var(--app-text-secondary)] mt-1">
                    Dates: {item.dates.slice(0, 6).map(formatDisplayDate).join(', ')}
                    {item.dates.length > 6 ? ` +${item.dates.length - 6} more` : ''}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
                    listModal === 'present'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {item.count} day(s)
                </span>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
