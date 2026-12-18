import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '../../api/admin.api';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TableSkeleton } from '../../components/ui/Feedback';

export function AcademicClassesPage() {
  const queryClient = useQueryClient();
  const [modalType, setModalType] = useState<'year' | 'class' | 'section' | 'subject' | null>(null);

  const [yearLabel, setYearLabel] = useState('');
  const [yearStart, setYearStart] = useState('2027-06-01');
  const [yearEnd, setYearEnd] = useState('2028-04-30');

  const [className, setClassName] = useState('');
  const [ageGroup, setAgeGroup] = useState('');
  const [editingClassId, setEditingClassId] = useState<number | null>(null);

  const [secClassId, setSecClassId] = useState<number>(1);
  const [secName, setSecName] = useState('');
  const [secRoom, setSecRoom] = useState('');
  const [editingSectionId, setEditingSectionId] = useState<number | null>(null);

  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-academics'],
    queryFn: () => adminApi.getAcademics(),
  });

  const activateYearMutation = useMutation({
    mutationFn: (yearId: number) => adminApi.setActiveAcademicYear(yearId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      toast.success('Active academic year updated.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to activate academic year')),
  });

  const createYearMutation = useMutation({
    mutationFn: () =>
      adminApi.createAcademicYear({ label: yearLabel, startDate: yearStart, endDate: yearEnd }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      setYearLabel('');
      setModalType(null);
      toast.success('Academic year added.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to create academic year')),
  });

  const createClassMutation = useMutation({
    mutationFn: () =>
      editingClassId
        ? adminApi.updateClass(editingClassId, { name: className, ageGroup })
        : adminApi.createClass({ name: className, ageGroup }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      setClassName('');
      setAgeGroup('');
      setEditingClassId(null);
      setModalType(null);
      toast.success(editingClassId ? 'Class updated.' : 'Grade / class added.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to save class')),
  });

  const deleteClassMutation = useMutation({
    mutationFn: (classId: number) => adminApi.deleteClass(classId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      toast.success('Class deleted.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to delete class')),
  });

  const createSectionMutation = useMutation({
    mutationFn: () =>
      editingSectionId
        ? adminApi.updateSection(editingSectionId, { name: secName, roomNumber: secRoom })
        : adminApi.createSection({ classId: secClassId, name: secName, roomNumber: secRoom }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      setSecName('');
      setSecRoom('');
      setEditingSectionId(null);
      setModalType(null);
      toast.success(editingSectionId ? 'Section updated.' : 'Classroom section created.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to save section')),
  });

  const deleteSectionMutation = useMutation({
    mutationFn: (sectionId: number) => adminApi.deleteSection(sectionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      toast.success('Section deleted.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to delete section')),
  });

  const createSubjectMutation = useMutation({
    mutationFn: () => adminApi.createSubject({ name: subjectName, code: subjectCode }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      setSubjectName('');
      setSubjectCode('');
      setModalType(null);
      toast.success('Learning subject added.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to create subject')),
  });

  if (isLoading) {
    return <TableSkeleton rows={6} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load academic setup.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the Laravel API connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const inputCls =
    'w-full h-10 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]';

  return (
    <div className="space-y-6">
      {/* Academic Years */}
      <section className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--app-text-primary)]">Academic Years</h2>
            <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
              Select the active academic session for VT Kindergarten School
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setModalType('year')}>
            <Plus className="h-4 w-4" />
            <span>Add Academic Year</span>
          </Button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.academicYears.map((yr) => (
            <div
              key={yr.id}
              className={`rounded-lg border p-4 flex items-center justify-between gap-3 ${
                yr.isActive
                  ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)]'
                  : 'border-[var(--app-border)] bg-[var(--app-bg-subtle)]'
              }`}
            >
              <div>
                <p className="font-mono text-sm font-semibold text-[var(--app-text-primary)]">{yr.label}</p>
                <p className="text-xs text-[var(--app-text-muted)] mt-0.5 font-mono tabular-nums">
                  {yr.startDate} to {yr.endDate}
                </p>
              </div>
              {yr.isActive ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--app-accent)] text-white text-xs font-semibold">
                  <Check className="h-3.5 w-3.5" />
                  Active
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => activateYearMutation.mutate(yr.id)}
                  isLoading={activateYearMutation.isPending}
                >
                  Set Active
                </Button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Classes & Sections */}
      <section className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-[var(--app-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--app-text-primary)]">Classes & Sections</h2>
            <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
              Kindergarten levels, homeroom sections, and assigned room numbers
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setModalType('class')}>
              <Plus className="h-4 w-4" />
              <span>Add Class</span>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setSecClassId(data.classes[0]?.id || 1);
                setModalType('section');
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add Section</span>
            </Button>
          </div>
        </div>

        <div className="divide-y divide-[var(--app-divider)]">
          {data.classes.map((cls) => {
            const clsSections = data.sections.filter((s) => s.classId === cls.id);
            return (
              <div key={cls.id} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-[var(--app-text-primary)]">{cls.name}</h3>
                    <button
                      type="button"
                      title="Edit class"
                      onClick={() => {
                        setEditingClassId(cls.id);
                        setClassName(cls.name);
                        setAgeGroup(cls.ageGroup);
                        setModalType('class');
                      }}
                      className="p-1 rounded hover:bg-[var(--app-bg-subtle)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete class"
                      onClick={() => {
                        if (window.confirm(`Delete class "${cls.name}" and its empty sections?`)) {
                          deleteClassMutation.mutate(cls.id);
                        }
                      }}
                      className="p-1 rounded hover:bg-red-500/10 text-[var(--app-text-muted)] hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
                    Age Group: {cls.ageGroup} · {clsSections.length} section(s)
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {clsSections.map((sec) => {
                    const teacher = data.teachers.find((t) => t.id === sec.classTeacherId);
                    return (
                      <div
                        key={sec.id}
                        className="px-3.5 py-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-[var(--app-text-primary)]">
                              Section {sec.name}
                            </span>
                            <span className="text-[var(--app-text-muted)]"> · {sec.roomNumber}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Edit section"
                              onClick={() => {
                                setEditingSectionId(sec.id);
                                setSecClassId(sec.classId);
                                setSecName(sec.name);
                                setSecRoom(sec.roomNumber);
                                setModalType('section');
                              }}
                              className="p-0.5 rounded hover:bg-[var(--app-bg-surface)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Delete section"
                              onClick={() => {
                                if (window.confirm(`Delete Section ${sec.name}?`)) {
                                  deleteSectionMutation.mutate(sec.id);
                                }
                              }}
                              className="p-0.5 rounded hover:bg-red-500/10 text-[var(--app-text-muted)] hover:text-red-500"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="text-[11px] text-[var(--app-accent)] font-medium mt-0.5">
                          {teacher ? teacher.name : 'No class teacher assigned'}
                        </div>
                      </div>
                    );
                  })}
                  {clsSections.length === 0 && (
                    <span className="text-xs text-[var(--app-text-muted)]">No sections configured yet</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Subjects */}
      <section className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--app-text-primary)]">Learning Subjects</h2>
            <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
              Early-childhood curriculum areas assigned across classroom sections
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setModalType('subject')}>
            <Plus className="h-4 w-4" />
            <span>Add Subject</span>
          </Button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.subjects.map((sub) => (
            <div
              key={sub.id}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-subtle)] px-4 py-3"
            >
              <p className="font-mono text-xs text-[var(--app-accent)] font-semibold">{sub.code}</p>
              <p className="text-sm font-semibold text-[var(--app-text-primary)] mt-1">{sub.name}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Modals */}
      <Modal
        open={modalType === 'year'}
        onClose={() => setModalType(null)}
        title="Add Academic Year"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!yearLabel.trim()) return;
            createYearMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
              Session Label
            </label>
            <input
              type="text"
              required
              placeholder="e.g. 2027–2028"
              value={yearLabel}
              onChange={(e) => setYearLabel(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                Start Date
              </label>
              <input
                type="date"
                required
                value={yearStart}
                onChange={(e) => setYearStart(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                End Date
              </label>
              <input
                type="date"
                required
                value={yearEnd}
                onChange={(e) => setYearEnd(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalType(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createYearMutation.isPending}>
              Create Session
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={modalType === 'class'}
        onClose={() => setModalType(null)}
        title="Add Class / Grade"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!className.trim()) return;
            createClassMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
              Class Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Playgroup"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
              Age Group
            </label>
            <input
              type="text"
              required
              placeholder="e.g. 2.5–3 yrs"
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalType(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createClassMutation.isPending}>
              Save Class
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={modalType === 'section'}
        onClose={() => setModalType(null)}
        title="Add Section"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!secName.trim()) return;
            createSectionMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">Class</label>
            <select
              value={secClassId}
              onChange={(e) => setSecClassId(Number(e.target.value))}
              className={inputCls}
            >
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                Section Label
              </label>
              <input
                type="text"
                required
                placeholder="e.g. B"
                value={secName}
                onChange={(e) => setSecName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                Room Name / No.
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Daisy 105"
                value={secRoom}
                onChange={(e) => setSecRoom(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalType(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createSectionMutation.isPending}>
              Create Section
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={modalType === 'subject'}
        onClose={() => setModalType(null)}
        title="Add Subject"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!subjectName.trim() || !subjectCode.trim()) return;
            createSubjectMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
              Subject Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Sensory Play & Motor Skills"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
              Subject Code
            </label>
            <input
              type="text"
              required
              placeholder="e.g. MOT-K1"
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalType(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createSubjectMutation.isPending}>
              Save Subject
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
