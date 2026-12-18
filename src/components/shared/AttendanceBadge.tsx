import React from 'react';
import { Check, Clock, ShieldCheck, X } from 'lucide-react';
import type { AttendanceStatus, LeaveStatus } from '../../types/school';

const statusConfig: Record<
  AttendanceStatus,
  { label: string; classes: string; icon: React.ReactNode }
> = {
  present: {
    label: 'Present',
    classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
    icon: <Check className="h-3.5 w-3.5" />,
  },
  absent: {
    label: 'Absent',
    classes: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
    icon: <X className="h-3.5 w-3.5" />,
  },
  late: {
    label: 'Late',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  excused: {
    label: 'Excused',
    classes: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
    icon: <ShieldCheck className="h-3.5 w-3.5" />,
  },
};

export function AttendanceBadge({ status }: { status: AttendanceStatus }) {
  const cfg = statusConfig[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 ${cfg.classes}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
}

const leaveConfig: Record<LeaveStatus, { label: string; classes: string }> = {
  pending: {
    label: 'Pending Review',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  },
  approved: {
    label: 'Approved',
    classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
  },
};

export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  const cfg = leaveConfig[status];
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}
