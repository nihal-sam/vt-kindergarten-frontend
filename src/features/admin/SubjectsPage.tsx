import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookMarked, Pencil, Plus, Trash2, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '../../api/admin.api';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import { useAppearance } from '../../context/AppearanceContext';
import type { Subject } from '../../types/school';
import { extractApiErrorMessage } from '../../utils/parseApiError';

export function SubjectsPage() {
  const queryClient = useQueryClient();
  const { activeColor } = useAppearance();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Subject | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-academics'],
    queryFn: () => adminApi.getAcademics(),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
    queryClient.invalidateQueries({ queryKey: ['admin-people'] });
    queryClient.invalidateQueries({ queryKey: ['admin-class-periods'] });
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: { name: string; code: string; teacherId: number | null }) => {
      if (editingSubject) {
        return adminApi.updateSubject(editingSubject.id, payload);
      }
      return adminApi.createSubject(payload);
    },
    onSuccess: (saved) => {
      invalidateAll();
      setModalOpen(false);
      setEditingSubject(null);
      setName('');
      setCode('');
      setSelectedTeacherId('');
      toast.success(`Subject "${saved.name}" (${saved.code}) saved.`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to save subject')),
  });

  const deleteMutation = useMutation({
    mutationFn: (subjectId: number) => adminApi.deleteSubject(subjectId),
    onSuccess: () => {
      invalidateAll();
      setConfirmDelete(null);
      toast.success('Subject deleted.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to delete subject')),
  });

  const openCreate = () => {
    setEditingSubject(null);
    setName('');
    setCode('');
    setSelectedTeacherId('');
    setModalOpen(true);
  };

  const openEdit = (subject: Subject) => {
    setEditingSubject(subject);
    setName(subject.name);
    setCode(subject.code);
    const mapped = data?.teachers.find(
      (t) =>
        (t.subjectSpecialty || '').trim().toLowerCase() === subject.name.trim().toLowerCase()
    );
    setSelectedTeacherId(mapped ? String(mapped.id) : '');
    setModalOpen(true);
  };

  if (isLoading) {
    return <TableSkeleton rows={5} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">
          Unable to load subjects.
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)]">
            Subjects & Faculty Mapping
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Create and manage school subjects. Select these subjects when creating teacher login accounts.
          </p>
        </div>

        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          <span>Add Subject</span>
        </Button>
      </div>

      {/* Subjects List */}
      {data.subjects.length === 0 ? (
        <EmptyState
          title="No subjects configured yet"
          description="Add subjects like English, Tamil, Physics, PT, and Chemistry to map them to teacher logins."
          actionLabel="Add Subject"
          onAction={openCreate}
        />
      ) : (
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-semibold text-[var(--app-text-muted)]">
                  <th className="py-3.5 px-6">Subject Name</th>
                  <th className="py-3.5 px-4">Code</th>
                  <th className="py-3.5 px-4">Mapped Teachers (Login Accounts)</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-divider)] text-sm">
                {data.subjects.map((subject) => {
                  const mappedTeachers = data.teachers.filter(
                    (t) =>
                      (t.subjectSpecialty || '').trim().toLowerCase() ===
                      subject.name.trim().toLowerCase()
                  );

                  return (
                    <tr
                      key={subject.id}
                      className="hover:bg-[var(--app-bg-hover)]/40 transition-colors"
                    >
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3">
                          <div
                            className="h-9 w-9 rounded-xl flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: activeColor }}
                          >
                            <BookMarked className="h-4 w-4" />
                          </div>
                          <span className="font-semibold text-[var(--app-text-primary)]">
                            {subject.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-semibold bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-[var(--app-text-secondary)]">
                          {subject.code}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        {mappedTeachers.length === 0 ? (
                          <span className="text-xs text-[var(--app-text-muted)]">
                            No teacher mapped yet
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {mappedTeachers.map((teacher) => (
                              <span
                                key={teacher.id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>{teacher.name}</span>
                                <span className="font-mono text-[11px] opacity-80">
                                  @{teacher.username}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(subject)}
                            aria-label={`Edit ${subject.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmDelete(subject)}
                            aria-label={`Delete ${subject.name}`}
                          >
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

      {/* Add / Edit Subject Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingSubject(null);
        }}
        title={editingSubject ? `Edit Subject: ${editingSubject.name}` : 'Add New Subject'}
        subtitle="Enter the subject name and short code. It will appear in the Teacher creation dropdown."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate({
              name,
              code,
              teacherId: selectedTeacherId ? Number(selectedTeacherId) : null,
            });
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Subject Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. English, Tamil, Physics, PT, Chemistry"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Subject Code
            </label>
            <input
              type="text"
              required
              placeholder="e.g. ENG, TAM, PHY, PT, CHM"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm font-mono text-[var(--app-text-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Assign Teacher (Login Account)
            </label>
            <select
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)]"
            >
              <option value="">Unassigned (Select Teacher Login...)</option>
              {data.teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name} (@{teacher.username})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setModalOpen(false);
                setEditingSubject(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" isLoading={saveMutation.isPending}>
              {editingSubject ? 'Update Subject' : 'Save Subject'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Modal */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete Subject?"
        subtitle="This removes the subject from the school catalog."
      >
        {confirmDelete && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--app-text-secondary)]">
              Are you sure you want to delete <strong>{confirmDelete.name}</strong> ({confirmDelete.code})?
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
                Delete Subject
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
