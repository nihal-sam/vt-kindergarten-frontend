import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CloudUpload, Download, Printer, Search } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '../../api/admin.api';
import { uploadFileToDrive } from '../../api/googleDrive.api';
import { getGoogleDriveAccessToken, googleDriveSignIn } from '../../lib/googleDriveAuth';
import { offsetDaysISO, todayISO } from '../../utils/formatDate';
import { buildCsvBlob, exportToCsv } from '../../utils/csv';
import { extractApiErrorMessage } from '../../utils/parseApiError';
import { GoogleSignInButton } from '../../components/shared/GoogleSignInButton';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TableSkeleton } from '../../components/ui/Feedback';

export function AttendanceReportsPage() {
  const [startDate, setStartDate] = useState(offsetDaysISO(-30));
  const [endDate, setEndDate] = useState(todayISO());
  const [classId, setClassId] = useState<string>('all');
  const [sectionId, setSectionId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [savingToDrive, setSavingToDrive] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-reports', startDate, endDate, classId, sectionId, search],
    queryFn: () =>
      adminApi.getAttendanceReport({
        startDate,
        endDate,
        classId: classId === 'all' ? null : Number(classId),
        sectionId: sectionId === 'all' ? null : Number(sectionId),
        search,
      }),
  });

  if (isLoading) {
    return <TableSkeleton rows={6} />;
  }

  if (isError || !data) {
    return (
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[var(--app-text-primary)]">Unable to load attendance report.</p>
        <p className="text-xs text-[var(--app-text-muted)] mt-1">
          {extractApiErrorMessage(error, 'Verify the Laravel API connection and retry.')}
        </p>
        <Button onClick={() => refetch()} size="sm" className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const displayedRows = lowOnly
    ? data.rows.filter((r) => r.attendancePct < 75)
    : data.rows;

  const lowAttendanceCount = data.rows.filter((r) => r.attendancePct < 75).length;

  const availableSections =
    classId === 'all'
      ? data.sections
      : data.sections.filter((s) => s.classId === Number(classId));

  const csvHeaders = [
    'Roll No',
    'Student Name',
    'Class',
    'Section',
    'School Days',
    'Present',
    'Late',
    'Absent',
    'Excused',
    'Attendance %',
  ];

  const buildReportRows = () =>
    displayedRows.map((r) => [
      r.rollNo,
      r.studentName,
      r.className,
      r.sectionName,
      r.totalDays,
      r.presentDays,
      r.lateDays,
      r.absentDays,
      r.excusedDays,
      `${r.attendancePct}%`,
    ]);

  const handleExportCsv = () => {
    exportToCsv(
      `vt-kindergarten-attendance-${startDate}-to-${endDate}.csv`,
      csvHeaders,
      buildReportRows()
    );
  };

  const uploadReportToDriveWithToken = async (token: string) => {
    setSavingToDrive(true);
    try {
      const filename = `vt-kindergarten-attendance-${startDate}-to-${endDate}.csv`;
      const blob = buildCsvBlob(csvHeaders, buildReportRows());
      await uploadFileToDrive(token, blob, filename, 'text/csv');
      setDriveModalOpen(false);
      toast.success(`Saved "${filename}" to your Google Drive.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save report to Google Drive.');
    } finally {
      setSavingToDrive(false);
    }
  };

  const handleSaveToDriveClick = async () => {
    const token = getGoogleDriveAccessToken();
    if (!token) {
      setDriveModalOpen(true);
      return;
    }
    await uploadReportToDriveWithToken(token);
  };

  const handleGoogleSignInAndSave = async () => {
    setSavingToDrive(true);
    try {
      const { accessToken } = await googleDriveSignIn();
      await uploadReportToDriveWithToken(accessToken);
    } catch (err) {
      setSavingToDrive(false);
      toast.error(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const filterInputCls =
    'w-full h-9 px-2.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--app-text-primary)]">
            Attendance Reports & Low-Attendance Flagging
          </h2>
          <p className="text-sm text-[var(--app-text-muted)] mt-0.5">
            {lowAttendanceCount} student(s) currently below 75% attendance in selected range
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            <span>Print PDF</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleSaveToDriveClick()}
            disabled={displayedRows.length === 0 || savingToDrive}
            isLoading={savingToDrive}
          >
            <CloudUpload className="h-4 w-4" />
            <span>Save to Drive</span>
          </Button>
          <Button size="sm" onClick={handleExportCsv} disabled={displayedRows.length === 0}>
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end shadow-sm">
        <div>
          <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1">From Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={`${filterInputCls} font-mono`}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1">To Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={`${filterInputCls} font-mono`}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1">Class</label>
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setSectionId('all');
            }}
            className={filterInputCls}
          >
            <option value="all">All Classes</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1">Section</label>
          <select
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            className={filterInputCls}
          >
            <option value="all">All Sections</option>
            {availableSections.map((s) => {
              const cls = data.classes.find((c) => c.id === s.classId);
              const label =
                classId === 'all' && cls ? `${cls.name} · Section ${s.name}` : `Section ${s.name}`;
              return (
                <option key={s.id} value={s.id}>
                  {label}
                </option>
              );
            })}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--app-text-muted)] mb-1">Student</label>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--app-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or Roll..."
              className="w-full h-9 pl-8 pr-2.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-xs text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)]"
            />
          </div>
        </div>
        <div>
          <label className="flex items-center gap-2 h-9 px-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg-inset)] text-xs font-medium text-[var(--app-text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={lowOnly}
              onChange={(e) => setLowOnly(e.target.checked)}
              className="accent-rose-500"
            />
            <span>Below 75% only</span>
          </label>
        </div>
      </div>

      {/* Report Table */}
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg-subtle)] text-xs font-medium text-[var(--app-text-muted)]">
                <th className="py-3 px-5">Roll No</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Class · Section</th>
                <th className="py-3 px-4 text-right">Days</th>
                <th className="py-3 px-4 text-right">Present</th>
                <th className="py-3 px-4 text-right">Late</th>
                <th className="py-3 px-4 text-right">Absent</th>
                <th className="py-3 px-5 text-right">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-divider)] text-sm">
              {displayedRows.map((row) => {
                const isLow = row.attendancePct < 75;
                return (
                  <tr
                    key={row.studentId}
                    className={isLow ? 'bg-rose-500/8' : 'hover:bg-[var(--app-bg-hover)]/50'}
                  >
                    <td className="py-3 px-5 font-mono text-xs text-[var(--app-text-muted)]">
                      {row.rollNo}
                    </td>
                    <td className="py-3 px-4 font-medium text-[var(--app-text-primary)]">{row.studentName}</td>
                    <td className="py-3 px-4 text-[var(--app-text-secondary)]">
                      {row.className} · Sec {row.sectionName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--app-text-secondary)]">
                      {row.totalDays}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {row.presentDays}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {row.lateDays}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {row.absentDays}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono tabular-nums text-xs font-semibold px-2.5 py-1 rounded-md border ${
                          isLow
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {isLow && <AlertTriangle className="h-3.5 w-3.5" />}
                        <span>{row.attendancePct}%</span>
                        {isLow && <span className="font-sans">Low</span>}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {displayedRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-[var(--app-text-muted)]">
                    No student records match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        title="Save Attendance Report to Google Drive"
        subtitle="Connect your Google account with your permission to upload this CSV report directly to My Drive."
      >
        <div className="space-y-4 text-center py-2">
          <p className="text-sm text-[var(--app-text-secondary)]">
            File: <span className="font-mono font-semibold text-[var(--app-text-primary)]">{`vt-kindergarten-attendance-${startDate}-to-${endDate}.csv`}</span>
          </p>
          <div className="flex justify-center pt-1">
            <GoogleSignInButton
              onClick={() => void handleGoogleSignInAndSave()}
              disabled={savingToDrive}
              label={savingToDrive ? 'Uploading to Drive...' : 'Sign in with Google'}
            />
          </div>
          <div className="flex justify-end pt-2">
            <Button variant="ghost" onClick={() => setDriveModalOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
