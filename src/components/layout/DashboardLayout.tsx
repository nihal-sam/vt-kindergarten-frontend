import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Divider as MuiDivider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  Toolbar,
  Typography,
} from '@mui/material';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import PersonIcon from '@mui/icons-material/Person';
import LogoutIcon from '@mui/icons-material/Logout';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import MenuIcon from '@mui/icons-material/Menu';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  CalendarDays,
  GraduationCap,
  PieChart,
  ChevronDown,
  ClipboardCheck,
  Clock,
  FileBarChart2,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Megaphone,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { adminApi } from '../../api/admin.api';
import { teacherApi } from '../../api/teacher.api';
import { parentApi } from '../../api/parent.api';
import { useParentChild } from '../../features/parent/ParentChildContext';
import { useAppearance } from '../../context/AppearanceContext';
import { AppearanceSettings } from '../appearance/AppearanceSettings';
import { SchoolLogo } from '../shared/SchoolLogo';
import { todayISO } from '../../utils/formatDate';
import type {
  Announcement,
  ClassPeriod,
  ParentPeriodUpdateNotification,
  UserRole,
} from '../../types/school';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

const navByRole: Record<UserRole, NavItem[]> = {
  admin: [
    { label: 'Principal Overview', to: '/admin/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: 'Student Admission', to: '/admin/admissions-hub', icon: <GraduationCap className="h-4 w-4" /> },
    { label: 'Student Analytics', to: '/admin/student-analytics', icon: <PieChart className="h-4 w-4" /> },
    { label: 'Mark Attendance', to: '/admin/mark-attendance', icon: <ClipboardCheck className="h-4 w-4" /> },
    { label: 'Classes & Years', to: '/admin/classes', icon: <BookOpen className="h-4 w-4" /> },
    { label: 'Subjects', to: '/admin/subjects', icon: <BookMarked className="h-4 w-4" /> },
    { label: 'Teacher Matrix', to: '/admin/assignments', icon: <UserCheck className="h-4 w-4" /> },
    { label: 'People & CSV', to: '/admin/users', icon: <Users className="h-4 w-4" /> },
    { label: 'Circulars', to: '/admin/announcements', icon: <Megaphone className="h-4 w-4" /> },
    { label: 'Attendance Reports', to: '/admin/reports', icon: <FileBarChart2 className="h-4 w-4" /> },
    { label: 'Google Drive', to: '/drive', icon: <HardDrive className="h-4 w-4" /> },
  ],
  teacher: [
    { label: 'Classrooms', to: '/teacher/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: 'Leave Requests', to: '/teacher/leave-requests', icon: <ClipboardCheck className="h-4 w-4" /> },
    { label: 'Student Analytics', to: '/teacher/student-analytics', icon: <PieChart className="h-4 w-4" /> },
    { label: 'Circulars', to: '/teacher/announcements', icon: <Megaphone className="h-4 w-4" /> },
    { label: 'Google Drive', to: '/drive', icon: <HardDrive className="h-4 w-4" /> },
  ],
  parent: [
    { label: 'Attendance Calendar', to: '/parent/dashboard', icon: <CalendarDays className="h-4 w-4" /> },
    { label: 'Circulars', to: '/parent/announcements', icon: <Megaphone className="h-4 w-4" /> },
    { label: 'Leave Requests', to: '/parent/leave-requests', icon: <ClipboardCheck className="h-4 w-4" /> },
    { label: 'Google Drive', to: '/drive', icon: <HardDrive className="h-4 w-4" /> },
  ],
};

function getPageTitle(pathname: string): string {
  if (pathname.includes('/admin/dashboard')) return 'Principal Dashboard';
  if (pathname.includes('/admin/classes')) return 'Academic & Class Setup';
  if (pathname.includes('/admin/subjects')) return 'Subjects & Faculty Mapping';
  if (pathname.includes('/admin/assignments')) return 'Teacher Assignments';
  if (pathname.includes('/admin/users')) return 'People Management';
  if (pathname.includes('/admin/class-periods')) return 'Class Periods & Time Fixing';
  if (pathname.includes('/admin/announcements')) return 'Circulars & Announcements';
  if (pathname.includes('/admin/admissions-hub')) return 'Student Admission';
  if (pathname.includes('/admin/mark-attendance')) return 'Mark Daily Attendance';
  if (pathname.includes('/admin/reports')) return 'Attendance Reports';
  if (pathname.includes('/student-analytics')) return 'Student Attendance Analytics';
  if (pathname.includes('/teacher/dashboard')) return 'Teacher Dashboard';
  if (pathname.includes('/teacher/periods/') && pathname.includes('/attendance')) {
    return 'Mark Period Attendance';
  }
  if (pathname.includes('/teacher/periods')) return 'Class Periods & Attendance';
  if (pathname.includes('/teacher/attendance/')) return 'Mark Classroom Attendance';
  if (pathname.includes('/teacher/attendance-history')) return 'Monthly Register';
  if (pathname.includes('/teacher/leave-requests')) return 'Leave Requests Inbox';
  if (pathname.includes('/teacher/announcements')) return 'School Circulars';
  if (pathname.includes('/parent/dashboard') || pathname.includes('/parent/attendance'))
    return 'Attendance Overview';
  if (pathname.includes('/parent/announcements')) return 'School Circulars';
  if (pathname.includes('/parent/leave-requests')) return 'Leave Requests';
  if (pathname.includes('/drive')) return 'Google Drive';
  if (pathname.includes('/profile')) return 'Profile & Security';
  return 'VT Kindergarten School';
}

function ParentChildSwitcher() {
  const { childrenList, selectedChild, setSelectedChildId } = useParentChild();
  if (childrenList.length === 0) return null;

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="child-switcher" className="hidden sm:inline text-xs text-white/85 font-medium">
        Child:
      </label>
      <div className="relative">
        <select
          id="child-switcher"
          value={selectedChild?.student.id ?? ''}
          onChange={(e) => setSelectedChildId(Number(e.target.value))}
          className="h-8 pl-3 pr-7 rounded-lg bg-white/15 border border-white/25 text-xs font-medium text-white appearance-none cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
        >
          {childrenList.map((item) => (
            <option key={item.student.id} value={item.student.id} className="bg-slate-800 text-white">
              {item.student.name} ({item.classInfo.name} · {item.section.name})
            </option>
          ))}
        </select>
        <ChevronDown className="h-3.5 w-3.5 text-white/80 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
      </div>
    </div>
  );
}

export function DashboardLayout() {
  const [openingAdmission, setOpeningAdmission] = useState(false);
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, activeColor, setDialogOpen } = useAppearance();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifAnchor, setNotifAnchor] = useState<HTMLElement | null>(null);
  const [userMenuAnchor, setUserMenuAnchor] = useState<HTMLElement | null>(null);
  const [dismissedUrgentIds, setDismissedUrgentIds] = useState<number[]>([]);

  const role = user?.role || 'parent';
  const navItems = navByRole[role];

  const { data: roleAnnouncements = [] } = useQuery<Announcement[]>({
    queryKey: ['layout-announcements', role, user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      if (!user) return [];
      if (user.role === 'admin') {
        const res = await adminApi.getAnnouncements();
        return res.announcements;
      }
      if (user.role === 'teacher') {
        const res = await teacherApi.getDashboard(user.id);
        return res.announcements;
      }
      return parentApi.getAnnouncementsForChild(null);
    },
  });

  const { data: teacherPeriods = [] } = useQuery<ClassPeriod[]>({
    queryKey: ['layout-teacher-periods', user?.id],
    enabled: Boolean(user && user.role === 'teacher'),
    refetchInterval: 20000,
    queryFn: async () => {
      const res = await teacherApi.getClassPeriods(todayISO());
      return res.periods;
    },
  });

  const { data: parentPeriodUpdates = [] } = useQuery<ParentPeriodUpdateNotification[]>({
    queryKey: ['parent-period-updates', user?.id],
    enabled: Boolean(user && user.role === 'parent'),
    refetchInterval: 10000,
    queryFn: () => parentApi.getPeriodUpdates(),
  });

  const unreadAnnouncements = useMemo(() => {
    if (!user) return [];
    return roleAnnouncements.filter((a) => !a.readByUserIds.includes(user.id));
  }, [roleAnnouncements, user]);

  const unreadTeacherPeriods = useMemo(() => {
    if (!user || user.role !== 'teacher') return [];
    return teacherPeriods.filter(
      (p) =>
        !p.readByTeacherIds.includes(user.id) ||
        p.timingStatus === 'live' ||
        p.timingStatus === 'starting_soon'
    );
  }, [teacherPeriods, user]);

  const totalNotifBadgeCount =
    unreadAnnouncements.length +
    (role === 'teacher' ? unreadTeacherPeriods.length : 0) +
    (role === 'parent' ? parentPeriodUpdates.length : 0);

  const urgentBanner = useMemo(() => {
    if (!user || user.role === 'admin') return null;
    return (
      unreadAnnouncements.find(
        (a) => a.priority === 'urgent' && !dismissedUrgentIds.includes(a.id)
      ) || null
    );
  }, [user, unreadAnnouncements, dismissedUrgentIds]);

  const pageTitle = getPageTitle(location.pathname);
  const roleLabel =
    role === 'admin' ? 'Principal Portal' : role === 'teacher' ? 'Teacher Portal' : 'Parent Portal';

  const announcementsPath =
    role === 'admin'
      ? '/admin/announcements'
      : role === 'teacher'
        ? '/teacher/announcements'
        : '/parent/announcements';

  return (
    <div className="relative min-h-screen dashboard-canvas flex text-[var(--app-text-primary)] transition-colors duration-200">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-[var(--app-bg-sidebar)] border-r border-[var(--app-border)] flex flex-col transition-transform duration-200 lg:translate-x-0 shadow-sm ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div
          className="h-16 px-5 flex items-center justify-between border-b border-white/15 text-white transition-colors duration-200"
          style={{ backgroundColor: activeColor }}
        >
          <Link
            to={`/${role}/dashboard`}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
            onClick={() => setSidebarOpen(false)}
          >
            <SchoolLogo className="h-9 w-9 shadow-xs" />
            <span className="font-display text-sm font-bold tracking-tight text-white">
              VT Kindergarten
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive =
              location.pathname.startsWith(item.to) ||
              (openingAdmission && item.to === '/admin/admissions-hub');
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={(e) => {
                  setSidebarOpen(false);
                  if (item.to === '/admin/admissions-hub') {
                    e.preventDefault();
                    setOpeningAdmission(true);
                    setTimeout(() => {
                      navigate('/admin/admissions-hub');
                    }, 480);
                  }
                }}
                className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? 'text-white'
                    : 'text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-lg shadow-sm"
                    style={{ backgroundColor: activeColor }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--app-border)] space-y-1">
          <NavLink
            to="/profile"
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                isActive
                  ? 'text-white shadow-sm'
                  : 'text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:bg-[var(--app-bg-hover)]'
              }`
            }
            style={({ isActive }) => (isActive ? { backgroundColor: activeColor } : undefined)}
          >
            <UserCog className="h-4 w-4" />
            <span>Profile & Security</span>
          </NavLink>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-[var(--app-text-secondary)] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors duration-150 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Dynamic MUI AppBar */}
        <AppBar
          className="no-print"
          position={settings.fixedHeader ? 'sticky' : 'static'}
          elevation={2}
          sx={{
            bgcolor: activeColor,
            color: '#ffffff',
            transition: 'background-color 0.2s ease',
            borderBottom: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <Toolbar
            sx={{
              minHeight: { xs: 64, sm: 64 },
              px: { xs: 2, sm: 4 },
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
              <IconButton
                color="inherit"
                aria-label="Open navigation menu"
                onClick={() => setSidebarOpen(true)}
                sx={{ display: { lg: 'none' }, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 2 }}
              >
                <MenuIcon fontSize="small" />
              </IconButton>
              <SchoolLogo className="h-8 w-8 shadow-xs lg:hidden" />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                <Typography
                  variant="body2"
                  sx={{
                    display: { xs: 'none', sm: 'inline' },
                    color: 'rgba(255,255,255,0.82)',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {roleLabel}
                </Typography>
                <Typography
                  aria-hidden="true"
                  sx={{ display: { xs: 'none', sm: 'inline' }, color: 'rgba(255,255,255,0.45)' }}
                >
                  /
                </Typography>
                <Typography
                  variant="subtitle1"
                  component="h1"
                  noWrap
                  sx={{ fontWeight: 700, color: '#ffffff', fontFamily: 'var(--font-display)' }}
                >
                  {pageTitle}
                </Typography>
              </Box>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexShrink: 0 }}>
              {role === 'parent' && <ParentChildSwitcher />}

              {/* Notification Bell */}
              <IconButton
                color="inherit"
                aria-label="View circulars and notifications"
                onClick={(e) => setNotifAnchor(e.currentTarget)}
                sx={{
                  border: '1px solid rgba(255,255,255,0.25)',
                  borderRadius: 2,
                  bgcolor: 'rgba(255,255,255,0.1)',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' },
                }}
              >
                <Badge badgeContent={totalNotifBadgeCount} color="error">
                  <NotificationsNoneIcon fontSize="small" />
                </Badge>
              </IconButton>

              <Popover
                open={Boolean(notifAnchor)}
                anchorEl={notifAnchor}
                onClose={() => setNotifAnchor(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                slotProps={{
                  paper: {
                    sx: { width: 340, borderRadius: 2.5, mt: 1, overflow: 'hidden', boxShadow: 8 },
                  },
                }}
              >
                <Box
                  sx={{
                    px: 2,
                    py: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottom: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 700 }}>
                    Notifications & Today&apos;s Circulars
                  </Typography>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifAnchor(null);
                      navigate(role === 'teacher' ? '/teacher/periods' : announcementsPath);
                    }}
                    className="text-xs font-semibold hover:underline cursor-pointer"
                    style={{ color: activeColor }}
                  >
                    View all
                  </button>
                </Box>
                <Box sx={{ maxHeight: 340, overflowY: 'auto' }}>
                  {role === 'teacher' && teacherPeriods.length > 0 && (
                    <Box sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block', px: 2, pt: 1.25, pb: 0.5, fontWeight: 700 }}
                      >
                        Today&apos;s Class Periods
                      </Typography>
                      {teacherPeriods.slice(0, 4).map((p) => (
                        <button
                          key={`period-${p.id}`}
                          type="button"
                          onClick={() => {
                            setNotifAnchor(null);
                            navigate(`/teacher/periods?periodId=${p.id}`);
                          }}
                          className="w-full text-left px-4 py-2.5 border-b border-[var(--app-divider)] last:border-b-0 hover:bg-[var(--app-bg-hover)] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-sky-600 dark:text-sky-400">
                              Period {p.periodNumber} · {p.startTime}–{p.endTime}
                            </span>
                            <span className="text-[var(--app-text-muted)]">
                              {p.timingStatus === 'live'
                                ? 'Live Now'
                                : p.timingStatus === 'starting_soon'
                                  ? 'Starting Soon'
                                  : p.isAttendanceSubmitted
                                    ? 'Marked'
                                    : 'Pending'}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[var(--app-text-primary)] mt-0.5 line-clamp-1">
                            {p.title} ({p.className} · Sec {p.sectionName})
                          </p>
                          {p.announcementNote && (
                            <p className="text-[11px] text-[var(--app-text-muted)] mt-0.5 line-clamp-1">
                              {p.announcementNote}
                            </p>
                          )}
                        </button>
                      ))}
                    </Box>
                  )}

                  {role === 'parent' && parentPeriodUpdates.length > 0 && (
                    <Box sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block', px: 2, pt: 1.25, pb: 0.5, fontWeight: 700 }}
                      >
                        Today&apos;s Class Period Attendance Updates
                      </Typography>
                      {parentPeriodUpdates.slice(0, 5).map((upd) => (
                        <button
                          key={`upd-${upd.id}`}
                          type="button"
                          onClick={() => {
                            setNotifAnchor(null);
                            navigate('/parent/dashboard');
                          }}
                          className="w-full text-left px-4 py-2.5 border-b border-[var(--app-divider)] last:border-b-0 hover:bg-[var(--app-bg-hover)] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[var(--app-text-primary)]">
                              {upd.studentName} · Period {upd.periodNumber}
                            </span>
                            <span
                              className={`font-semibold capitalize ${
                                upd.status === 'present'
                                  ? 'text-emerald-600'
                                  : upd.status === 'absent'
                                    ? 'text-rose-500'
                                    : upd.status === 'late'
                                      ? 'text-amber-600'
                                      : 'text-sky-600'
                              }`}
                            >
                              {upd.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--app-text-muted)] mt-0.5 line-clamp-1">
                            {upd.subjectName} ({upd.startTime}–{upd.endTime})
                          </p>
                        </button>
                      ))}
                    </Box>
                  )}

                  {roleAnnouncements.slice(0, 4).map((item) => {
                    const isRead = user ? item.readByUserIds.includes(user.id) : true;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setNotifAnchor(null);
                          navigate(announcementsPath);
                        }}
                        className="w-full text-left px-4 py-3 border-b border-[var(--app-divider)] last:border-b-0 hover:bg-[var(--app-bg-hover)] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={
                              item.priority === 'urgent'
                                ? 'font-semibold text-rose-500'
                                : 'font-semibold text-emerald-600'
                            }
                          >
                            {item.priority === 'urgent' ? 'Urgent' : 'Circular'}
                          </span>
                          <span className="text-[var(--app-text-muted)]">
                            {isRead ? 'Read' : 'Unread'}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-[var(--app-text-primary)] mt-1 line-clamp-2">
                          {item.title}
                        </p>
                      </button>
                    );
                  })}
                  {roleAnnouncements.length === 0 &&
                    (role !== 'teacher' || teacherPeriods.length === 0) &&
                    (role !== 'parent' || parentPeriodUpdates.length === 0) && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', textAlign: 'center', py: 3, px: 2 }}
                    >
                      No notifications or circulars scheduled for today.
                    </Typography>
                  )}
                </Box>
              </Popover>

              {/* Top-Right User Account Menu */}
              <button
                type="button"
                onClick={(e) => setUserMenuAnchor(e.currentTarget)}
                aria-haspopup="menu"
                aria-expanded={Boolean(userMenuAnchor)}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-white/25 bg-white/12 hover:bg-white/20 transition-colors cursor-pointer"
              >
                <Avatar
                  sx={{
                    width: 28,
                    height: 28,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    bgcolor: 'rgba(255,255,255,0.22)',
                    color: '#fff',
                  }}
                >
                  {user?.name?.charAt(0) || 'U'}
                </Avatar>
                <div className="hidden sm:block text-left leading-tight">
                  <span className="block text-xs font-semibold text-white max-w-32 truncate">
                    {user?.name}
                  </span>
                  {user?.username && (
                    <span className="block text-[10px] font-mono text-white/80">
                      @{user.username}
                    </span>
                  )}
                </div>
                <KeyboardArrowDownIcon sx={{ fontSize: 16, color: 'rgba(255,255,255,0.85)' }} />
              </button>

              <Menu
                anchorEl={userMenuAnchor}
                open={Boolean(userMenuAnchor)}
                onClose={() => setUserMenuAnchor(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                slotProps={{
                  paper: {
                    sx: { width: 220, borderRadius: 2.5, mt: 1, boxShadow: 8 },
                  },
                }}
              >
                <Box sx={{ px: 2, py: 1.25 }}>
                  <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
                    {user?.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                    @{user?.username} · {roleLabel}
                  </Typography>
                </Box>
                <MuiDivider />
                <MenuItem
                  onClick={() => {
                    setUserMenuAnchor(null);
                    navigate('/profile');
                  }}
                >
                  <ListItemIcon>
                    <PersonIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Profile & Security" />
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setUserMenuAnchor(null);
                    setDialogOpen(true);
                  }}
                >
                  <ListItemIcon>
                    <PaletteOutlinedIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Appearance" />
                </MenuItem>
                <MuiDivider />
                <MenuItem
                  onClick={() => {
                    setUserMenuAnchor(null);
                    logout();
                  }}
                  sx={{ color: 'error.main' }}
                >
                  <ListItemIcon sx={{ color: 'error.main' }}>
                    <LogoutIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Sign Out" />
                </MenuItem>
              </Menu>
            </Box>
          </Toolbar>
        </AppBar>

        {/* Urgent Announcement Banner for Teachers & Parents */}
        {urgentBanner && (
          <div className="no-print bg-rose-600/12 border-b border-rose-500/35 px-4 sm:px-8 py-2.5">
            <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
                <p className="text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-200 truncate">
                  Urgent: {urgentBanner.title}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate(announcementsPath)}
                  className="text-xs font-semibold text-rose-600 dark:text-rose-300 hover:underline cursor-pointer"
                >
                  Open Circular
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedUrgentIds((prev) => [...prev, urgentBanner.id])
                  }
                  aria-label="Dismiss urgent banner"
                  className="text-xs text-rose-600/80 dark:text-rose-300/80 hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Animated Viewport Container */}
        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8">
          <div className="max-w-[1360px] mx-auto">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <Outlet />
            </motion.div>
          </div>
        </main>
      </div>

      {/* Floating Appearance Settings Fab + Popover + User Menu Dialog */}
      <AppearanceSettings />

      {/* Premium Student Admission Sun Transition Overlay */}
      {openingAdmission && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[1500] flex items-center justify-center bg-[#FFFDF9]/95 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="text-center space-y-3 px-6"
          >
            <img
              src="/assets/loading-sun.png"
              alt="VT Kindergarten Sun"
              className="mx-auto h-24 w-24 object-contain animate-spin"
              style={{ animationDuration: '6s' }}
            />
            <h3 className="font-display text-2xl font-extrabold text-[#FF6B35]">
              VT Kindergarten
            </h3>
            <p className="text-sm font-semibold text-slate-600">
              Student Admission
            </p>
            <div className="flex items-center justify-center gap-1.5 pt-1">
              <span className="h-2 w-2 rounded-full bg-[#FF6B35] animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="h-2 w-2 rounded-full bg-[#F59E0B] animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="h-2 w-2 rounded-full bg-[#0D9488] animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}
