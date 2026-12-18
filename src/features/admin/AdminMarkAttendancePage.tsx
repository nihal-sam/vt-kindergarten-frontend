import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, ClipboardCheck, Save, Users, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '../../api/axios';
import { Button } from '../../components/ui/Button';
import { TableSkeleton } from '../../components/ui/Feedback';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { todayISO } from '../../utils/formatDate';

type DailyStatus = 'present' | 'absent';

interface StudentRow {
  id: number;
  rollNo: string;
  name: string;
  sectionId: number;
  status: DailyStatus | null;
  remark: string;
}

interface TeacherRow {
  id: number;
  name: string;
  username: string;
  email: string;
  phone: string;
  isActive: boolean;
  status: DailyStatus | null;
  remark: string;
}

export function AdminMarkAttendancePage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'students' | 'teachers'>('students');
  const [date, setDate] = useState<string>(todayISO());
  const [classId, setClassId] = useState<string>('');

  const [studentEntries, setStudentEntries] = useState<
    Record<number, { status: DailyStatus | null; remark: string }>
  >({});
  const [teacherEntries, setTeacherEntries] = useState<
    Record<number, { status: DailyStatus | null; remark: string }>
  >({});

  const studentQuery = useQuery({
    queryKey: ['admin-daily-attendance', classId, date],
    queryFn: async () => {
      const params: Record<string, string> = { date };
      if (classId) params.class_id = classId;
      const res = await apiClient.get<{
        classes: { id: number; name: string; age_group: string }[];
        selectedClassId: number | null;
        date: string;
        students: StudentRow[];
      }>('/admin/daily-attendance', { params });
      return res.data;
    },
  });

  const teacherQuery = useQuery({
    queryKey: ['admin-teacher-attendance', date],
    queryFn: async () => {
      const res = await apiClient.get<{
        date: string;
        teachers: TeacherRow[];
      }>('/admin/teacher-attendance', { params: { date } });
      return res.data;
    },
  });

  useEffect(() => {
    if (!studentQuery.data) return;
    if (!classId && studentQuery.data.selectedClassId) {
      setClassId(String(studentQuery.data.selectedClassId));
    }
    const next: Record<number, { status: DailyStatus | null; remark: string }> = {};
    for (const st of studentQuery.data.students) {
      next[st.id] = { status: st.status, remark: st.remark || '' };
    }
    setStudentEntries(next);
  }, [studentQuery.data]);

  useEffect(() => {
    if (!teacherQuery.data) return;
    const next: Record<number, { status: DailyStatus | null; remark: string }> = {};
    for (const t of teacherQuery.data.teachers) {
      next[t.id] = { status: t.status, remark: t.remark || '' };
    }
    setTeacherEntries(next);
  }, [teacherQuery.data]);

  const saveStudentsMutation = useMutation({
    mutationFn: async () => {
      const students = studentQuery.data?.students || [];
      const entries = students.map((st) => ({
        student_id: st.id,
        status: studentEntries[st.id]?.status || 'present',
        remark: studentEntries[st.id]?.remark || '',
      }));
      const res = await apiClient.post<{ savedCount: number }>('/admin/daily-attendance', {
        class_id: Number(classId || studentQuery.data?.selectedClassId),
        date,
        entries,
      });
      return res.data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-daily-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['student-analytics'] });
      toast.success(`Saved daily attendance for ${res.savedCount} student(s).`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to save attendance')),
  });

  const saveTeachersMutation = useMutation({
    mutationFn: async () => {
      const teachers = teacherQuery.data?.teachers || [];
      const entries = teachers.map((t) => ({
        teacher_id: t.id,
        status: teacherEntries[t.id]?.status || 'present',
        remark: teacherEntries[t.id]?.remark || '',
      }));
      const res = await apiClient.post<{ savedCount: number }>('/admin/teacher-attendance', {
        date,
        entries,
      });
      return res.data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-teacher-attendance'] });
      toast.success(`Saved attendance for ${res.savedCount} teacher(s).`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to save teacher attendance')),
  });

  const studentCounts = useMemo(() => {
    const list = studentQuery.data?.students || [];
    let present = 0;
    let absent = 0;
    let unmarked = 0;
    for (const st of list) {
      const s = studentEntries[st.id]?.status;
      if (s === 'present') present += 1;
      else if (s === 'absent') absent += 1;
      else unmarked += 1;
    }
    return { present, absent, unmarked, total: list.length };
  }, [studentQuery.data?.students, studentEntries]);

  const teacherCounts = useMemo(() => {
    const list = teacherQuery.data?.teachers || [];
    let present = 0;
    let absent = 0;
    let unmarked = 0;
    for (const t of list) {
      const s = teacherEntries[t.id]?.status;
      if (s === 'present') present += 1;
      else if (s === 'absent') absent += 1;
      else unmarked += 1;
    }
    return { present, absent, unmarked, total: list.length };
  }, [teacherQuery.data?.teachers, teacherEntries]);

  const markAllStudentsPresent = () => {
    const list = studentQuery.data?.students || [];
    const next = { ...studentEntries };
    for (const st of list) {
      next[st.id] = { status: 'present', remark: next[st.id]?.remark || '' };
    }
    setStudentEntries(next);
  };

  const markAllTeachersPresent = () => {
    const list = teacherQuery.data?.teachers || [];
    const next = { ...teacherEntries };
    for (const t of list) {
      next[t.id] = { status: 'present', remark: next[t.id]?.remark || '' };
    }
    setTeacherEntries(next);
  };

  return (
    <div className="space-y-6 pt-2">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)] flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-[var(--app-accent)]" />
            <span>Mark Daily Attendance</span>
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Direct day-only attendance marking for Students (by Class) and Teachers — no teacher assignment required
          </p>
        </div>

        <div className="inline-flex items-center gap-1 bg-[var(--app-bg-surface)] border border-[var(--app-border)] p-1 rounded-xl shadow-xs">
          <button
            type="button"
            onClick={() => setTab('students')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              tab === 'students'
                ? 'bg-[var(--app-accent)] text-white shadow-xs'
                : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-subtle)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Students Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('teachers')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              tab === 'teachers'
                ? 'bg-[var(--app-accent)] text-white shadow-xs'
                : 'text-[var(--app-text-secondary)] hover:bg-[var(--app-bg-subtle)]'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>Teachers Attendance</span>
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          {tab === 'students' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">
                Select Class
              </label>
              <select
                value={classId || String(studentQuery.data?.selectedClassId || '')}
                onChange={(e) => setClassId(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs font-semibold text-[var(--app-text-primary)] min-w-44"
              >
                {(studentQuery.data?.classes || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.age_group})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-[var(--app-text-muted)] mb-1">
              Attendance Date (Day)
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs font-semibold text-[var(--app-text-primary)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'students' ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={markAllStudentsPresent}>
                <CheckCheck className="h-4 w-4" />
                <span>Mark All Present</span>
              </Button>
              <Button
                type="button"
                size="sm"
                isLoading={saveStudentsMutation.isPending}
                disabled={studentCounts.total === 0 || studentCounts.unmarked > 0}
                onClick={() => saveStudentsMutation.mutate()}
              >
                <Save className="h-4 w-4" />
                <span>Save Student Attendance</span>
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" size="sm" onClick={markAllTeachersPresent}>
                <CheckCheck className="h-4 w-4" />
                <span>Mark All Present</span>
              </Button>
              <Button
                type="button"
                size="sm"
                isLoading={saveTeachersMutation.isPending}
                disabled={teacherCounts.total === 0 || teacherCounts.unmarked > 0}
                onClick={() => saveTeachersMutation.mutate()}
              >
                <Save className="h-4 w-4" />
                <span>Save Teacher Attendance</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Students List */}
      {tab === 'students' && (
        studentQuery.isLoading ? (
          <TableSkeleton rows={6} />
        ) : (
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 py-3 bg-[var(--app-bg-subtle)] border-b border-[var(--app-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--app-text-primary)]">
                Total: {studentCounts.total} students
              </span>
              <div className="flex items-center gap-4 font-semibold">
                <span className="text-emerald-600 dark:text-emerald-400">Present: {studentCounts.present}</span>
                <span className="text-rose-600 dark:text-rose-400">Absent: {studentCounts.absent}</span>
                {studentCounts.unmarked > 0 && (
                  <span className="text-amber-600 dark:text-amber-400">Unmarked: {studentCounts.unmarked}</span>
                )}
              </div>
            </div>

            <div className="divide-y divide-[var(--app-divider)]">
              {(studentQuery.data?.students || []).length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--app-text-muted)]">
                  No students enrolled in this class yet.
                </div>
              ) : (
                (studentQuery.data?.students || []).map((st) => {
                  const entry = studentEntries[st.id] || { status: null, remark: '' };
                  return (
                    <div
                      key={st.id}
                      className={`p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        !entry.status ? 'bg-amber-500/5 border-l-4 border-l-amber-500' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-[var(--app-accent)] w-20">
                          {st.rollNo}
                        </span>
                        <span className="text-sm font-semibold text-[var(--app-text-primary)]">
                          {st.name}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setStudentEntries((prev) => ({
                              ...prev,
                              [st.id]: { status: 'present', remark: prev[st.id]?.remark || '' },
                            }))
                          }
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            entry.status === 'present'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-[var(--app-bg-subtle)] text-[var(--app-text-secondary)] border-[var(--app-border)] hover:border-emerald-500'
                          }`}
                        >
                          Present
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setStudentEntries((prev) => ({
                              ...prev,
                              [st.id]: { status: 'absent', remark: prev[st.id]?.remark || '' },
                            }))
                          }
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            entry.status === 'absent'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-[var(--app-bg-subtle)] text-[var(--app-text-secondary)] border-[var(--app-border)] hover:border-rose-500'
                          }`}
                        >
                          Absent
                        </button>
                        <input
                          type="text"
                          placeholder="Remark (optional)"
                          value={entry.remark}
                          onChange={(e) =>
                            setStudentEntries((prev) => ({
                              ...prev,
                              [st.id]: { status: prev[st.id]?.status || null, remark: e.target.value },
                            }))
                          }
                          className="h-8 px-2.5 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)] w-44"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )
      )}

      {/* Teachers List */}
      {tab === 'teachers' && (
        teacherQuery.isLoading ? (
          <TableSkeleton rows={5} />
        ) : (
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 py-3 bg-[var(--app-bg-subtle)] border-b border-[var(--app-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--app-text-primary)]">
                Total: {teacherCounts.total} teacher(s)
              </span>
              <div className="flex items-center gap-4 font-semibold">
                <span className="text-emerald-600 dark:text-emerald-400">Present: {teacherCounts.present}</span>
                <span className="text-rose-600 dark:text-rose-400">Absent: {teacherCounts.absent}</span>
              </div>
            </div>

            <div className="divide-y divide-[var(--app-divider)]">
              {(teacherQuery.data?.teachers || []).length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--app-text-muted)]">
                  No teachers added yet. Add teachers in <strong>People &amp; CSV</strong> to mark teacher attendance.
                </div>
              ) : (
                (teacherQuery.data?.teachers || []).map((t) => {
                  const entry = teacherEntries[t.id] || { status: null, remark: '' };
                  return (
                    <div
                      key={t.id}
                      className={`p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        !entry.status ? 'bg-amber-500/5 border-l-4 border-l-amber-500' : ''
                      }`}
                    >
                      <div>
                        <div className="text-sm font-semibold text-[var(--app-text-primary)]">{t.name}</div>
                        <div className="text-xs text-[var(--app-text-muted)]">
                          @{t.username} · {t.phone}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setTeacherEntries((prev) => ({
                              ...prev,
                              [t.id]: { status: 'present', remark: prev[t.id]?.remark || '' },
                            }))
                          }
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            entry.status === 'present'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-[var(--app-bg-subtle)] text-[var(--app-text-secondary)] border-[var(--app-border)] hover:border-emerald-500'
                          }`}
                        >
                          Present
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setTeacherEntries((prev) => ({
                              ...prev,
                              [t.id]: { status: 'absent', remark: prev[t.id]?.remark || '' },
                            }))
                          }
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            entry.status === 'absent'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-[var(--app-bg-subtle)] text-[var(--app-text-secondary)] border-[var(--app-border)] hover:border-rose-500'
                          }`}
                        >
                          Absent
                        </button>
                        <input
                          type="text"
                          placeholder="Remark (optional)"
                          value={entry.remark}
                          onChange={(e) =>
                            setTeacherEntries((prev) => ({
                              ...prev,
                              [t.id]: { status: prev[t.id]?.status || null, remark: e.target.value },
                            }))
                          }
                          className="h-8 px-2.5 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)] w-44"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
}
