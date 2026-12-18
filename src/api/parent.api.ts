import { apiClient } from './axios';
import {
  normalizeAnnouncement,
  normalizeArray,
  normalizeAttendanceRecord,
  normalizeChildSummary,
  normalizeLeaveRequest,
  normalizeParentPeriodAttendanceItem,
  normalizeParentPeriodUpdate,
  unwrapLaravelResource,
} from './laravelAdapters';
import type {
  Announcement,
  AttendanceRecord,
  ChildSummary,
  DailyPeriodCountSummary,
  LeaveRequest,
  ParentPeriodAttendanceItem,
  ParentPeriodUpdateNotification,
} from '../types/school';

export type { ChildSummary };

export const parentApi = {
  async getMyChildren(_parentId: number): Promise<ChildSummary[]> {
    const { data } = await apiClient.get('/parent/children');
    return normalizeArray(data, normalizeChildSummary);
  },

  async getChildAttendance(
    studentId: number,
    year: number,
    monthIndexZeroBased: number
  ): Promise<{
    summary: {
      totalSchoolDays: number;
      presentDays: number;
      absentDays: number;
      lateDays: number;
      excusedDays: number;
      attendancePct: number;
    };
    monthRecords: AttendanceRecord[];
    periodSummaryByDate: Record<string, DailyPeriodCountSummary>;
  }> {
    const { data } = await apiClient.get(`/parent/children/${studentId}/attendance`, {
      params: {
        year,
        month: monthIndexZeroBased + 1,
      },
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    const summaryRaw = (raw.summary || {}) as Record<string, unknown>;
    const rawPeriodMap = (raw.periodSummaryByDate ??
      raw.period_summary_by_date ??
      {}) as Record<string, Record<string, unknown>>;

    const periodSummaryByDate: Record<string, DailyPeriodCountSummary> = {};
    for (const [dateKey, val] of Object.entries(rawPeriodMap)) {
      if (!val || typeof val !== 'object') continue;
      periodSummaryByDate[dateKey] = {
        totalPeriods: Number(val.totalPeriods ?? val.total_periods ?? 0),
        markedPeriods: Number(val.markedPeriods ?? val.marked_periods ?? 0),
        present: Number(val.present ?? 0),
        late: Number(val.late ?? 0),
        absent: Number(val.absent ?? 0),
        excused: Number(val.excused ?? 0),
      };
    }

    return {
      summary: {
        totalSchoolDays: Number(summaryRaw.totalSchoolDays ?? summaryRaw.total_school_days ?? 0),
        presentDays: Number(summaryRaw.presentDays ?? summaryRaw.present_days ?? 0),
        absentDays: Number(summaryRaw.absentDays ?? summaryRaw.absent_days ?? 0),
        lateDays: Number(summaryRaw.lateDays ?? summaryRaw.late_days ?? 0),
        excusedDays: Number(summaryRaw.excusedDays ?? summaryRaw.excused_days ?? 0),
        attendancePct: Number(summaryRaw.attendancePct ?? summaryRaw.attendance_pct ?? 100),
      },
      monthRecords: normalizeArray(
        raw.monthRecords ?? raw.month_records,
        normalizeAttendanceRecord
      ),
      periodSummaryByDate,
    };
  },

  async getAnnouncementsForChild(sectionId: number | null): Promise<Announcement[]> {
    const { data } = await apiClient.get('/parent/announcements', {
      params: sectionId ? { section_id: sectionId } : undefined,
    });
    return normalizeArray(data, normalizeAnnouncement);
  },

  async markAnnouncementRead(announcementId: number, _userId: number): Promise<Announcement> {
    const { data } = await apiClient.post(`/announcements/${announcementId}/read`);
    return normalizeAnnouncement(data);
  },

  async getLeaveRequests(_parentId: number, studentId?: number): Promise<LeaveRequest[]> {
    const { data } = await apiClient.get('/parent/leave-requests', {
      params: studentId ? { student_id: studentId } : undefined,
    });
    return normalizeArray(data, normalizeLeaveRequest);
  },

  async submitLeaveRequest(payload: {
    studentId: number;
    parentId: number;
    startDate: string;
    endDate: string;
    reason: string;
  }): Promise<LeaveRequest> {
    const { data } = await apiClient.post('/parent/leave-requests', {
      student_id: payload.studentId,
      start_date: payload.startDate,
      end_date: payload.endDate,
      reason: payload.reason.trim(),
    });
    return normalizeLeaveRequest(data);
  },

  async getChildPeriodAttendance(
    studentId: number,
    date?: string
  ): Promise<{
    studentId: number;
    date: string;
    periods: ParentPeriodAttendanceItem[];
  }> {
    const { data } = await apiClient.get(`/parent/children/${studentId}/period-attendance`, {
      params: date ? { date } : undefined,
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      studentId: Number(raw.studentId ?? raw.student_id ?? studentId),
      date: String(raw.date || date || ''),
      periods: normalizeArray(raw.periods, normalizeParentPeriodAttendanceItem),
    };
  },

  async getPeriodUpdates(): Promise<ParentPeriodUpdateNotification[]> {
    const { data } = await apiClient.get('/parent/period-updates');
    return normalizeArray(data, normalizeParentPeriodUpdate);
  },
};

