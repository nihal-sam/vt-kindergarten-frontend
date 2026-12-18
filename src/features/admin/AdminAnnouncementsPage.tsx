import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarClock, Download, FileText, Paperclip, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { resolveAttachmentUrl } from '../../api/axios';
import { adminApi } from '../../api/admin.api';
import { useAuth } from '../../auth/AuthContext';
import { AnnouncementCard, getAudienceLabel } from '../../components/shared/AnnouncementCard';
import { CircularAttachment } from '../../components/shared/CircularAttachment';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import type { Announcement } from '../../types/school';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';
import { applyLaravelErrorsToForm, extractApiErrorMessage } from '../../utils/parseApiError';

const announcementSchema = z.object({
  title: z.string().min(4, 'Circular title is required'),
  body: z.string().min(10, 'Provide clear circular details'),
  audience: z.enum(['all', 'teachers', 'parents', 'section']),
  targetSectionId: z.string().optional(),
  priority: z.enum(['normal', 'urgent']),
  circularDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid active date for this circular')
    .refine((val) => val >= todayISO(), {
      message: 'Circular date cannot be in the past',
    }),
});

type AnnouncementFormValues = z.infer<typeof announcementSchema>;

export function AdminAnnouncementsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedCircular, setSelectedCircular] = useState<Announcement | null>(null);
  const [confirmDeleteCircular, setConfirmDeleteCircular] = useState<Announcement | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  useEffect(() => {
    if (searchParams.get('action') === 'create') {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-announcements'],
    queryFn: () => adminApi.getAnnouncements(),
  });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AnnouncementFormValues>({
    resolver: zodResolver(announcementSchema),
    defaultValues: {
      audience: 'all',
      priority: 'normal',
      circularDate: todayISO(),
    },
  });

  const audienceValue = watch('audience');

  const createMutation = useMutation({
    mutationFn: (values: AnnouncementFormValues) =>
      adminApi.createAnnouncement(
        {
          title: values.title,
          body: values.body,
          audience: values.audience,
          targetSectionId:
            values.audience === 'section' && values.targetSectionId
              ? Number(values.targetSectionId)
              : null,
          priority: values.priority,
          circularDate: values.circularDate,
          attachment: attachmentFile,
          attachmentName: attachmentFile?.name || null,
          scheduledFor: values.circularDate,
        },
        user!.id
      ),
    onSuccess: (created, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin-announcements'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['layout-announcements'] });
      reset({
        audience: 'all',
        priority: 'normal',
        title: '',
        body: '',
        circularDate: todayISO(),
      });
      setAttachmentFile(null);
      setCreateOpen(false);
      const push = created.pushDelivery;
      if (push?.status === 'sent') {
        toast.success(
          `Circular scheduled for ${formatDisplayDate(vars.circularDate)} · Mobile push sent to ${push.sentCount} parent device(s).`
        );
      } else if (push?.status === 'partial') {
        toast.warning(
          `Circular scheduled · Push delivered to ${push.sentCount}/${push.targetedTokens} device(s).`
        );
      } else if (push?.status === 'no_tokens') {
        toast.success(
          `Circular scheduled for ${formatDisplayDate(vars.circularDate)}. No parent mobile device tokens registered yet.`
        );
      } else if (push?.status === 'no_credentials' || push?.status === 'failed') {
        toast.warning(
          `Circular published, but mobile push did not send: ${push.reason || 'Check Firebase server credentials.'}`
        );
      } else {
        toast.success(
          `Circular scheduled for ${formatDisplayDate(vars.circularDate)}. It will auto-delete after that date.`
        );
      }
    },
    onError: (err) => {
      const mapped = applyLaravelErrorsToForm(err, setError);
      if (!mapped) {
        toast.error(extractApiErrorMessage(err, 'Unable to publish announcement'));
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminApi.deleteAnnouncement(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-announcements'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['layout-announcements'] });
      setConfirmDeleteCircular(null);
      setSelectedCircular(null);
      toast.success('Circular deleted permanently.');
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Unable to delete circular'));
    },
  });

  if (isLoading) {
    return <TableSkeleton rows={4} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load school circulars.</p>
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
            Date-Scoped Circulars & Announcements
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Circulars appear to Teachers and Parents strictly on their active date and are automatically deleted once that date passes.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            reset({
              audience: 'all',
              priority: 'normal',
              title: '',
              body: '',
              circularDate: todayISO(),
            });
            setAttachmentFile(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>New Announcement</span>
        </Button>
      </div>

      {data.announcements.length === 0 ? (
        <EmptyState
          title="No active or upcoming circulars"
          description="Publish a circular for today or an upcoming school date. Expired circulars are cleaned up automatically."
          actionLabel="Create Circular"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.announcements.map((item) => (
            <AnnouncementCard
              key={item.id}
              announcement={item}
              isRead={Boolean(user && item.readByUserIds.includes(user.id))}
              classes={data.classes}
              sections={data.sections}
              showReadReceiptStats
              onSelect={setSelectedCircular}
              onDelete={setConfirmDeleteCircular}
              isDeleting={deleteMutation.isPending && confirmDeleteCircular?.id === item.id}
            />
          ))}
        </div>
      )}

      {/* Create Circular Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Publish Date-Scoped Circular"
        subtitle="Recipients only see this circular on its selected Active Date; it auto-deletes after that date."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Title</label>
            <input
              type="text"
              placeholder="e.g. Winter Pajama Day Celebration"
              {...register('title')}
              className={inputCls}
            />
            {errors.title && (
              <p className="text-xs text-rose-500 mt-1">{errors.title.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Target Audience
              </label>
              <select {...register('audience')} className={inputCls}>
                <option value="all">All School</option>
                <option value="teachers">Teachers Only</option>
                <option value="parents">Parents Only</option>
                <option value="section">Specific Class / Section</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">Priority</label>
              <select {...register('priority')} className={inputCls}>
                <option value="normal">Normal Circular</option>
                <option value="urgent">Urgent (Pinned Banner)</option>
              </select>
            </div>
          </div>

          {audienceValue === 'section' && (
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Choose Section
              </label>
              <select {...register('targetSectionId')} className={inputCls}>
                {data.sections.map((sec) => {
                  const cls = data.classes.find((c) => c.id === sec.classId);
                  return (
                    <option key={sec.id} value={sec.id}>
                      {cls?.name} · Section {sec.name}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
              Message Body
            </label>
            <textarea
              rows={4}
              placeholder="Write clear instructions for parents and teachers..."
              {...register('body')}
              className="w-full p-3 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
            />
            {errors.body && (
              <p className="text-xs text-rose-500 mt-1">{errors.body.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Attachment (PDF / Image)
              </label>
              <label className="h-10 px-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-inset)] flex items-center gap-2 text-xs text-[var(--app-text-muted)] cursor-pointer hover:border-[var(--app-border-strong)] hover:text-[var(--app-text-primary)]">
                <Paperclip className="h-3.5 w-3.5 text-[var(--app-accent)]" />
                <span className="truncate">{attachmentFile?.name || 'Attach file (optional)'}</span>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1">
                Circular Active Date (Required)
              </label>
              <input
                type="date"
                min={todayISO()}
                {...register('circularDate')}
                className={`${inputCls} font-mono`}
              />
              {errors.circularDate && (
                <p className="text-xs text-rose-500 mt-1">{errors.circularDate.message}</p>
              )}
            </div>
          </div>

          <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
            <CalendarClock className="h-4 w-4 text-amber-500 shrink-0" />
            <span>
              This circular will only be visible to Teachers/Parents on its selected Active Date and automatically deleted once that date expires.
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isSubmitting || createMutation.isPending}>
              Publish Circular
            </Button>
          </div>
        </form>
      </Modal>

      {/* Circular Detail Modal */}
      <Modal
        open={Boolean(selectedCircular)}
        onClose={() => setSelectedCircular(null)}
        title={selectedCircular?.title || ''}
        subtitle={
          selectedCircular
            ? `${getAudienceLabel(selectedCircular, data.classes, data.sections)} · Active Date: ${formatDisplayDate(selectedCircular.circularDate || selectedCircular.publishedAt)}`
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
            <div className="pt-3 border-t border-[var(--app-border)] flex items-center justify-between text-xs text-[var(--app-text-muted)]">
              <span>
                Read Receipts:{' '}
                <strong className="font-mono text-[var(--app-text-primary)]">
                  {selectedCircular.readByUserIds.length} / {selectedCircular.targetCount}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setConfirmDeleteCircular(selectedCircular)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => setSelectedCircular(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(confirmDeleteCircular)}
        onClose={() => setConfirmDeleteCircular(null)}
        title="Delete Circular"
        subtitle="This action removes the circular immediately for all teachers and parents."
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--app-text-secondary)]">
            Are you sure you want to delete{' '}
            <strong className="text-[var(--app-text-primary)]">{confirmDeleteCircular?.title}</strong>?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDeleteCircular(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={deleteMutation.isPending}
              onClick={() => confirmDeleteCircular && deleteMutation.mutate(confirmDeleteCircular.id)}
            >
              Delete Circular
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
