import React from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, FileText, Trash2 } from 'lucide-react';
import type { Announcement, Section, SchoolClass } from '../../types/school';
import { formatDisplayDate, todayISO } from '../../utils/formatDate';
import { Button } from '../ui/Button';
import { CircularAttachment, isImageAttachment } from './CircularAttachment';

interface AnnouncementCardProps {
  announcement: Announcement;
  isRead: boolean;
  classes?: SchoolClass[];
  sections?: Section[];
  showReadReceiptStats?: boolean;
  onSelect?: (announcement: Announcement) => void;
  onDelete?: (announcement: Announcement) => void;
  isDeleting?: boolean;
}

export function getAudienceLabel(
  announcement: Announcement,
  classes?: SchoolClass[],
  sections?: Section[]
): string {
  if (announcement.audience === 'all') return 'All School';
  if (announcement.audience === 'teachers') return 'Teachers Only';
  if (announcement.audience === 'parents') return 'Parents Only';
  if (announcement.audience === 'section' && announcement.targetSectionId) {
    const sec = sections?.find((s) => s.id === announcement.targetSectionId);
    const cls = classes?.find((c) => c.id === sec?.classId);
    if (cls && sec) return `${cls.name} · Section ${sec.name}`;
    return 'Specific Class';
  }
  return 'School Circular';
}

export function AnnouncementCard({
  announcement,
  isRead,
  classes,
  sections,
  showReadReceiptStats = false,
  onSelect,
  onDelete,
  isDeleting = false,
}: AnnouncementCardProps) {
  const isUrgent = announcement.priority === 'urgent';
  const audienceLabel = getAudienceLabel(announcement, classes, sections);
  const activeDate = announcement.circularDate || announcement.publishedAt.slice(0, 10);
  const isScheduledFuture = activeDate > todayISO();

  return (
    <article
      className={`border rounded-xl p-5 transition-all duration-150 shadow-sm ${
        isUrgent
          ? 'bg-rose-500/8 border-rose-500/40'
          : 'bg-[var(--app-bg-surface)] border-[var(--app-border)] hover:border-[var(--app-border-strong)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--app-text-muted)] mb-2">
        <div className="flex flex-wrap items-center gap-2">
          {isUrgent ? (
            <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-3.5 w-3.5" />
              Urgent Circular
            </span>
          ) : (
            <span className="font-semibold text-[var(--app-accent)]">School Circular</span>
          )}
          <span aria-hidden="true">·</span>
          <span>{audienceLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-600 dark:text-amber-300 font-medium">
            <CalendarClock className="h-3 w-3" />
            {isScheduledFuture
              ? `Scheduled: ${formatDisplayDate(activeDate)}`
              : `Active: ${formatDisplayDate(activeDate)}`}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {showReadReceiptStats ? (
            <span className="font-mono tabular-nums text-xs text-[var(--app-text-muted)]">
              Read {announcement.readByUserIds.length} / {announcement.targetCount}
            </span>
          ) : isRead ? (
            <span className="inline-flex items-center gap-1 text-xs text-[var(--app-text-muted)]">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Read
            </span>
          ) : (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Unread</span>
          )}
        </div>
      </div>

      <h3 className="text-base font-semibold text-[var(--app-text-primary)] leading-snug">
        {announcement.title}
      </h3>
      <p className="text-sm text-[var(--app-text-secondary)] mt-1.5 leading-relaxed line-clamp-2">
        {announcement.body}
      </p>

      {isImageAttachment(announcement.attachmentName, announcement.attachmentUrl) &&
        announcement.attachmentUrl && (
          <div className="mt-3">
            <CircularAttachment
              attachmentName={announcement.attachmentName}
              attachmentUrl={announcement.attachmentUrl}
              compact
            />
          </div>
        )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {announcement.attachmentName ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--app-text-secondary)]">
            <FileText className="h-3.5 w-3.5 text-[var(--app-accent)]" />
            <span>{announcement.attachmentName}</span>
          </span>
        ) : (
          <span className="text-[11px] text-[var(--app-text-muted)]">
            Auto-deletes after {formatDisplayDate(activeDate)}
          </span>
        )}

        <div className="flex items-center gap-2">
          {onDelete && (
            <Button
              variant="ghost"
              size="sm"
              disabled={isDeleting}
              onClick={() => onDelete(announcement)}
              className="text-rose-600 dark:text-rose-400 hover:bg-rose-500/12"
              aria-label={`Delete circular ${announcement.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </Button>
          )}
          {onSelect && (
            <Button variant="outline" size="sm" onClick={() => onSelect(announcement)}>
              {isRead || showReadReceiptStats ? 'View Circular' : 'Read & Acknowledge'}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
