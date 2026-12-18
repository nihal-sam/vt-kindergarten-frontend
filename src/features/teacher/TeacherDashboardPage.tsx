import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ClipboardCheck, Clock, Download, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { resolveAttachmentUrl } from '../../api/axios';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { teacherApi } from '../../api/teacher.api';
import { useAuth } from '../../auth/AuthContext';
import { AnnouncementCard } from '../../components/shared/AnnouncementCard';
import { CircularAttachment } from '../../components/shared/CircularAttachment';
import { Button } from '../../components/ui/Button';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import type { Announcement } from '../../types/school';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';

export function TeacherDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedCircular, setSelectedCircular] = useState<Announcement | null>(null);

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
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center shadow-sm">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load teacher dashboard.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the school server connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const handleOpenCircular = (ann: Announcement) => {
    setSelectedCircular(ann);
    if (user && !ann.readByUserIds.includes(user.id)) {
      markReadMutation.mutate(ann.id);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)]">
            Today’s Assigned Classrooms
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Mark daily morning attendance and review parent leave notes.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate('/teacher/leave-requests')}
        >
          <ClipboardCheck className="h-4 w-4 text-amber-500" />
          <span>
            Leave Inbox ({data.pendingLeaveCount} pending)
          </span>
        </Button>
      </div>

      {/* Assigned Classes Cards */}
      {data.assignedSections.length === 0 ? (
        <EmptyState
          title="No classrooms assigned yet"
          description="Ask the Principal to assign you as a Class Teacher in the Teacher Matrix."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.assignedSections.map((sec) => (
            <div
              key={sec.sectionId}
              className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 flex flex-col justify-between gap-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--app-text-muted)]">
                    {sec.roomNumber} · {sec.studentCount} students
                  </p>
                  <h3 className="font-display text-lg font-bold text-[var(--app-text-primary)] mt-1">
                    {sec.className} · Section {sec.sectionName}
                  </h3>
                </div>

                {sec.isSubmittedToday ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-xs font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Completed</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/35 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Pending Today</span>
                  </span>
                )}
              </div>

              {sec.isSubmittedToday ? (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--app-divider)]">
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[var(--app-text-muted)]">
                    <span className="text-emerald-600 dark:text-emerald-400">P: {sec.todayStats.present}</span>
                    <span className="text-rose-600 dark:text-rose-400">A: {sec.todayStats.absent}</span>
                    <span className="text-amber-600 dark:text-amber-400">L: {sec.todayStats.late}</span>
                    {sec.todayStats.excused > 0 && (
                      <span className="text-sky-600 dark:text-sky-400">E: {sec.todayStats.excused}</span>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/teacher/attendance/${sec.sectionId}`)}
                  >
                    <span>Edit Attendance</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 pt-4 border-t border-[var(--app-divider)]">
                  <span className="text-xs text-[var(--app-text-muted)]">
                    Morning register open for today
                  </span>
                  <Button
                    size="sm"
                    onClick={() => navigate(`/teacher/attendance/${sec.sectionId}`)}
                  >
                    <span>Mark Attendance</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Today's Class Periods & Period Announcements */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
              Today’s Class Periods & Time Alerts
            </h3>
            <p className="text-xs text-[var(--app-text-muted)]">
              Scheduled by Principal · Mark attendance per period to notify parents immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/teacher/periods')}
            className="text-xs font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
          >
            Open Class Periods
          </button>
        </div>

        {!periodsData || periodsData.periods.length === 0 ? (
          <EmptyState
            title="No class periods scheduled today"
            description="Scheduled class periods and period announcements from the Principal will appear here."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {periodsData.periods.map((period) => (
              <div
                key={period.id}
                className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono tabular-nums font-semibold text-[var(--app-accent)]">
                      Period {period.periodNumber} · {period.startTime}–{period.endTime}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--app-text-muted)] capitalize">
                      {period.timingStatus.replace('_', ' ')}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold text-[var(--app-text-primary)] mt-1">
                    {period.title}
                  </h4>
                  <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
                    {period.className} · Sec {period.sectionName} · {period.subjectName}
                  </p>
                  {period.announcementNote && (
                    <p className="text-xs text-[var(--app-text-secondary)] mt-2 line-clamp-2 bg-[var(--app-bg-subtle)] p-2 rounded-lg border border-[var(--app-divider)]">
                      {period.announcementNote}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--app-divider)]">
                  <span className="text-xs font-mono tabular-nums text-[var(--app-text-muted)]">
                    {period.isAttendanceSubmitted
                      ? `Marked ${period.markedCount}/${period.totalStudents}`
                      : 'Pending'}
                  </span>
                  <Button
                    size="sm"
                    variant={period.isAttendanceSubmitted ? 'outline' : 'primary'}
                    onClick={() => navigate(`/teacher/periods?periodId=${period.id}`)}
                  >
                    <span>{period.isAttendanceSubmitted ? 'Update' : 'Mark Period'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Principal Announcements Feed */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
            Today’s Principal Circulars
          </h3>
          <button
            type="button"
            onClick={() => navigate('/teacher/announcements')}
            className="text-xs font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
          >
            View all circulars
          </button>
        </div>

        {data.announcements.length === 0 ? (
          <EmptyState
            title="No circulars for today"
            description="Only circulars scheduled for today appear here. Expired circulars are automatically removed."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.announcements.slice(0, 2).map((ann) => (
              <AnnouncementCard
                key={ann.id}
                announcement={ann}
                isRead={Boolean(user && ann.readByUserIds.includes(user.id))}
                onSelect={handleOpenCircular}
              />
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(selectedCircular)}
        onClose={() => setSelectedCircular(null)}
        title={selectedCircular?.title || ''}
        subtitle={
          selectedCircular
            ? `Active Date: ${formatDisplayDate(selectedCircular.circularDate || selectedCircular.publishedAt)}`
            : undefined
        }
      >
        {selectedCircular && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--app-text-secondary)] leading-relaxed whitespace-pre-line">
              {selectedCircular.body}
            </p>
            <CircularAttachment
              attachmentName={selectedCircular.attachmentName}
              attachmentUrl={selectedCircular.attachmentUrl}
            />
            <div className="flex justify-end pt-2">
              <Button size="sm" onClick={() => setSelectedCircular(null)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
