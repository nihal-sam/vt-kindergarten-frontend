import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  PieChart as PieChartIcon,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { apiClient } from '../../api/axios';
import { TableSkeleton } from '../../components/ui/Feedback';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';

type RangePreset = 'day' | '1m' | '6m' | '1y' | 'months';

interface AnalyticsResponse {
  classes: { id: number; name: string }[];
  sections: { id: number; class_id: number; name: string }[];
  students: { id: number; rollNo: string; name: string; sectionId: number }[];
  selectedStudent: {
    id: number;
    rollNo: string;
    name: string;
    sectionId: number;
    guardianName: string;
    guardianPhone: string;
  } | null;
  range: { startDate: string; endDate: string };
  summary: {
    totalDays: number;
    schoolDays: number;
    holidaysCount: number;
    weekendDaysCount: number;
    markedDays: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    excusedCount: number;
    unmarkedCount: number;
    attendancePct: number;
  };
  daily: {
    date: string;
    dayType: 'school' | 'weekend' | 'holiday';
    holidayName?: string;
    status: string;
    remark: string;
  }[];
}

const MONTH_OPTIONS = [
  { value: '2026-01', label: 'January 2026', lastDay: '31' },
  { value: '2026-02', label: 'February 2026', lastDay: '28' },
  { value: '2026-03', label: 'March 2026', lastDay: '31' },
  { value: '2026-04', label: 'April 2026', lastDay: '30' },
  { value: '2026-05', label: 'May 2026', lastDay: '31' },
  { value: '2026-06', label: 'June 2026', lastDay: '30' },
  { value: '2026-07', label: 'July 2026', lastDay: '31' },
  { value: '2026-08', label: 'August 2026', lastDay: '31' },
  { value: '2026-09', label: 'September 2026', lastDay: '30' },
  { value: '2026-10', label: 'October 2026', lastDay: '31' },
  { value: '2026-11', label: 'November 2026', lastDay: '30' },
  { value: '2026-12', label: 'December 2026', lastDay: '31' },
];

const PIE_COLORS = {
  Present: '#10b981',
  Late: '#f59e0b',
  Absent: '#ef4444',
  Excused: '#0ea5e9',
};

