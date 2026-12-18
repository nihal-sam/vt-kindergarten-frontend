import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { parentApi } from '../../api/parent.api';
import { useAuth } from '../../auth/AuthContext';
import { useParentChild } from './ParentChildContext';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';
import { applyLaravelErrorsToForm, extractApiErrorMessage } from '../../utils/parseApiError';
import { LeaveStatusBadge } from '../../components/shared/AttendanceBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';

const leaveSchema = z
  .object({
    startDate: z.string().min(1, 'Select start date'),
    endDate: z.string().min(1, 'Select end date'),
    reason: z.string().min(6, 'Provide a brief reason for absence'),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });

type LeaveFormValues = z.infer<typeof leaveSchema>;

export function ParentLeaveRequestsPage() {
  const { user } = useAuth();
  const { selectedChild } = useParentChild();
  const queryClient = useQueryClient();

  const { data: requests = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['parent-leaves', user?.id, selectedChild?.student.id],
    queryFn: () => parentApi.getLeaveRequests(user!.id, selectedChild?.student.id),
    enabled: Boolean(user && selectedChild),
  });

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LeaveFormValues>({
    resolver: zodResolver(leaveSchema),
    defaultValues: {
      startDate: todayISO(),
      endDate: todayISO(),
      reason: '',
    },
  });

  const submitMutation = useMutation({
    mutationFn: (vals: LeaveFormValues) =>
      parentApi.submitLeaveRequest({
        studentId: selectedChild!.student.id,
        parentId: user!.id,
        startDate: vals.startDate,
        endDate: vals.endDate,
        reason: vals.reason,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parent-leaves'] });
      queryClient.invalidateQueries({ queryKey: ['teacher-leaves'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      reset({ startDate: todayISO(), endDate: todayISO(), reason: '' });
      toast.success('Leave request sent to the class teacher.');
    },
    onError: (err) => {
      const mapped = applyLaravelErrorsToForm(err, setError);
      if (!mapped) {
        toast.error(extractApiErrorMessage(err, 'Unable to submit leave request'));
      }
    },
  });

  if (!selectedChild) {
    return (
      <EmptyState
        title="Select a child first"
        description="Choose a child from the top bar to submit or view leave requests."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Submit Form */}
      <div className="lg:col-span-5 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 shadow-sm">
        <h2 className="font-display text-lg font-bold text-[var(--app-text-primary)]">
          Request Absence Leave
        </h2>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          Submitting for {selectedChild.student.name} ({selectedChild.classInfo.name} · Section{' '}
          {selectedChild.section.name})
        </p>

        <form onSubmit={handleSubmit((vals) => submitMutation.mutate(vals))} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">From Date</label>
              <input
                type="date"
                {...register('startDate')}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs font-mono text-[var(--app-text-primary)]"
              />
              {errors.startDate && (
                <p className="text-xs text-rose-500 mt-1">{errors.startDate.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">To Date</label>
              <input
                type="date"
                {...register('endDate')}
                className="w-full h-10 px-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs font-mono text-[var(--app-text-primary)]"
              />
              {errors.endDate && (
                <p className="text-xs text-rose-500 mt-1">{errors.endDate.message}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Reason</label>
            <textarea
              rows={4}
              placeholder="e.g. Pediatric wellness checkup or family travel..."
              {...register('reason')}
              className="w-full p-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)]"
            />
            {errors.reason && (
              <p className="text-xs text-rose-500 mt-1">{errors.reason.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" isLoading={isSubmitting || submitMutation.isPending}>
            Submit Leave Request
          </Button>
        </form>
      </div>

      {/* History List */}
      <div className="lg:col-span-7 space-y-4">
        <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
          Submitted Requests — {selectedChild.student.name}
        </h3>

        {isLoading ? (
          <TableSkeleton rows={3} />
        ) : isError ? (
          <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 text-center">
            <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load leave history.</p>
            <p className="text-xs text-[var(--app-text-muted)] mt-1">
              {extractApiErrorMessage(error, 'Verify the school server connection and retry.')}
            </p>
            <Button onClick={() => refetch()} size="sm" className="mt-4">
              Retry
            </Button>
          </div>
        ) : requests.length === 0 ? (
          <EmptyState
            title="No leave requests submitted"
            description="Past and pending absence notifications for this child will appear here."
          />
        ) : (
          <div className="space-y-3">
            {requests.map((req) => (
              <div
                key={req.id}
                className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4 shadow-sm"
              >
                <div className="space-y-1">
                  <p className="font-mono text-xs font-semibold text-[var(--app-accent)]">
                    {formatDisplayDate(req.startDate)}
                    {req.endDate !== req.startDate ? ` — ${formatDisplayDate(req.endDate)}` : ''}
                  </p>
                  <p className="text-sm text-[var(--app-text-secondary)]">{req.reason}</p>
                  <p className="text-[11px] text-[var(--app-text-muted)]">
                    Submitted {formatDisplayDate(req.createdAt)}
                  </p>
                </div>
                <LeaveStatusBadge status={req.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
