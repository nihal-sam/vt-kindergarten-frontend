import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { resolveAttachmentUrl } from '../../api/axios';
import { parentApi } from '../../api/parent.api';
import { useAuth } from '../../auth/AuthContext';
import { useParentChild } from './ParentChildContext';
import { useAppearance } from '../../context/AppearanceContext';
import { AnnouncementCard } from '../../components/shared/AnnouncementCard';
import { CircularAttachment } from '../../components/shared/CircularAttachment';
import { Button } from '../../components/ui/Button';
import { EmptyState, TableSkeleton } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import type { Announcement } from '../../types/school';
import { formatDisplayDate } from '../../utils/formatDate';
import { extractApiErrorMessage } from '../../utils/parseApiError';

export function ParentAnnouncementsPage() {
  const { user } = useAuth();
  const { selectedChild } = useParentChild();
  const { activeColor } = useAppearance();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'urgent' | 'section'>('all');
  const [selected, setSelected] = useState<Announcement | null>(null);

  const { data: items = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['parent-announcements', selectedChild?.section.id],
    queryFn: () =>
      parentApi.getAnnouncementsForChild(selectedChild?.section.id ?? null),
    enabled: Boolean(user),
  });

  const markReadMutation = useMutation({
    mutationFn: (announcementId: number) =>
      parentApi.markAnnouncementRead(announcementId, user!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parent-announcements'] });
      queryClient.invalidateQueries({ queryKey: ['layout-announcements'] });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, 'Unable to update read receipt')),
  });

  if (isLoading) {
    return <TableSkeleton rows={4} />;
  }

  if (isError) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load school circulars.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the school server connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const filtered = items.filter((a) => {
    if (filter === 'urgent') return a.priority === 'urgent';
    if (filter === 'section') return a.audience === 'section';
    return true;
  });

  const handleOpen = (item: Announcement) => {
    setSelected(item);
    if (user && !item.readByUserIds.includes(user.id)) {
      markReadMutation.mutate(item.id);
    }
  };

  const attachmentHref = resolveAttachmentUrl(selected?.attachmentUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
            Today’s School Circulars & Notices
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            Viewing today’s active notices for {selectedChild?.student.name || 'your child'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-lg">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'urgent', label: 'Urgent' },
              { key: 'section', label: 'Class Specific' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.key
                  ? 'text-white font-semibold shadow-xs'
                  : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
              }`}
              style={filter === tab.key ? { backgroundColor: activeColor } : undefined}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No circulars for today"
          description="Only circulars active for today’s date are shown. Expired circulars are removed automatically."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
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
