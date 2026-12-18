import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { adminApi } from '../../api/admin.api';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { TableSkeleton } from '../../components/ui/Feedback';

export function TeacherAssignmentsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-academics'],
    queryFn: () => adminApi.getAcademics(),
  });

  const classTeacherMutation = useMutation({
    mutationFn: ({ sectionId, teacherId }: { sectionId: number; teacherId: number | null }) =>
      adminApi.assignClassTeacher(sectionId, teacherId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      toast.success('Class teacher assignment saved.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to update class teacher')),
  });

  const subjectTeacherMutation = useMutation({
    mutationFn: ({
      sectionId,
      subjectId,
      teacherId,
    }: {
      sectionId: number;
      subjectId: number;
      teacherId: number | null;
    }) => adminApi.assignSubjectTeacher(sectionId, subjectId, teacherId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-academics'] });
      toast.success('Subject teacher updated.');
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to update subject teacher')),
  });

  if (isLoading) {
    return <TableSkeleton rows={5} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load teacher assignments.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the Laravel API connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const allTeachers = data.teachers;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
          Class & Subject Teacher Matrix
        </h2>
        <p className="text-sm text-[var(--app-text-muted)] mt-1">
          Assign each classroom’s primary Class Teacher (responsible for daily attendance) and learning-area Subject Teachers.
        </p>
      </div>

      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-muted)]">
                <th className="py-3.5 px-5 min-w-44">Class & Section</th>
                <th className="py-3.5 px-4 min-w-52 text-[var(--app-accent)] font-semibold">
                  Class Teacher (Attendance)
                </th>
                {data.subjects.map((sub) => (
                  <th key={sub.id} className="py-3.5 px-4 min-w-44">
                    <div className="text-[var(--app-text-secondary)]">{sub.name}</div>
                    <div className="font-mono text-[10px] text-[var(--app-text-muted)]">{sub.code}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-divider)] text-sm">
              {data.sections.map((section) => {
                const cls = data.classes.find((c) => c.id === section.classId);
                return (
                  <tr key={section.id} className="hover:bg-[var(--app-bg-hover)]/50">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-[var(--app-text-primary)]">
                        {cls?.name} · Section {section.name}
                      </div>
                      <div className="text-xs text-[var(--app-text-muted)]">{section.roomNumber}</div>
                    </td>

                    <td className="py-3.5 px-4">
                      <select
                        aria-label={`Class teacher for ${cls?.name} ${section.name}`}
                        value={section.classTeacherId ?? ''}
                        onChange={(e) =>
                          classTeacherMutation.mutate({
                            sectionId: section.id,
                            teacherId: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="w-full h-9 px-2.5 rounded-lg bg-[var(--app-accent-soft)] border border-[var(--app-accent-border)] text-xs font-semibold text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
                      >
                        <option value="">Unassigned</option>
                        {allTeachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}{t.isActive ? '' : ' (Inactive)'}
                          </option>
                        ))}
                      </select>
                    </td>

                    {data.subjects.map((sub) => {
                      const assignment = data.subjectAssignments.find(
                        (a) => a.sectionId === section.id && a.subjectId === sub.id
                      );
                      return (
                        <td key={sub.id} className="py-3.5 px-4">
                          <select
                            aria-label={`${sub.name} teacher for ${cls?.name} ${section.name}`}
                            value={assignment?.teacherId ?? ''}
                            onChange={(e) =>
                              subjectTeacherMutation.mutate({
                                sectionId: section.id,
                                subjectId: sub.id,
                                teacherId: e.target.value ? Number(e.target.value) : null,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
                          >
                            <option value="">— Unassigned —</option>
                            {allTeachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}{t.isActive ? '' : ' (Inactive)'}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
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
