import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { teacherApi } from '../../api/teacher.api';
import { useAuth } from '../../auth/AuthContext';
import { formatMonthYear, getDaysInMonth } from '../../utils/formatDate';
import { exportToCsv } from '../../utils/csv';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { TableSkeleton } from '../../components/ui/Feedback';
import type { AttendanceStatus } from '../../types/school';

const statusLetter: Record<AttendanceStatus, { letter: string; cls: string }> = {
  present: { letter: 'P', cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/18 border border-emerald-500/35' },
  absent: { letter: 'A', cls: 'text-rose-700 dark:text-rose-300 bg-rose-500/18 border border-rose-500/35' },
  late: { letter: 'L', cls: 'text-amber-700 dark:text-amber-300 bg-amber-500/18 border border-amber-500/35' },
  excused: { letter: 'E', cls: 'text-sky-700 dark:text-sky-300 bg-sky-500/18 border border-sky-500/35' },
};

export function MonthlyRegisterPage() {
  const { user } = useAuth();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selectedSectionId, setSelectedSectionId] = useState<number | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['teacher-register', user?.id, selectedSectionId, year, month],
    queryFn: () => teacherApi.getMonthlyRegister(user!.id, selectedSectionId, year, month),
    enabled: Boolean(user),
  });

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

  if (isLoading) {
    return <TableSkeleton rows={7} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load monthly register.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the school server connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const daysCount = getDaysInMonth(year, month);
  const daysArray = Array.from({ length: daysCount }, (_, i) => i + 1);
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const handleExportRegister = () => {
    const activeSec = data.sections.find((s) => s.section.id === data.selectedSectionId);
    const label = activeSec
      ? `${activeSec.classInfo.name}-${activeSec.section.name}`
      : 'section';
    const headers = ['Roll No', 'Student Name', ...daysArray.map((d) => String(d)), 'Monthly %'];
    const rows = data.students.map((st) => {
      const studentRecs = data.records.filter((r) => r.studentId === st.id);
      const dayCells = daysArray.map((d) => {
        const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
        const rec = studentRecs.find((r) => r.date === iso);
        return rec ? statusLetter[rec.status].letter : '-';
      });
      const attended = studentRecs.filter(
        (r) => r.status === 'present' || r.status === 'late'
      ).length;
      const pct = studentRecs.length > 0 ? Math.round((attended / studentRecs.length) * 100) : 100;
      return [st.rollNo, st.name, ...dayCells, `${pct}%`];
    });
    exportToCsv(`register-${label}-${monthPrefix}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={data.selectedSectionId}
            onChange={(e) => setSelectedSectionId(Number(e.target.value))}
            className="h-9 px-3 rounded-lg bg-[var(--app-bg-surface)] border border-[var(--app-border)] text-xs font-medium text-[var(--app-text-primary)]"
          >
            {data.sections.map((s) => (
              <option key={s.section.id} value={s.section.id}>
                {s.classInfo.name} · Section {s.section.name}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-lg px-2 h-9">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="h-7 w-7 inline-flex items-center justify-center rounded text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-medium text-[var(--app-text-primary)] px-2 min-w-32 text-center">
              {formatMonthYear(year, month)}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="h-7 w-7 inline-flex items-center justify-center rounded text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <Button variant="outline" size="sm" onClick={handleExportRegister}>
          <Download className="h-4 w-4" />
          <span>Export CSV Register</span>
        </Button>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--app-text-muted)]">
        <span>Legend:</span>
        <span className="font-mono"><strong className="text-emerald-600 dark:text-emerald-400">P</strong> Present</span>
        <span className="font-mono"><strong className="text-rose-600 dark:text-rose-400">A</strong> Absent</span>
        <span className="font-mono"><strong className="text-amber-600 dark:text-amber-400">L</strong> Late</span>
        <span className="font-mono"><strong className="text-sky-600 dark:text-sky-400">E</strong> Excused</span>
      </div>

      {/* 31-day Grid */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)]">
                <th className="py-2.5 px-4 sticky left-0 bg-[var(--app-bg-subtle)] z-10 min-w-44">
                  Student
                </th>
                {daysArray.map((day) => (
                  <th
                    key={day}
                    className="py-2.5 px-1 text-center font-mono tabular-nums min-w-7"
                  >
                    {day}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right font-semibold">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-divider)]">
              {data.students.map((st) => {
                const studentRecs = data.records.filter((r) => r.studentId === st.id);
                const attended = studentRecs.filter(
                  (r) => r.status === 'present' || r.status === 'late'
                ).length;
                const pct =
                  studentRecs.length > 0
                    ? Math.round((attended / studentRecs.length) * 100)
                    : 100;

                return (
                  <tr key={st.id} className="hover:bg-[var(--app-bg-hover)]/50">
                    <td className="py-2.5 px-4 sticky left-0 bg-[var(--app-bg-surface)] z-10 border-r border-[var(--app-divider)]">
                      <div className="font-medium text-[var(--app-text-primary)]">{st.name}</div>
                      <div className="font-mono text-[10px] text-[var(--app-text-muted)]">{st.rollNo}</div>
                    </td>
                    {daysArray.map((day) => {
                      const iso = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                      const rec = studentRecs.find((r) => r.date === iso);
                      if (!rec) {
                        return (
                          <td key={day} className="py-2 px-1 text-center text-[var(--app-border-strong)]">
                            ·
                          </td>
                        );
                      }
                      const badge = statusLetter[rec.status];
                      return (
                        <td key={day} className="py-1.5 px-0.5 text-center">
                          <span
                            title={`${iso}: ${rec.status}${rec.remark ? ` — ${rec.remark}` : ''}`}
                            className={`inline-flex items-center justify-center w-6 h-6 rounded font-mono font-semibold ${badge.cls}`}
                          >
                            {badge.letter}
                          </span>
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-300">
                      {pct}%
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
