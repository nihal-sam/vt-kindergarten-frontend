import { apiClient } from './axios';
import {
  normalizeAnnouncement,
  normalizeArray,
  normalizeAttendanceRecord,
  normalizeClassPeriod,
  normalizeLeaveRequest,
  normalizePeriodRoster,
  normalizeSchoolClass,
  normalizeSection,
  normalizeSectionRoster,
  normalizeStudent,
  normalizeTeacherSectionSummary,
  unwrapLaravelResource,
} from './laravelAdapters';
import type {
  Announcement,
  AttendanceRecord,
  AttendanceStatus,
  ClassPeriod,
  LeaveRequest,
  PeriodRosterForTeacher,
  SchoolClass,
  Section,
  SectionRosterForDate,
  Student,
  TeacherSectionSummary,
} from '../types/school';

export type { SectionRosterForDate, TeacherSectionSummary };

export interface SubmitAttendancePayload {
  sectionId: number;
  date: string;
  markedBy: number;
  entries: {
    studentId: number;
    status: AttendanceStatus;
    remark?: string;
  }[];
}

export const teacherApi = {
  async getDashboard(_teacherId: number): Promise<{
    assignedSections: TeacherSectionSummary[];
    pendingLeaveCount: number;
    announcements: Announcement[];
  }> {
    const { data } = await apiClient.get('/teacher/dashboard');
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};

    return {
      assignedSections: normalizeArray(
        raw.assignedSections ?? raw.assigned_sections,
        normalizeTeacherSectionSummary
      ),
      pendingLeaveCount: Number(raw.pendingLeaveCount ?? raw.pending_leave_count ?? 0),
      announcements: normalizeArray(raw.announcements, normalizeAnnouncement),
    };
  },

  async getSectionRosterForDate(
    sectionId: number,
    date: string
  ): Promise<SectionRosterForDate> {
    const { data } = await apiClient.get(`/teacher/sections/${sectionId}/attendance`, {
      params: { date },
    });
    return normalizeSectionRoster(data);
  },

  async submitAttendance(payload: SubmitAttendancePayload): Promise<{ savedCount: number }> {
    const { data } = await apiClient.post(`/teacher/sections/${payload.sectionId}/attendance`, {
      date: payload.date,
      entries: payload.entries.map((entry) => ({
        student_id: entry.studentId,
        status: entry.status,
        remark: entry.remark?.trim() || '',
      })),
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      savedCount: Number(raw.savedCount ?? raw.saved_count ?? payload.entries.length),
    };
  },

  async getMonthlyRegister(
    _teacherId: number,
    sectionId: number | null,
    year: number,
    monthIndexZeroBased: number
  ): Promise<{
    sections: { section: Section; classInfo: SchoolClass }[];
    selectedSectionId: number;
    students: Student[];
    records: AttendanceRecord[];
  }> {
    const { data } = await apiClient.get('/teacher/attendance-history', {
      params: {
        section_id: sectionId ?? undefined,
        year,
        month: monthIndexZeroBased + 1,
      },
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    const rawSections = Array.isArray(raw.sections) ? raw.sections : [];

    return {
      sections: rawSections.map((item) => {
        const entry = (item || {}) as Record<string, unknown>;
        return {
          section: normalizeSection(entry.section),
          classInfo: normalizeSchoolClass(entry.classInfo ?? entry.class_info),
        };
      }),
      selectedSectionId: Number(raw.selectedSectionId ?? raw.selected_section_id ?? sectionId ?? 0),
      students: normalizeArray(raw.students, normalizeStudent),
      records: normalizeArray(raw.records, normalizeAttendanceRecord),
    };
  },

  async getLeaveRequests(_teacherId: number): Promise<
    {
      leave: LeaveRequest;
      studentName: string;
      rollNo: string;
      classSectionLabel: string;
      parentName: string;
    }[]
  > {
    const { data } = await apiClient.get('/teacher/leave-requests');
    const items = Array.isArray(data)
      ? data
      : Array.isArray((data as Record<string, unknown>)?.data)
        ? ((data as Record<string, unknown>).data as unknown[])
        : [];

    return items.map((item) => {
      const row = (item || {}) as Record<string, unknown>;
      return {
        leave: normalizeLeaveRequest(row.leave ?? row),
        studentName: String(row.studentName ?? row.student_name ?? 'Student'),
        rollNo: String(row.rollNo ?? row.roll_no ?? '-'),
        classSectionLabel: String(
          row.classSectionLabel ?? row.class_section_label ?? '-'
        ),
        parentName: String(row.parentName ?? row.parent_name ?? 'Parent'),
      };
    });
  },

  async reviewLeaveRequest(
    leaveId: number,
    status: 'approved' | 'rejected',
    _reviewerId: number
  ): Promise<LeaveRequest> {
    const { data } = await apiClient.patch(`/teacher/leave-requests/${leaveId}`, { status });
    return normalizeLeaveRequest(data);
  },

  async markAnnouncementRead(announcementId: number, _userId: number): Promise<Announcement> {
    const { data } = await apiClient.post(`/announcements/${announcementId}/read`);
    return normalizeAnnouncement(data);
  },

  async getClassPeriods(date?: string): Promise<{
    date: string;
    dateCounts: Record<string, number>;
    periods: ClassPeriod[];
  }> {
    const { data } = await apiClient.get('/teacher/class-periods', {
      params: date ? { date } : undefined,
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    const rawCounts =
      raw.dateCounts && typeof raw.dateCounts === 'object'
        ? (raw.dateCounts as Record<string, unknown>)
        : raw.date_counts && typeof raw.date_counts === 'object'
          ? (raw.date_counts as Record<string, unknown>)
          : {};
    const dateCounts: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawCounts)) {
      dateCounts[k] = Number(v || 0);
    }
    return {
      date: String(raw.date || date || ''),
      dateCounts,
      periods: normalizeArray(raw.periods, normalizeClassPeriod),
    };
  },

  async acknowledgeClassPeriod(periodId: number): Promise<ClassPeriod> {
    const { data } = await apiClient.post(`/teacher/class-periods/${periodId}/acknowledge`);
    return normalizeClassPeriod(data);
  },

  async getPeriodRoster(periodId: number): Promise<PeriodRosterForTeacher> {
    const { data } = await apiClient.get(`/teacher/class-periods/${periodId}/attendance`);
    return normalizePeriodRoster(data);
  },

  async submitPeriodAttendance(
    periodId: number,
    entries: { studentId: number; status: AttendanceStatus; remark?: string }[]
  ): Promise<{ savedCount: number; period: ClassPeriod }> {
    const { data } = await apiClient.post(`/teacher/class-periods/${periodId}/attendance`, {
      entries: entries.map((entry) => ({
        student_id: entry.studentId,
        status: entry.status,
        remark: entry.remark?.trim() || '',
      })),
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      savedCount: Number(raw.savedCount ?? raw.saved_count ?? entries.length),
      period: normalizeClassPeriod(raw.period),
    };
  },
};

