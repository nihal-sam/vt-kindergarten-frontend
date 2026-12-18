import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { teacherApi } from '../../api/teacher.api';
import { useAuth } from '../../auth/AuthContext';
import { formatDisplayDate } from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { LeaveStatusBadge } from '../../components/shared/AttendanceBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';

export function TeacherLeaveRequestsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: items = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['teacher-leaves', user?.id],
    queryFn: () => teacherApi.getLeaveRequests(user!.id),
    enabled: Boolean(user),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ leaveId, status }: { leaveId: number; status: 'approved' | 'rejected' }) =>
      teacherApi.reviewLeaveRequest(leaveId, status, user!.id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['teacher-leaves'] });
      queryClient.invalidateQueries({ queryKey: ['teacher-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      toast.success(
        updated.status === 'approved'
          ? 'Leave request approved. Student will be pre-filled as Excused.'
          : 'Leave request rejected.'
      );
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to update leave request')),
  });

  if (isLoading) {
    return <TableSkeleton rows={4} />;
  }

  if (isError) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load leave requests.</p>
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
      <div>
        <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
          Parent Leave Requests
        </h2>
        <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
          Approved leaves automatically pre-fill the student as Excused on the daily attendance roster.
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No leave requests yet"
          description="Parent absence submissions for your assigned sections will appear here."
        />
      ) : (
        <div className="space-y-3">
          {items.map(({ leave, studentName, rollNo, classSectionLabel, parentName }) => (
            <div
              key={leave.id}
              className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--app-text-muted)]">
                  <span className="font-mono font-semibold text-[var(--app-accent)]">{rollNo}</span>
                  <span aria-hidden="true">·</span>
                  <span>{classSectionLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>Submitted by {parentName}</span>
                </div>
                <h3 className="text-base font-semibold text-[var(--app-text-primary)]">{studentName}</h3>
                <p className="text-sm text-[var(--app-text-secondary)]">{leave.reason}</p>
                <p className="text-xs font-mono tabular-nums text-amber-600 dark:text-amber-300 pt-1">
                  Leave Dates: {formatDisplayDate(leave.startDate)}
                  {leave.endDate !== leave.startDate ? ` — ${formatDisplayDate(leave.endDate)}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {leave.status === 'pending' ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={reviewMutation.isPending}
                      onClick={() =>
                        reviewMutation.mutate({ leaveId: leave.id, status: 'rejected' })
                      }
                    >
                      <X className="h-4 w-4 text-rose-500" />
                      <span>Reject</span>
                    </Button>
                    <Button
                      size="sm"
                      isLoading={reviewMutation.isPending}
                      onClick={() =>
                        reviewMutation.mutate({ leaveId: leave.id, status: 'approved' })
                      }
                    >
                      <Check className="h-4 w-4" />
                      <span>Approve</span>
                    </Button>
                  </>
                ) : (
                  <LeaveStatusBadge status={leave.status} />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
