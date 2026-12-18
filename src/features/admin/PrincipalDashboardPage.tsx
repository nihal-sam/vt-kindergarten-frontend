import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Clock,
  Megaphone,
  Plus,
  UserPlus,
  Users,
} from 'lucide-react';
import { adminApi } from '../../api/admin.api';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { Skeleton, TableSkeleton } from '../../components/ui/Feedback';
import { AnnouncementCard } from '../../components/shared/AnnouncementCard';
import { useAuth } from '../../auth/AuthContext';
import { useAppearance } from '../../context/AppearanceContext';

export function PrincipalDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings, activeColor } = useAppearance();
  const [trendRange, setTrendRange] = useState<'7d' | '30d'>('7d');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => adminApi.getDashboard(),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-xl" />
        <TableSkeleton rows={5} />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center shadow-sm">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">
          Unable to load Principal dashboard metrics.
        </p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the Laravel API server connection and try again.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const classTrends = data.classTrends;
  const pendingClassCount = data.kpis.totalSectionsCount - data.kpis.submittedSectionsCount;
  const isDark = settings.mode === 'dark';

  return (
    <div className="space-y-6 pt-2">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--app-text-primary)]">
            Morning Campus Overview
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            {data.kpis.submittedSectionsCount} of {data.kpis.totalSectionsCount} classrooms submitted today · {pendingClassCount} pending before 10:00 AM
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/admin/class-periods')}
          >
            <Clock className="h-4 w-4" />
            <span>Class Periods</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/admin/assignments')}
          >
            <Users className="h-4 w-4" />
            <span>Assign Teacher</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/admin/users?action=add-student')}
          >
            <UserPlus className="h-4 w-4" />
            <span>Add Student</span>
          </Button>
          <Button
            size="sm"
            onClick={() => navigate('/admin/announcements?action=create')}
          >
            <Plus className="h-4 w-4" />
            <span>Post Announcement</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
          <p className="text-xs font-medium text-[var(--app-text-muted)]">Total Students</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-[var(--app-text-primary)] mt-2">
            {data.kpis.totalStudents}
          </p>
          <p className="text-xs text-[var(--app-text-muted)] mt-1">Enrolled across Nursery–Prep</p>
        </div>

        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
          <p className="text-xs font-medium text-[var(--app-text-muted)]">Active Teachers</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-[var(--app-text-primary)] mt-2">
            {data.kpis.totalTeachers}
          </p>
          <p className="text-xs text-[var(--app-text-muted)] mt-1">
            Assigned to {data.kpis.totalSectionsCount} sections
          </p>
        </div>

        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
          <p className="text-xs font-medium text-[var(--app-text-muted)]">Today’s Attendance Rate</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-emerald-600 dark:text-emerald-400 mt-2">
            {data.kpis.todayAttendanceRate}%
          </p>
          <p className="text-xs text-[var(--app-text-muted)] mt-1">
            Based on {data.kpis.submittedSectionsCount} submitted rosters
          </p>
        </div>

        <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-5 shadow-sm">
          <p className="text-xs font-medium text-[var(--app-text-muted)]">Pending Leave Requests</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-amber-600 dark:text-amber-400 mt-2">
            {data.kpis.pendingLeaveRequests}
          </p>
          <p className="text-xs text-[var(--app-text-muted)] mt-1">Awaiting class teacher review</p>
        </div>
      </div>

      {/* Attendance Trend Chart + Recent Circulars */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 flex flex-col shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
                Class-Wise Attendance Flow
              </h3>
              <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
                Separate daily Present vs. Absent student flow charts for each class
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[var(--app-bg-inset)] border border-[var(--app-border)] rounded-lg">
              <button
                type="button"
                onClick={() => setTrendRange('7d')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  trendRange === '7d'
                    ? 'text-white shadow-xs'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                }`}
                style={trendRange === '7d' ? { backgroundColor: activeColor } : undefined}
              >
                Last 7 Days
              </button>
              <button
                type="button"
                onClick={() => setTrendRange('30d')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  trendRange === '30d'
                    ? 'text-white shadow-xs'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                }`}
                style={trendRange === '30d' ? { backgroundColor: activeColor } : undefined}
              >
                Last 30 Days
              </button>
            </div>
          </div>

          {classTrends.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-12 text-xs text-[var(--app-text-muted)]">
              No class-level attendance trend data available yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {classTrends.map((cls) => {
                const points = trendRange === '7d' ? cls.trend7Days : cls.trend30Days;
                const latestPoint = points[points.length - 1];
                const presentGradId = `presentGrad-${cls.classId}`;
                const absentGradId = `absentGrad-${cls.classId}`;

                return (
                  <div
                    key={cls.classId}
                    className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg-inset)] p-4 flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div>
                        <h4 className="text-sm font-semibold text-[var(--app-text-primary)]">
                          {cls.className}
                        </h4>
                        <p className="text-[11px] text-[var(--app-text-muted)]">
                          {cls.ageGroup ? `${cls.ageGroup} · ` : ''}
                          {cls.totalStudents} students
                          {cls.sectionNames.length > 0 ? ` · Sec ${cls.sectionNames.join(', ')}` : ''}
                        </p>
                      </div>
                      {latestPoint && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
                          {latestPoint.rate}% latest
                        </span>
                      )}
                    </div>

                    <div className="h-44 w-full">
                      {points.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-xs text-[var(--app-text-muted)]">
                          No attendance recorded in this range.
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={points} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                            <defs>
                              <linearGradient id={presentGradId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={activeColor} stopOpacity={0.35} />
                                <stop offset="95%" stopColor={activeColor} stopOpacity={0.02} />
                              </linearGradient>
                              <linearGradient id={absentGradId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.32} />
                                <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke={isDark ? '#25466d' : '#e2e8f0'}
                              vertical={false}
                            />
                            <XAxis
                              dataKey="label"
                              tick={{ fill: isDark ? '#93acc9' : '#5a7393', fontSize: 10 }}
                              axisLine={{ stroke: isDark ? '#25466d' : '#d5e1ef' }}
                              tickLine={false}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fill: isDark ? '#93acc9' : '#5a7393', fontSize: 10 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: isDark ? '#122945' : '#ffffff',
                                borderColor: isDark ? '#25466d' : '#d5e1ef',
                                borderRadius: '10px',
                                fontSize: '11px',
                                color: isDark ? '#f1f6fc' : '#0f2544',
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="present"
                              name="Present"
                              stroke={activeColor}
                              strokeWidth={2}
                              fill={`url(#${presentGradId})`}
                              dot={{ r: 2.5, fill: activeColor }}
                              activeDot={{ r: 4 }}
                            />
                            <Area
                              type="monotone"
                              dataKey="absent"
                              name="Absent / Excused"
                              stroke="#F43F5E"
                              strokeWidth={2}
                              fill={`url(#${absentGradId})`}
                              dot={{ r: 2.5, fill: '#F43F5E' }}
                              activeDot={{ r: 4 }}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[var(--app-text-muted)] mt-2 pt-2 border-t border-[var(--app-divider)]">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: activeColor }}
                        />
                        Present
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-rose-500" />
                        Absent / Excused
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-semibold text-[var(--app-text-primary)]">Active Circulars</h3>
              <button
                type="button"
                onClick={() => navigate('/admin/announcements')}
                className="text-xs font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            <div className="space-y-3">
              {data.recentAnnouncements.slice(0, 3).map((item) => (
                <div key={item.id} className="pb-3 border-b border-[var(--app-divider)] last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--app-text-muted)]">
                    <span
                      className={
                        item.priority === 'urgent'
                          ? 'font-semibold text-rose-500'
                          : 'font-semibold text-[var(--app-accent)]'
                      }
                    >
                      {item.priority === 'urgent' ? 'Urgent' : 'Notice'} · {item.circularDate}
                    </span>
                    <span className="font-mono tabular-nums">
                      {item.readByUserIds.length}/{item.targetCount} read
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[var(--app-text-primary)] mt-1 line-clamp-2">
                    {item.title}
                  </p>
                </div>
              ))}
              {data.recentAnnouncements.length === 0 && (
                <p className="text-xs text-[var(--app-text-muted)] py-4">No active or upcoming circulars.</p>
              )}
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            className="w-full mt-5"
            onClick={() => navigate('/admin/announcements?action=create')}
          >
            <Megaphone className="h-4 w-4" />
            <span>New Circular</span>
          </Button>
        </div>
      </div>

      {/* Class Attendance Status Table */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-[var(--app-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--app-text-primary)]">
              Today’s Classroom Submission Status
            </h3>
            <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
              Monitor which class teachers have submitted daily attendance before 10:00 AM
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/admin/reports')}>
            Full Attendance Report
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-muted)]">
                <th className="py-3 px-6">Class & Section</th>
                <th className="py-3 px-4">Class Teacher</th>
                <th className="py-3 px-4 text-right">Students</th>
                <th className="py-3 px-4 text-right">Present</th>
                <th className="py-3 px-4 text-right">Absent / Late</th>
                <th className="py-3 px-6 text-right">Submission Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-divider)] text-sm">
              {data.classStatuses.map((row) => (
                <tr key={row.sectionId} className="hover:bg-[var(--app-bg-hover)]/50 transition-colors">
                  <td className="py-3.5 px-6 font-medium text-[var(--app-text-primary)]">
                    {row.className} · Section {row.sectionName}
                  </td>
                  <td className="py-3.5 px-4 text-[var(--app-text-secondary)]">{row.teacherName}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[var(--app-text-primary)]">
                    {row.totalStudents}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {row.isSubmitted ? row.presentCount : '—'}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[var(--app-text-muted)]">
                    {row.isSubmitted ? `${row.absentCount} / ${row.lateCount}` : '—'}
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    {row.isSubmitted ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-xs font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Submitted</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/35 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                        <Clock className="h-3.5 w-3.5" />
                        <span>Not Submitted</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Latest Broadcast Preview */}
      {data.recentAnnouncements[0] && (
        <AnnouncementCard
          announcement={data.recentAnnouncements[0]}
          isRead={Boolean(user && data.recentAnnouncements[0].readByUserIds.includes(user.id))}
          showReadReceiptStats
          onSelect={() => navigate('/admin/announcements')}
        />
      )}
    </div>
  );
}
