import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Clock, Download, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { resolveAttachmentUrl } from '../../api/axios';
import { teacherApi } from '../../api/teacher.api';
import { useAuth } from '../../auth/AuthContext';
import { AnnouncementCard } from '../../components/shared/AnnouncementCard';
import { CircularAttachment } from '../../components/shared/CircularAttachment';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import type { Announcement } from '../../types/school';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';

export function TeacherAnnouncementsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Announcement | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['teacher-dashboard', user?.id],
    queryFn: () => teacherApi.getDashboard(user!.id),
    enabled: Boolean(user),
  });

  const { data: periodsData } = useQuery({
    queryKey: ['teacher-class-periods', user?.id, todayISO()],
    queryFn: () => teacherApi.getClassPeriods(todayISO()),
    enabled: Boolean(user),
    refetchInterval: 20000,
  });

  const markReadMutation = useMutation({
    mutationFn: (announcementId: number) =>
      teacherApi.markAnnouncementRead(announcementId, user!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teacher-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['layout-announcements'] });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to update read receipt')),
  });

  if (isLoading) {
    return <TableSkeleton rows={4} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load circulars.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the school server connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const handleOpen = (item: Announcement) => {
    setSelected(item);
    if (user && !item.readByUserIds.includes(user.id)) {
      markReadMutation.mutate(item.id);
    }
  };

  const attachmentHref = resolveAttachmentUrl(selected?.attachmentUrl);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
          Today’s Principal Circulars & Staff Notices
        </h2>
        <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
          Only circulars active for today’s date are displayed here; expired circulars are automatically removed.
        </p>
      </div>

      {periodsData && periodsData.periods.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
              Today’s Class Period Announcements & Schedule
            </h3>
            <button
              type="button"
              onClick={() => navigate('/teacher/periods')}
              className="text-xs font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
            >
              Go to Class Periods
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {periodsData.periods.map((period) => (
              <div
                key={period.id}
                className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 shadow-sm flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono tabular-nums font-semibold text-[var(--app-accent)] inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      Period {period.periodNumber} · {period.startTime}–{period.endTime}
                    </span>
                    <span className="text-[var(--app-text-muted)]">
                      {period.className} · Sec {period.sectionName}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold text-[var(--app-text-primary)] mt-1">
                    {period.title}
                  </h4>
                  <p className="text-xs text-[var(--app-text-secondary)] mt-1.5 leading-relaxed">
                    {period.announcementNote}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--app-divider)]">
                  <span className="text-xs font-mono tabular-nums text-[var(--app-text-muted)]">
                    {period.isAttendanceSubmitted
                      ? `Attendance Marked (${period.markedCount}/${period.totalStudents})`
                      : 'Attendance Pending'}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/teacher/periods?periodId=${period.id}`)}
                  >
                    <span>Mark Attendance</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {data.announcements.length === 0 ? (
        <EmptyState
          title="No circulars scheduled for today"
          description="School announcements from the Principal scheduled for today will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.announcements.map((item) => (
            <AnnouncementCard
              key={item.id}
              announcement={item}
              isRead={Boolean(user && item.readByUserIds.includes(user.id))}
              onSelect={handleOpen}
            />
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={
          selected
            ? `Active Date: ${formatDisplayDate(selected.circularDate || selected.publishedAt)}`
            : undefined
        }
      >
        {selected && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--app-text-secondary)] leading-relaxed whitespace-pre-line">
              {selected.body}
            </p>
            <CircularAttachment
              attachmentName={selected.attachmentName}
              attachmentUrl={selected.attachmentUrl}
            />
            <div className="flex justify-end pt-2">
              <Button size="sm" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
