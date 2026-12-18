import React from 'react';
import { Inbox } from 'lucide-react';
import { Button } from './Button';

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-[var(--app-bg-hover)] ${className}`}
      aria-hidden="true"
    />
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 space-y-3 shadow-sm">
      <div className="flex items-center justify-between pb-3 border-b border-[var(--app-border)]">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-8 w-28" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="grid grid-cols-12 gap-4 items-center py-2">
          <Skeleton className="col-span-2 h-4" />
          <Skeleton className="col-span-4 h-4" />
          <Skeleton className="col-span-3 h-4" />
          <Skeleton className="col-span-3 h-4" />
        </div>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: EmptyStateProps) {
  return (
    <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl px-6 py-12 text-center shadow-sm">
      <div className="mx-auto mb-3 h-11 w-11 rounded-lg bg-[var(--app-bg-subtle)] border border-[var(--app-border)] text-[var(--app-text-muted)] flex items-center justify-center">
        {icon || <Inbox className="h-5 w-5" />}
      </div>
      <h3 className="text-base font-semibold text-[var(--app-text-primary)]">{title}</h3>
      <p className="text-sm text-[var(--app-text-muted)] max-w-md mx-auto mt-1.5">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button onClick={onAction} size="sm">
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
