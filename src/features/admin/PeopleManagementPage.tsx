import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, FileSpreadsheet, KeyRound, Pencil, Plus, Search, Trash2, Upload, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '../../api/admin.api';
import {
  parseStudentCsv,
  SAMPLE_STUDENT_CSV,
  type ParsedStudentCsvRow,
} from '../../utils/csv';
import { applyLaravelErrorsToForm, extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TableSkeleton } from '../../components/ui/Feedback';
import { useAppearance } from '../../context/AppearanceContext';
import type { User } from '../../types/school';

const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username must be at most 32 characters')
  .regex(/^[a-zA-Z0-9._@-]+$/, 'Use letters, numbers, dots, underscores, hyphens, or @ only');

const teacherSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  username: usernameSchema,
  email: z.string().email('Valid email required'),
  phone: z.string().min(7, 'Phone is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  subjectSpecialty: z.string().optional(),
});

const studentSchema = z.object({
  rollNo: z.string().min(3, 'Roll number is required'),
  name: z.string().min(2, 'Student name is required'),
  sectionId: z.string().min(1, 'Select a section'),
  guardianName: z.string().min(2, 'Guardian name is required'),
  guardianPhone: z.string().min(7, 'Guardian phone is required'),
  parentId: z.string().optional(),
});

const parentSchema = z.object({
  name: z.string().min(2, 'Parent name is required'),
  username: usernameSchema,
  email: z.string().email('Valid email required'),
  phone: z.string().min(7, 'Phone number is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export function PeopleManagementPage() {
  const { activeColor } = useAppearance();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'students' | 'teachers' | 'parents'>('students');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('all');

  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [parentModalOpen, setParentModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [linkModalParent, setLinkModalParent] = useState<User | null>(null);
  const [selectedChildIds, setSelectedChildIds] = useState<number[]>([]);
  const [editTarget, setEditTarget] = useState<
    | { kind: 'student'; id: number; name: string; rollNo: string; sectionId: number; guardianName: string; guardianPhone: string }
    | { kind: 'teacher'; id: number; name: string; email: string; phone: string; subjectSpecialty: string; password: string }
    | { kind: 'parent'; id: number; name: string; email: string; phone: string; password: string }
    | null
  >(null);
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);
  const [showParentPassword, setShowParentPassword] = useState(false);

  const [csvRawText, setCsvRawText] = useState('');
  const [parsedCsvRows, setParsedCsvRows] = useState<ParsedStudentCsvRow[]>([]);

  useEffect(() => {
    if (searchParams.get('action') === 'add-student') {
      setActiveTab('students');
      setStudentModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-people'],
    queryFn: () => adminApi.getPeople(),
  });

  const teacherForm = useForm<z.infer<typeof teacherSchema>>({
    resolver: zodResolver(teacherSchema),
  });
  const studentForm = useForm<z.infer<typeof studentSchema>>({
    resolver: zodResolver(studentSchema),
  });
  const parentForm = useForm<z.infer<typeof parentSchema>>({
    resolver: zodResolver(parentSchema),
  });

  const createTeacherMutation = useMutation({
    mutationFn: adminApi.createTeacher,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      teacherForm.reset();
      setTeacherModalOpen(false);
      toast.success(
        `Teacher created! Sign-in username: @${created.username} (or ${created.email}).`
      );
    },
    onError: (err) => {
      const mapped = applyLaravelErrorsToForm(err, teacherForm.setError);
      if (!mapped) toast.error(extractApiErrorMessage(err));
    },
  });

  const toggleTeacherMutation = useMutation({
    mutationFn: (id: number) => adminApi.toggleTeacherActive(id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      toast.success(`${updated.name} marked as ${updated.isActive ? 'Active' : 'Inactive'}.`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to update teacher status')),
  });

  const updatePersonMutation = useMutation({
    mutationFn: async () => {
      if (!editTarget) return;
      if (editTarget.kind === 'student') {
        await adminApi.updateStudent(editTarget.id, {
          name: editTarget.name,
          rollNo: editTarget.rollNo,
          sectionId: editTarget.sectionId,
          guardianName: editTarget.guardianName,
          guardianPhone: editTarget.guardianPhone,
        });
      } else if (editTarget.kind === 'teacher') {
        await adminApi.updateTeacher(editTarget.id, {
          name: editTarget.name,
          email: editTarget.email,
          phone: editTarget.phone,
          subjectSpecialty: editTarget.subjectSpecialty,
          password: editTarget.password || undefined,
        });
      } else {
        await adminApi.updateParent(editTarget.id, {
          name: editTarget.name,
          email: editTarget.email,
          phone: editTarget.phone,
          password: editTarget.password || undefined,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      setEditTarget(null);
      toast.success('Record updated.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to update record')),
  });

  const deletePersonMutation = useMutation({
    mutationFn: async (target: { kind: 'student' | 'teacher' | 'parent'; id: number }) => {
      if (target.kind === 'student') await adminApi.deleteStudent(target.id);
      else if (target.kind === 'teacher') await adminApi.deleteTeacher(target.id);
      else await adminApi.deleteParent(target.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      toast.success('Record deleted.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to delete record')),
  });

  const createStudentMutation = useMutation({
    mutationFn: adminApi.createStudent,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      studentForm.reset();
      setStudentModalOpen(false);
      toast.success('Student admitted and assigned.');
    },
    onError: (err) => {
      const mapped = applyLaravelErrorsToForm(err, studentForm.setError);
      if (!mapped) toast.error(extractApiErrorMessage(err));
    },
  });

  const bulkImportMutation = useMutation({
    mutationFn: adminApi.bulkImportStudents,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      setCsvModalOpen(false);
      setCsvRawText('');
      setParsedCsvRows([]);
      toast.success(
        `Imported ${res.importedCount} student(s)${
          res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicate roll numbers skipped)` : ''
        }.`
      );
    },
    onError: (err) => toast.error(extractApiErrorMessage(err)),
  });

  const createParentMutation = useMutation({
    mutationFn: adminApi.createParent,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      parentForm.reset();
      setSelectedChildIds([]);
      setParentModalOpen(false);
      toast.success(
        `Parent created! Sign-in username: @${created.username} (or ${created.email}).`
      );
    },
    onError: (err) => {
      const mapped = applyLaravelErrorsToForm(err, parentForm.setError);
      if (!mapped) toast.error(extractApiErrorMessage(err));
    },
  });

  const linkChildrenMutation = useMutation({
    mutationFn: ({ parentId, childIds }: { parentId: number; childIds: number[] }) =>
      adminApi.linkParentChildren(parentId, childIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-people'] });
      setLinkModalParent(null);
      toast.success('Parent-child links updated.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to link children')),
  });

  const sectionLabelMap = useMemo(() => {
    const map = new Map<number, string>();
    if (!data) return map;
    for (const sec of data.sections) {
      const cls = data.classes.find((c) => c.id === sec.classId);
      map.set(sec.id, `${cls?.name || 'Class'} · Sec ${sec.name}`);
    }
    return map;
  }, [data]);

  const handleCsvTextChange = (text: string) => {
    setCsvRawText(text);
    if (data) {
      setParsedCsvRows(parseStudentCsv(text, data.classes, data.sections));
    }
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      handleCsvTextChange(text);
    };
    reader.readAsText(file);
  };

  if (isLoading) {
    return <TableSkeleton rows={6} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load people directory.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the Laravel API connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const q = searchQuery.trim().toLowerCase();

  const filteredStudents = data.students.filter((st) => {
    const matchesSearch =
      !q ||
      st.name.toLowerCase().includes(q) ||
      st.rollNo.toLowerCase().includes(q) ||
      st.guardianName.toLowerCase().includes(q);
    const matchesSection =
      sectionFilter === 'all' || st.sectionId === Number(sectionFilter);
    return matchesSearch && matchesSection;
  });

  const filteredTeachers = data.teachers.filter(
    (t) =>
      !q ||
      t.name.toLowerCase().includes(q) ||
      t.email.toLowerCase().includes(q) ||
      t.username.toLowerCase().includes(q)
  );

  const filteredParents = data.parents.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q)
  );

  const validCsvRows = parsedCsvRows.filter((r) => !r.error && r.resolvedSectionId !== null);

  const inputCls =
    'w-full h-10 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]';

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-lg shadow-xs">
          {(['students', 'teachers', 'parents'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab
                  ? 'text-white font-semibold shadow-xs'
                  : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
              }`}
              style={activeTab === tab ? { backgroundColor: activeColor } : undefined}
            >
              {tab} (
              {tab === 'students'
                ? data.students.length
                : tab === 'teachers'
                  ? data.teachers.length
                  : data.parents.length}
              )
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'students' && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setCsvModalOpen(true);
                }}
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>CSV Bulk Import</span>
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  studentForm.reset({ sectionId: String(data.sections[0]?.id || 1) });
                  setStudentModalOpen(true);
                }}
              >
                <UserPlus className="h-4 w-4" />
                <span>Admit Student</span>
              </Button>
            </>
          )}
          {activeTab === 'teachers' && (
            <Button
              size="sm"
              onClick={() => {
                teacherForm.reset();
                setShowTeacherPassword(false);
                setTeacherModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add Teacher</span>
            </Button>
          )}
          {activeTab === 'parents' && (
            <Button
              size="sm"
              onClick={() => {
                parentForm.reset();
                setShowParentPassword(false);
                setSelectedChildIds([]);
                setParentModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add Parent</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter Row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-60 max-w-md">
          <Search className="h-4 w-4 text-[var(--app-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${activeTab} by name, username, roll no, or email...`}
            className="w-full h-10 pl-10 pr-3.5 rounded-lg bg-[var(--app-bg-surface)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
          />
        </div>

        {activeTab === 'students' && (
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="h-10 px-3 rounded-lg bg-[var(--app-bg-surface)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
          >
            <option value="all">All Classes & Sections</option>
            {data.sections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                {sectionLabelMap.get(sec.id)}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Students Table */}
      {activeTab === 'students' && (
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-muted)]">
                  <th className="py-3 px-5">Roll No</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Class & Section</th>
                  <th className="py-3 px-4">Guardian</th>
                  <th className="py-3 px-5">Admission Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-divider)] text-sm">
                {filteredStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-[var(--app-bg-hover)]/50">
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-[var(--app-accent)]">
                      {st.rollNo}
                    </td>
                    <td className="py-3 px-4 font-medium text-[var(--app-text-primary)]">{st.name}</td>
                    <td className="py-3 px-4 text-[var(--app-text-secondary)]">
                      {sectionLabelMap.get(st.sectionId) || '—'}
                    </td>
                    <td className="py-3 px-4 text-[var(--app-text-secondary)]">
                      <div>{st.guardianName}</div>
                      <div className="text-xs text-[var(--app-text-muted)] font-mono">{st.guardianPhone}</div>
                    </td>
                    <td className="py-3 px-5 font-mono text-xs text-[var(--app-text-muted)] tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span>{st.admissionDate}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title="Edit student"
                            onClick={() =>
                              setEditTarget({
                                kind: 'student',
                                id: st.id,
                                name: st.name,
                                rollNo: st.rollNo,
                                sectionId: st.sectionId,
                                guardianName: st.guardianName,
                                guardianPhone: st.guardianPhone,
                              })
                            }
                            className="p-1 rounded hover:bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete student"
                            onClick={() => {
                              if (window.confirm(`Delete student "${st.name}"?`)) {
                                deletePersonMutation.mutate({ kind: 'student', id: st.id });
                              }
                            }}
                            className="p-1 rounded hover:bg-red-500/10 text-[var(--app-text-muted)] hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Teachers Table */}
      {activeTab === 'teachers' && (
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-muted)]">
                  <th className="py-3 px-5">Teacher Name & Login</th>
                  <th className="py-3 px-4">Specialty</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-divider)] text-sm">
                {filteredTeachers.map((teacher) => (
                  <tr key={teacher.id} className="hover:bg-[var(--app-bg-hover)]/50">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-[var(--app-text-primary)]">{teacher.name}</div>
                      <div className="text-xs font-mono text-[var(--app-accent)] font-semibold mt-0.5">
                        @{teacher.username}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-[var(--app-text-secondary)]">
                      {teacher.subjectSpecialty || 'Early Childhood'}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--app-text-secondary)]">
                      <div>{teacher.email}</div>
                      <div className="text-xs text-[var(--app-text-muted)] font-mono">{teacher.phone}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-md border text-xs font-medium ${
                          teacher.isActive
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {teacher.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggleTeacherMutation.mutate(teacher.id)}
                        >
                          {teacher.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                        <button
                          type="button"
                          title="Edit / Reset Password"
                          onClick={() =>
                            setEditTarget({
                              kind: 'teacher',
                              id: teacher.id,
                              name: teacher.name,
                              email: teacher.email,
                              phone: teacher.phone,
                              subjectSpecialty: teacher.subjectSpecialty || '',
                              password: '',
                            })
                          }
                          className="p-1.5 rounded border border-[var(--app-border)] hover:bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete teacher"
                          onClick={() => {
                            if (window.confirm(`Delete teacher "${teacher.name}"?`)) {
                              deletePersonMutation.mutate({ kind: 'teacher', id: teacher.id });
                            }
                          }}
                          className="p-1.5 rounded border border-[var(--app-border)] hover:bg-red-500/10 text-[var(--app-text-muted)] hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Parents Table */}
      {activeTab === 'parents' && (
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-muted)]">
                  <th className="py-3 px-5">Parent Name & Login</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Linked Children</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-divider)] text-sm">
                {filteredParents.map((parent) => {
                  const linked = data.students.filter(
                    (s) =>
                      parent.childIds?.includes(s.id) || s.parentIds.includes(parent.id)
                  );
                  return (
                    <tr key={parent.id} className="hover:bg-[var(--app-bg-hover)]/50">
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-[var(--app-text-primary)]">{parent.name}</div>
                        <div className="text-xs font-mono text-[var(--app-accent)] font-semibold mt-0.5">
                          @{parent.username}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--app-text-secondary)]">
                        <div>{parent.email}</div>
                        <div className="text-xs text-[var(--app-text-muted)] font-mono">{parent.phone}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[var(--app-text-secondary)]">
                        {linked.length > 0
                          ? linked
                              .map((ch) => `${ch.name} (${sectionLabelMap.get(ch.sectionId)})`)
                              .join(' · ')
                          : 'No children linked'}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setLinkModalParent(parent);
                              setSelectedChildIds(linked.map((l) => l.id));
                            }}
                          >
                            Link Children
                          </Button>
                          <button
                            type="button"
                            title="Edit / Reset Password"
                            onClick={() =>
                              setEditTarget({
                                kind: 'parent',
                                id: parent.id,
                                name: parent.name,
                                email: parent.email,
                                phone: parent.phone,
                                password: '',
                              })
                            }
                            className="p-1.5 rounded border border-[var(--app-border)] hover:bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete parent"
                            onClick={() => {
                              if (window.confirm(`Delete parent "${parent.name}"?`)) {
                                deletePersonMutation.mutate({ kind: 'parent', id: parent.id });
                              }
                            }}
                            className="p-1.5 rounded border border-[var(--app-border)] hover:bg-red-500/10 text-[var(--app-text-muted)] hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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

      {/* Add Teacher Modal */}
      <Modal
        open={teacherModalOpen}
        onClose={() => setTeacherModalOpen(false)}
        title="Create Teacher Account"
        subtitle="Set a login username and password so this teacher can sign in directly."
      >
        <form
          onSubmit={teacherForm.handleSubmit((vals) =>
            createTeacherMutation.mutate({
              name: vals.name,
              username: vals.username,
              email: vals.email,
              phone: vals.phone,
              password: vals.password,
              subjectSpecialty: vals.subjectSpecialty,
            })
          )}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Full Name</label>
            <input
              type="text"
              placeholder="e.g. Ms. Priya Nair"
              {...teacherForm.register('name')}
              className={inputCls}
            />
            {teacherForm.formState.errors.name && (
              <p className="text-xs text-rose-500 mt-1">
                {teacherForm.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Email</label>
              <input
                type="email"
                placeholder="priya@vtkg.edu"
                {...teacherForm.register('email')}
                className={inputCls}
              />
              {teacherForm.formState.errors.email && (
                <p className="text-xs text-rose-500 mt-1">
                  {teacherForm.formState.errors.email.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Phone</label>
              <input
                type="text"
                placeholder="+1 555-010-2099"
                {...teacherForm.register('phone')}
                className={inputCls}
              />
              {teacherForm.formState.errors.phone && (
                <p className="text-xs text-rose-500 mt-1">
                  {teacherForm.formState.errors.phone.message}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--app-accent-soft)] border border-[var(--app-accent-border)] p-3.5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--app-accent)]">
              <KeyRound className="h-3.5 w-3.5" />
              <span>Teacher Login Credentials</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                  Login Username
                </label>
                <input
                  type="text"
                  placeholder="e.g. priya.nair"
                  {...teacherForm.register('username')}
                  className={`${inputCls} font-mono`}
                />
                {teacherForm.formState.errors.username && (
                  <p className="text-xs text-rose-500 mt-1">
                    {teacherForm.formState.errors.username.message}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                  Login Password
                </label>
                <div className="relative">
                  <input
                    type={showTeacherPassword ? 'text' : 'password'}
                    placeholder="Min 6 characters"
                    {...teacherForm.register('password')}
                    className={`${inputCls} pr-9`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowTeacherPassword((prev) => !prev)}
                    aria-label={showTeacherPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
                  >
                    {showTeacherPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {teacherForm.formState.errors.password && (
                  <p className="text-xs text-rose-500 mt-1">
                    {teacherForm.formState.errors.password.message}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Assigned Subject (Maps to Teacher Login)
            </label>
            <select
              {...teacherForm.register('subjectSpecialty')}
              className={inputCls}
              defaultValue=""
            >
              <option value="">Select Subject...</option>
              {data.subjects.map((sub) => (
                <option key={sub.id} value={sub.name}>
                  {sub.name} ({sub.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setTeacherModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createTeacherMutation.isPending}>
              Create Teacher
            </Button>
          </div>
        </form>
      </Modal>

      {/* Admit Student Modal */}
      <Modal
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        title="Admit New Student"
      >
        <form
          onSubmit={studentForm.handleSubmit((vals) =>
            createStudentMutation.mutate({
              rollNo: vals.rollNo,
              name: vals.name,
              sectionId: Number(vals.sectionId),
              guardianName: vals.guardianName,
              guardianPhone: vals.guardianPhone,
              parentId: vals.parentId ? Number(vals.parentId) : null,
            })
          )}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Roll No</label>
              <input
                type="text"
                placeholder="VT-N-10"
                {...studentForm.register('rollNo')}
                className={`${inputCls} font-mono`}
              />
              {studentForm.formState.errors.rollNo && (
                <p className="text-xs text-rose-500 mt-1">
                  {studentForm.formState.errors.rollNo.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Class & Section
              </label>
              <select
                {...studentForm.register('sectionId')}
                className={inputCls}
              >
                {data.sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sectionLabelMap.get(sec.id)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Student Full Name</label>
            <input
              type="text"
              {...studentForm.register('name')}
              className={inputCls}
            />
            {studentForm.formState.errors.name && (
              <p className="text-xs text-rose-500 mt-1">
                {studentForm.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Guardian Name
              </label>
              <input
                type="text"
                {...studentForm.register('guardianName')}
                className={inputCls}
              />
              {studentForm.formState.errors.guardianName && (
                <p className="text-xs text-rose-500 mt-1">
                  {studentForm.formState.errors.guardianName.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Guardian Phone
              </label>
              <input
                type="text"
                {...studentForm.register('guardianPhone')}
                className={inputCls}
              />
              {studentForm.formState.errors.guardianPhone && (
                <p className="text-xs text-rose-500 mt-1">
                  {studentForm.formState.errors.guardianPhone.message}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Link Existing Parent Account (Optional)
            </label>
            <select
              {...studentForm.register('parentId')}
              className={inputCls}
            >
              <option value="">— Link later —</option>
              {data.parents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (@{p.username} · {p.email})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setStudentModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createStudentMutation.isPending}>
              Admit Student
            </Button>
          </div>
        </form>
      </Modal>

      {/* CSV Bulk Upload Modal */}
      <Modal
        open={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="CSV Bulk Student Import"
        subtitle="Upload a CSV file or paste rows to preview and validate before admitting students."
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-primary)] cursor-pointer hover:border-[var(--app-border-strong)]">
              <Upload className="h-3.5 w-3.5 text-[var(--app-accent)]" />
              <span>Upload .csv File</span>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" />
            </label>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => handleCsvTextChange(SAMPLE_STUDENT_CSV)}
            >
              Load Sample Kindergarten CSV
            </Button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              CSV Content (Roll No, Student Name, Class, Section, Guardian Name, Guardian Phone)
            </label>
            <textarea
              rows={4}
              value={csvRawText}
              onChange={(e) => handleCsvTextChange(e.target.value)}
              placeholder="VT-N-09,Ananya Nair,Nursery,A,Deepak Nair,+1 555-204-8812"
              className="w-full p-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs font-mono text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)]"
            />
          </div>

          {parsedCsvRows.length > 0 && (
            <div className="border border-[var(--app-border)] rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--app-bg-subtle)] border-b border-[var(--app-border)] flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--app-text-primary)]">
                  Preview: {validCsvRows.length} valid · {parsedCsvRows.length - validCsvRows.length} error(s)
                </span>
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--app-border)] text-[var(--app-text-muted)] bg-[var(--app-bg-subtle)]">
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Roll No</th>
                      <th className="py-2 px-3">Name</th>
                      <th className="py-2 px-3">Class / Sec</th>
                      <th className="py-2 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--app-divider)] text-[var(--app-text-secondary)]">
                    {parsedCsvRows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="py-2 px-3 font-mono">{row.rowNumber}</td>
                        <td className="py-2 px-3 font-mono">{row.rollNo || '—'}</td>
                        <td className="py-2 px-3 font-medium text-[var(--app-text-primary)]">{row.name || '—'}</td>
                        <td className="py-2 px-3">
                          {row.className} · {row.sectionName}
                        </td>
                        <td className="py-2 px-3">
                          {row.error ? (
                            <span className="text-rose-500 font-medium">{row.error}</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCsvModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={validCsvRows.length === 0}
              isLoading={bulkImportMutation.isPending}
              onClick={() =>
                bulkImportMutation.mutate(
                  validCsvRows.map((r) => ({
                    rollNo: r.rollNo,
                    name: r.name,
                    sectionId: r.resolvedSectionId!,
                    guardianName: r.guardianName,
                    guardianPhone: r.guardianPhone,
                  }))
                )
              }
            >
              Import {validCsvRows.length} Valid Student(s)
            </Button>
          </div>
        </div>
      </Modal>

      {/* Add Parent Modal */}
      <Modal
        open={parentModalOpen}
        onClose={() => setParentModalOpen(false)}
        title="Create Parent Account"
        subtitle="Set a login username and password so this parent can sign in directly."
      >
        <form
          onSubmit={parentForm.handleSubmit((vals) =>
            createParentMutation.mutate({
              name: vals.name,
              username: vals.username,
              email: vals.email,
              phone: vals.phone,
              password: vals.password,
              childIds: selectedChildIds,
            })
          )}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Parent Full Name</label>
            <input
              type="text"
              placeholder="e.g. Anjali Verma"
              {...parentForm.register('name')}
              className={inputCls}
            />
            {parentForm.formState.errors.name && (
              <p className="text-xs text-rose-500 mt-1">
                {parentForm.formState.errors.name.message}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Email</label>
              <input
                type="email"
                placeholder="anjali@vtkg.edu"
                {...parentForm.register('email')}
                className={inputCls}
              />
              {parentForm.formState.errors.email && (
                <p className="text-xs text-rose-500 mt-1">
                  {parentForm.formState.errors.email.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Phone</label>
              <input
                type="text"
                placeholder="+1 555-010-3099"
                {...parentForm.register('phone')}
                className={inputCls}
              />
              {parentForm.formState.errors.phone && (
                <p className="text-xs text-rose-500 mt-1">
                  {parentForm.formState.errors.phone.message}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--app-accent-soft)] border border-[var(--app-accent-border)] p-3.5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--app-accent)]">
              <KeyRound className="h-3.5 w-3.5" />
              <span>Parent Login Credentials</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                  Login Username
                </label>
                <input
                  type="text"
                  placeholder="e.g. anjali.verma"
                  {...parentForm.register('username')}
                  className={`${inputCls} font-mono`}
                />
                {parentForm.formState.errors.username && (
                  <p className="text-xs text-rose-500 mt-1">
                    {parentForm.formState.errors.username.message}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                  Login Password
                </label>
                <div className="relative">
                  <input
                    type={showParentPassword ? 'text' : 'password'}
                    placeholder="Min 6 characters"
                    {...parentForm.register('password')}
                    className={`${inputCls} pr-9`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowParentPassword((prev) => !prev)}
                    aria-label={showParentPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
                  >
                    {showParentPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {parentForm.formState.errors.password && (
                  <p className="text-xs text-rose-500 mt-1">
                    {parentForm.formState.errors.password.message}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
              Link Children (Multi-child supported)
            </label>
            <div className="max-h-40 overflow-y-auto border border-[var(--app-border)] rounded-lg p-2 space-y-1 bg-[var(--app-bg-inset)]">
              {data.students.map((st) => (
                <label key={st.id} className="flex items-center gap-2 px-2 py-1 text-xs text-[var(--app-text-secondary)] cursor-pointer hover:bg-[var(--app-bg-hover)] rounded">
                  <input
                    type="checkbox"
                    checked={selectedChildIds.includes(st.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedChildIds((prev) => [...prev, st.id]);
                      } else {
                        setSelectedChildIds((prev) => prev.filter((id) => id !== st.id));
                      }
                    }}
                    style={{ accentColor: activeColor }}
                  />
                  <span>
                    {st.name} ({st.rollNo}) · {sectionLabelMap.get(st.sectionId)}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setParentModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createParentMutation.isPending}>
              Create Parent
            </Button>
          </div>
        </form>
      </Modal>

      {/* Link Children Modal */}
      <Modal
        open={Boolean(linkModalParent)}
        onClose={() => setLinkModalParent(null)}
        title={`Link Children — ${linkModalParent?.name || ''}`}
      >
        <div className="space-y-4">
          <div className="max-h-64 overflow-y-auto border border-[var(--app-border)] rounded-lg p-2 space-y-1 bg-[var(--app-bg-inset)]">
            {data.students.map((st) => (
              <label key={st.id} className="flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-[var(--app-text-secondary)] cursor-pointer hover:bg-[var(--app-bg-hover)] rounded">
                <input
                  type="checkbox"
                  checked={selectedChildIds.includes(st.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedChildIds((prev) => [...prev, st.id]);
                    } else {
                      setSelectedChildIds((prev) => prev.filter((id) => id !== st.id));
                    }
                  }}
                  style={{ accentColor: activeColor }}
                />
                <span>
                  <strong className="font-medium text-[var(--app-text-primary)]">{st.name}</strong> ·{' '}
                  <span className="font-mono text-[var(--app-accent)]">{st.rollNo}</span> ·{' '}
                  {sectionLabelMap.get(st.sectionId)}
                </span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLinkModalParent(null)}>
              Cancel
            </Button>
            <Button
              isLoading={linkChildrenMutation.isPending}
              onClick={() => {
                if (!linkModalParent) return;
                linkChildrenMutation.mutate({
                  parentId: linkModalParent.id,
                  childIds: selectedChildIds,
                });
              }}
            >
              Save Links
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Person Modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={
          editTarget?.kind === 'student'
            ? 'Edit Student'
            : editTarget?.kind === 'teacher'
              ? 'Edit Teacher / Reset Password'
              : 'Edit Parent / Reset Password'
        }
      >
        {editTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updatePersonMutation.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={editTarget.name}
                onChange={(e) => setEditTarget({ ...editTarget, name: e.target.value })}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
              />
            </div>

            {editTarget.kind === 'student' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                      Roll No
                    </label>
                    <input
                      type="text"
                      required
                      value={editTarget.rollNo}
                      onChange={(e) => setEditTarget({ ...editTarget, rollNo: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                      Section
                    </label>
                    <select
                      value={editTarget.sectionId}
                      onChange={(e) =>
                        setEditTarget({ ...editTarget, sectionId: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                    >
                      {data.sections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sectionLabelMap.get(sec.id) || `Section ${sec.name}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                      Guardian Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editTarget.guardianName}
                      onChange={(e) =>
                        setEditTarget({ ...editTarget, guardianName: e.target.value })
                      }
                      className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                      Guardian Phone
                    </label>
                    <input
                      type="text"
                      required
                      value={editTarget.guardianPhone}
                      onChange={(e) =>
                        setEditTarget({ ...editTarget, guardianPhone: e.target.value })
                      }
                      className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={editTarget.email}
                      onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                      Phone
                    </label>
                    <input
                      type="text"
                      required
                      value={editTarget.phone}
                      onChange={(e) => setEditTarget({ ...editTarget, phone: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                    />
                  </div>
                </div>
                {editTarget.kind === 'teacher' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                      Subject Specialty
                    </label>
                    <input
                      type="text"
                      value={editTarget.subjectSpecialty}
                      onChange={(e) =>
                        setEditTarget({ ...editTarget, subjectSpecialty: e.target.value })
                      }
                      className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                    New Password (leave blank to keep current)
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    placeholder="Min 6 characters"
                    value={editTarget.password}
                    onChange={(e) => setEditTarget({ ...editTarget, password: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
                  />
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={updatePersonMutation.isPending}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