export function StudentAnalyticsPage() {
  const today = todayISO();
  const [preset, setPreset] = useState<RangePreset>('6m');
  const [singleDate, setSingleDate] = useState<string>(today);
  const [fromMonth, setFromMonth] = useState<string>('2026-07');
  const [toMonth, setToMonth] = useState<string>('2026-12');
  const [classId, setClassId] = useState<string>('all');
  const [sectionId, setSectionId] = useState<string>('all');
  const [studentId, setStudentId] = useState<string>('all');
  const [dayFilter, setDayFilter] = useState<'all' | 'school' | 'holiday'>('all');

  const { startDate, endDate } = useMemo(() => {
    if (preset === 'day') {
      return { startDate: singleDate, endDate: singleDate };
    }
    if (preset === '1m') {
      const ym = today.slice(0, 7);
      return { startDate: `${ym}-01`, endDate: today };
    }
    if (preset === '6m') {
      return { startDate: '2026-07-01', endDate: today };
    }
    if (preset === '1y') {
      return { startDate: '2026-01-01', endDate: today };
    }
    const startM = fromMonth <= toMonth ? fromMonth : toMonth;
    const endM = fromMonth <= toMonth ? toMonth : fromMonth;
    const endMeta = MONTH_OPTIONS.find((m) => m.value === endM);
    const rawEnd = `${endM}-${endMeta?.lastDay || '30'}`;
    return {
      startDate: `${startM}-01`,
      endDate: rawEnd > today && endM === today.slice(0, 7) ? today : rawEnd,
    };
  }, [preset, singleDate, fromMonth, toMonth, today]);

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

  const filteredSections = useMemo(() => {
    if (!data) return [];
    if (classId === 'all') return data.sections;
    return data.sections.filter((s) => s.class_id === Number(classId));
  }, [data, classId]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const allowedSecIds = new Set(filteredSections.map((s) => s.id));
    return data.students.filter((st) => {
      if (sectionId !== 'all') return st.sectionId === Number(sectionId);
      return allowedSecIds.has(st.sectionId);
    });
  }, [data, filteredSections, sectionId]);

  const pieData = useMemo(() => {
    if (!data) return [];
    const { presentCount, lateCount, absentCount, excusedCount, markedDays } = data.summary;
    if (markedDays === 0) return [];
    const raw = [
      { name: 'Present', value: presentCount, color: PIE_COLORS.Present },
      { name: 'Late', value: lateCount, color: PIE_COLORS.Late },
      { name: 'Absent', value: absentCount, color: PIE_COLORS.Absent },
      { name: 'Excused', value: excusedCount, color: PIE_COLORS.Excused },
    ].filter((item) => item.value > 0);

    return raw.map((item) => ({
      ...item,
      pct: Math.round((item.value / markedDays) * 1000) / 10,
    }));
  }, [data]);

  const displayedDays = useMemo(() => {
    if (!data) return [];
    if (dayFilter === 'school') return data.daily.filter((d) => d.dayType === 'school');
    if (dayFilter === 'holiday') return data.daily.filter((d) => d.dayType !== 'school');
    return data.daily;
  }, [data, dayFilter]);

  if (isLoading) {
    return <TableSkeleton rows={8} />;
  }

  if (isError || !data) {
    return (
      <div className="p-6 rounded-xl border border-rose-500/30 bg-rose-500/10 text-sm text-rose-500">
        Unable to load student attendance analytics.
      </div>
    );
  }

  const selectCls =
    'h-9 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs font-medium text-[var(--app-text-primary)]';

  return (
    <div className="space-y-6 pt-2">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)] flex items-center gap-2">
            <PieChartIcon className="h-6 w-6 text-[var(--app-accent)]" />
            <span>Student Attendance Analytics</span>
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Individual student attendance breakdown with round 100% pie chart, holidays & custom month ranges
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1.5 bg-[var(--app-bg-surface)] border border-[var(--app-border)] p-1 rounded-xl shadow-xs">
          {(
            [
              { id: 'day', label: 'Single Day' },
              { id: '1m', label: '1 Month' },
              { id: '6m', label: '6 Months (Jul–Dec)' },
              { id: '1y', label: '1 Year' },
              { id: 'months', label: 'Month Range' },
            ] as { id: RangePreset; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPreset(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                preset === tab.id
                  ? 'bg-[var(--app-accent)] text-white shadow-xs'
                  : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-subtle)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters Card */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">Class</label>
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setSectionId('all');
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

        <div>
          <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">Section</label>
          <select
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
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

        <div>
          <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">Student</label>
          <select
            value={studentId || 'all'}
            onChange={(e) => setStudentId(e.target.value)}
            className={`${selectCls} w-full`}
          >
            <option value="all">All Students (Class / Section)</option>
            {filteredStudents.map((st) => (
              <option key={st.id} value={st.id}>
                {st.rollNo} — {st.name}
              </option>
            ))}
          </select>
        </div>

        {preset === 'day' ? (
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">Select Date</label>
            <input
              type="date"
              value={singleDate}
              onChange={(e) => setSingleDate(e.target.value)}
              className={`${selectCls} w-full`}
            />
          </div>
        ) : preset === 'months' ? (
          <>
            <div>
              <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">From Month</label>
              <select
                value={fromMonth}
                onChange={(e) => setFromMonth(e.target.value)}
                className={`${selectCls} w-full`}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">To Month</label>
              <select
                value={toMonth}
                onChange={(e) => setToMonth(e.target.value)}
                className={`${selectCls} w-full`}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <div className="lg:col-span-2 flex items-end">
            <div className="w-full h-9 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] flex items-center gap-2 text-xs text-[var(--app-text-secondary)]">
              <CalendarDays className="h-4 w-4 text-[var(--app-accent)] shrink-0" />
              <span>
                Range: <strong>{formatDisplayDate(startDate)}</strong> → <strong>{formatDisplayDate(endDate)}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Analytics Grid: Pie Chart + KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Round 100% Pie Chart Card */}
        <div className="lg:col-span-5 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--app-accent)]">
                <Sparkles className="h-3.5 w-3.5" />
                100% Attendance Breakdown
              </span>
              <h3 className="text-lg font-bold text-[var(--app-text-primary)] mt-1">
                {data.selectedStudent
                  ? data.selectedStudent.name
                  : classId !== 'all'
                    ? `${data.classes.find((c) => c.id === Number(classId))?.name || 'Class'} Summary`
                    : 'All Classes Summary'}
              </h3>
              {data.selectedStudent ? (
                <p className="text-xs text-[var(--app-text-muted)]">
                  Roll {data.selectedStudent.rollNo} · Guardian: {data.selectedStudent.guardianName}
                </p>
              ) : (
                <p className="text-xs text-[var(--app-text-muted)]">
                  {filteredStudents.length} student(s) aggregated
                </p>
              )}
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-emerald-500 tabular-nums">
                {data.summary.attendancePct}%
              </div>
              <div className="text-[11px] text-[var(--app-text-muted)]">Overall Rate</div>
            </div>
          </div>

          <div className="h-72 w-full mt-4 relative">
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={98}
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
                    formatter={(value, name) => [`${value ?? 0} day(s)`, String(name ?? '')]}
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

        {/* KPI Summary Cards */}
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--app-text-muted)]">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span>Present</span>
            </div>
            <div className="text-2xl font-bold text-[var(--app-text-primary)] mt-2 tabular-nums">
              {data.summary.presentCount}
            </div>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
              {data.summary.markedDays > 0
                ? `${Math.round((data.summary.presentCount / data.summary.markedDays) * 100)}% of marked days`
                : '0%'}
            </p>
          </div>

          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--app-text-muted)]">
              <Clock className="h-4 w-4 text-amber-500" />
              <span>Late</span>
            </div>
            <div className="text-2xl font-bold text-[var(--app-text-primary)] mt-2 tabular-nums">
              {data.summary.lateCount}
            </div>
            <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
              {data.summary.markedDays > 0
                ? `${Math.round((data.summary.lateCount / data.summary.markedDays) * 100)}% of marked days`
                : '0%'}
            </p>
          </div>

          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--app-text-muted)]">
              <XCircle className="h-4 w-4 text-rose-500" />
              <span>Absent</span>
            </div>
            <div className="text-2xl font-bold text-[var(--app-text-primary)] mt-2 tabular-nums">
              {data.summary.absentCount}
            </div>
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
              {data.summary.markedDays > 0
                ? `${Math.round((data.summary.absentCount / data.summary.markedDays) * 100)}% of marked days`
                : '0%'}
            </p>
          </div>

          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--app-text-muted)]">
              <ShieldCheck className="h-4 w-4 text-sky-500" />
              <span>Excused Leave</span>
            </div>
            <div className="text-2xl font-bold text-[var(--app-text-primary)] mt-2 tabular-nums">
              {data.summary.excusedCount}
            </div>
            <p className="text-[11px] text-sky-600 dark:text-sky-400 mt-1">
              Approved leave days
            </p>
          </div>

          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--app-text-muted)]">
              <UserCheck className="h-4 w-4 text-[var(--app-accent)]" />
              <span>School Days</span>
            </div>
            <div className="text-2xl font-bold text-[var(--app-text-primary)] mt-2 tabular-nums">
              {data.summary.schoolDays}
            </div>
            <p className="text-[11px] text-[var(--app-text-muted)] mt-1">
              {data.summary.markedDays} marked · {data.summary.unmarkedCount} unmarked
            </p>
          </div>

          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--app-text-muted)]">
              <Calendar className="h-4 w-4 text-purple-500" />
              <span>Holidays & Offs</span>
            </div>
            <div className="text-2xl font-bold text-[var(--app-text-primary)] mt-2 tabular-nums">
              {data.summary.holidaysCount + data.summary.weekendDaysCount}
            </div>
            <p className="text-[11px] text-[var(--app-text-muted)] mt-1">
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
                    : d.status === 'late'
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : d.status === 'absent'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        : d.status === 'excused'
                          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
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
    </div>
  );
}
