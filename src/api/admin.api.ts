import { apiClient } from './axios';
import {
  normalizeAcademicYear,
  normalizeAnnouncement,
  normalizeArray,
  normalizeClassAttendanceTrend,
  normalizeClassPeriod,
  normalizeClassSubmissionStatus,
  normalizeSchoolClass,
  normalizeSection,
  normalizeStudent,
  normalizeSubject,
  normalizeSubjectAssignment,
  normalizeTrendPoint,
  normalizeUser,
  unwrapLaravelResource,
} from './laravelAdapters';
import type {
  AcademicYear,
  Announcement,
  AnnouncementAudience,
  AnnouncementPriority,
  ClassAttendanceTrend,
  ClassPeriod,
  ClassSubmissionStatus,
  DailyTrendPoint,
  SchoolClass,
  Section,
  Student,
  Subject,
  SubjectAssignment,
  User,
} from '../types/school';

export interface PrincipalDashboardData {
  kpis: {
    totalStudents: number;
    totalTeachers: number;
    todayAttendanceRate: number;
    pendingLeaveRequests: number;
    submittedSectionsCount: number;
    totalSectionsCount: number;
  };
  trend7Days: DailyTrendPoint[];
  trend30Days: DailyTrendPoint[];
  classTrends: ClassAttendanceTrend[];
  classStatuses: ClassSubmissionStatus[];
  recentAnnouncements: Announcement[];
}

export interface CreateTeacherPayload {
  name: string;
  username: string;
  email: string;
  phone: string;
  password: string;
  subjectSpecialty?: string;
}

export interface CreateStudentPayload {
  rollNo: string;
  name: string;
  sectionId: number;
  guardianName: string;
  guardianPhone: string;
  parentId?: number | null;
}

export interface CreateParentPayload {
  name: string;
  username: string;
  email: string;
  phone: string;
  password: string;
  childIds: number[];
}

export interface CreateAnnouncementPayload {
  title: string;
  body: string;
  audience: AnnouncementAudience;
  targetSectionId?: number | null;
  priority: AnnouncementPriority;
  circularDate: string;
  attachment?: File | null;
  attachmentName?: string | null;
  scheduledFor?: string | null;
}

export interface AttendanceReportRow {
  studentId: number;
  rollNo: string;
  studentName: string;
  className: string;
  sectionName: string;
  totalDays: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  excusedDays: number;
  attendancePct: number;
}

function normalizeAttendanceReportRow(rawInput: unknown): AttendanceReportRow {
  const raw = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<string, unknown>;
  return {
    studentId: Number(raw.studentId ?? raw.student_id ?? 0),
    rollNo: String(raw.rollNo ?? raw.roll_no ?? ''),
    studentName: String(raw.studentName ?? raw.student_name ?? ''),
    className: String(raw.className ?? raw.class_name ?? '-'),
    sectionName: String(raw.sectionName ?? raw.section_name ?? '-'),
    totalDays: Number(raw.totalDays ?? raw.total_days ?? 0),
    presentDays: Number(raw.presentDays ?? raw.present_days ?? 0),
    lateDays: Number(raw.lateDays ?? raw.late_days ?? 0),
    absentDays: Number(raw.absentDays ?? raw.absent_days ?? 0),
    excusedDays: Number(raw.excusedDays ?? raw.excused_days ?? 0),
    attendancePct: Number(raw.attendancePct ?? raw.attendance_pct ?? 100),
  };
}

export const adminApi = {
  async getDashboard(): Promise<PrincipalDashboardData> {
    const { data } = await apiClient.get<unknown>('/admin/dashboard');
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    const rawKpis = (raw.kpis && typeof raw.kpis === 'object' ? raw.kpis : {}) as Record<
      string,
      unknown
    >;

    return {
      kpis: {
        totalStudents: Number(rawKpis.totalStudents ?? rawKpis.total_students ?? 0),
        totalTeachers: Number(rawKpis.totalTeachers ?? rawKpis.total_teachers ?? 0),
        todayAttendanceRate: Number(
          rawKpis.todayAttendanceRate ?? rawKpis.today_attendance_rate ?? 0
        ),
        pendingLeaveRequests: Number(
          rawKpis.pendingLeaveRequests ?? rawKpis.pending_leave_requests ?? 0
        ),
        submittedSectionsCount: Number(
          rawKpis.submittedSectionsCount ?? rawKpis.submitted_sections_count ?? 0
        ),
        totalSectionsCount: Number(
          rawKpis.totalSectionsCount ?? rawKpis.total_sections_count ?? 0
        ),
      },
      trend7Days: normalizeArray(raw.trend7Days ?? raw.trend_7_days, normalizeTrendPoint),
      trend30Days: normalizeArray(raw.trend30Days ?? raw.trend_30_days, normalizeTrendPoint),
      classTrends: normalizeArray(
        raw.classTrends ?? raw.class_trends,
        normalizeClassAttendanceTrend
      ),
      classStatuses: normalizeArray(
        raw.classStatuses ?? raw.class_statuses,
        normalizeClassSubmissionStatus
      ),
      recentAnnouncements: normalizeArray(
        raw.recentAnnouncements ?? raw.recent_announcements,
        normalizeAnnouncement
      ),
    };
  },

  async getAcademics(): Promise<{
    academicYears: AcademicYear[];
    classes: SchoolClass[];
    sections: Section[];
    subjects: Subject[];
    subjectAssignments: SubjectAssignment[];
    teachers: User[];
  }> {
    const { data } = await apiClient.get<unknown>('/admin/academics');
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      academicYears: normalizeArray(
        raw.academicYears ?? raw.academic_years,
        normalizeAcademicYear
      ),
      classes: normalizeArray(raw.classes, normalizeSchoolClass).sort((a, b) => a.order - b.order),
      sections: normalizeArray(raw.sections, normalizeSection),
      subjects: normalizeArray(raw.subjects, normalizeSubject),
      subjectAssignments: normalizeArray(
        raw.subjectAssignments ?? raw.subject_assignments,
        normalizeSubjectAssignment
      ),
      teachers: normalizeArray(raw.teachers, normalizeUser),
    };
  },

  async setActiveAcademicYear(yearId: number): Promise<AcademicYear[]> {
    const { data } = await apiClient.post<unknown>(`/admin/academic-years/${yearId}/activate`);
    const unwrapped = unwrapLaravelResource<unknown>(data);
    if (Array.isArray(unwrapped)) {
      return unwrapped.map(normalizeAcademicYear);
    }
    const obj = (unwrapped && typeof unwrapped === 'object' ? unwrapped : {}) as Record<
      string,
      unknown
    >;
    return normalizeArray(obj.academicYears ?? obj.academic_years ?? [], normalizeAcademicYear);
  },

  async createAcademicYear(payload: {
    label: string;
    startDate: string;
    endDate: string;
  }): Promise<AcademicYear> {
    const { data } = await apiClient.post<unknown>('/admin/academic-years', {
      label: payload.label.trim(),
      start_date: payload.startDate,
      end_date: payload.endDate,
    });
    return normalizeAcademicYear(data);
  },

  async createClass(payload: { name: string; ageGroup: string }): Promise<SchoolClass> {
    const { data } = await apiClient.post<unknown>('/admin/classes', {
      name: payload.name.trim(),
      age_group: payload.ageGroup.trim(),
    });
    return normalizeSchoolClass(data);
  },

  async updateClass(classId: number, payload: { name: string; ageGroup: string }): Promise<SchoolClass> {
    const { data } = await apiClient.patch<unknown>(`/admin/classes/${classId}`, {
      name: payload.name.trim(),
      age_group: payload.ageGroup.trim(),
    });
    return normalizeSchoolClass(data);
  },

  async deleteClass(classId: number): Promise<void> {
    await apiClient.delete(`/admin/classes/${classId}`);
  },

  async createSection(payload: {
    classId: number;
    name: string;
    roomNumber: string;
  }): Promise<Section> {
    const { data } = await apiClient.post<unknown>('/admin/sections', {
      class_id: payload.classId,
      name: payload.name.trim(),
      room_number: payload.roomNumber.trim(),
    });
    return normalizeSection(data);
  },

  async updateSection(
    sectionId: number,
    payload: { name: string; roomNumber: string }
  ): Promise<Section> {
    const { data } = await apiClient.patch<unknown>(`/admin/sections/${sectionId}`, {
      name: payload.name.trim(),
      room_number: payload.roomNumber.trim(),
    });
    return normalizeSection(data);
  },

  async deleteSection(sectionId: number): Promise<void> {
    await apiClient.delete(`/admin/sections/${sectionId}`);
  },

  async createSubject(payload: {
    name: string;
    code: string;
    teacherId?: number | null;
  }): Promise<Subject> {
    const { data } = await apiClient.post<unknown>('/admin/subjects', {
      name: payload.name.trim(),
      code: payload.code.trim().toUpperCase(),
      teacher_id: payload.teacherId ?? null,
    });
    return normalizeSubject(data);
  },

  async updateSubject(
    subjectId: number,
    payload: { name: string; code: string; teacherId?: number | null }
  ): Promise<Subject> {
    const { data } = await apiClient.put<unknown>(`/admin/subjects/${subjectId}`, {
      name: payload.name.trim(),
      code: payload.code.trim().toUpperCase(),
      teacher_id: payload.teacherId ?? null,
    });
    return normalizeSubject(data);
  },

  async deleteSubject(subjectId: number): Promise<void> {
    await apiClient.delete(`/admin/subjects/${subjectId}`);
  },

  async assignClassTeacher(sectionId: number, teacherId: number | null): Promise<Section> {
    const { data } = await apiClient.put<unknown>(`/admin/sections/${sectionId}/class-teacher`, {
      teacher_id: teacherId,
    });
    return normalizeSection(data);
  },

  async assignSubjectTeacher(
    sectionId: number,
    subjectId: number,
    teacherId: number | null
  ): Promise<SubjectAssignment> {
    const { data } = await apiClient.put<unknown>('/admin/assignments/subject', {
      section_id: sectionId,
      subject_id: subjectId,
      teacher_id: teacherId,
    });
    return normalizeSubjectAssignment(data);
  },

  async getPeople(): Promise<{
    teachers: User[];
    parents: User[];
    students: Student[];
    classes: SchoolClass[];
    sections: Section[];
    subjects: Subject[];
  }> {
    const { data } = await apiClient.get<unknown>('/admin/people');
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      teachers: normalizeArray(raw.teachers, normalizeUser),
      parents: normalizeArray(raw.parents, normalizeUser),
      students: normalizeArray(raw.students, normalizeStudent),
      classes: normalizeArray(raw.classes, normalizeSchoolClass),
      sections: normalizeArray(raw.sections, normalizeSection),
      subjects: normalizeArray(raw.subjects, normalizeSubject),
    };
  },

  async createTeacher(payload: CreateTeacherPayload): Promise<User> {
    const { data } = await apiClient.post<unknown>('/admin/teachers', {
      name: payload.name.trim(),
      username: payload.username.trim().toLowerCase(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      password: payload.password,
      subject_specialty: payload.subjectSpecialty?.trim() || undefined,
    });
    return normalizeUser(data);
  },

  async toggleTeacherActive(teacherId: number): Promise<User> {
    const { data } = await apiClient.patch<unknown>(`/admin/teachers/${teacherId}/toggle-status`);
    return normalizeUser(data);
  },

  async updateTeacher(
    teacherId: number,
    payload: { name: string; email: string; phone: string; subjectSpecialty?: string; password?: string }
  ): Promise<User> {
    const { data } = await apiClient.patch<unknown>(`/admin/teachers/${teacherId}`, {
      name: payload.name.trim(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      subject_specialty: payload.subjectSpecialty?.trim() || undefined,
      ...(payload.password ? { password: payload.password } : {}),
    });
    return normalizeUser(data);
  },

  async deleteTeacher(teacherId: number): Promise<void> {
    await apiClient.delete(`/admin/teachers/${teacherId}`);
  },

  async createStudent(payload: CreateStudentPayload): Promise<Student> {
    const { data } = await apiClient.post<unknown>('/admin/students', {
      roll_no: payload.rollNo.trim().toUpperCase(),
      name: payload.name.trim(),
      section_id: payload.sectionId,
      guardian_name: payload.guardianName.trim(),
      guardian_phone: payload.guardianPhone.trim(),
      parent_id: payload.parentId ?? null,
    });
    return normalizeStudent(data);
  },

  async updateStudent(
    studentId: number,
    payload: { rollNo: string; name: string; sectionId: number; guardianName: string; guardianPhone: string }
  ): Promise<Student> {
    const { data } = await apiClient.patch<unknown>(`/admin/students/${studentId}`, {
      roll_no: payload.rollNo.trim().toUpperCase(),
      name: payload.name.trim(),
      section_id: payload.sectionId,
      guardian_name: payload.guardianName.trim(),
      guardian_phone: payload.guardianPhone.trim(),
    });
    return normalizeStudent(data);
  },

  async deleteStudent(studentId: number): Promise<void> {
    await apiClient.delete(`/admin/students/${studentId}`);
  },

  async bulkImportStudents(
    rows: {
      rollNo: string;
      name: string;
      sectionId: number;
      guardianName: string;
      guardianPhone: string;
    }[]
  ): Promise<{ importedCount: number; skippedDuplicates: number }> {
    const { data } = await apiClient.post<unknown>('/admin/students/bulk-import', {
      students: rows.map((row) => ({
        roll_no: row.rollNo.trim().toUpperCase(),
        name: row.name.trim(),
        section_id: row.sectionId,
        guardian_name: row.guardianName.trim(),
        guardian_phone: row.guardianPhone.trim(),
      })),
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      importedCount: Number(raw.importedCount ?? raw.imported_count ?? 0),
      skippedDuplicates: Number(raw.skippedDuplicates ?? raw.skipped_duplicates ?? 0),
    };
  },

  async createParent(payload: CreateParentPayload): Promise<User> {
    const { data } = await apiClient.post<unknown>('/admin/parents', {
      name: payload.name.trim(),
      username: payload.username.trim().toLowerCase(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      password: payload.password,
      child_ids: payload.childIds,
    });
    return normalizeUser(data);
  },

  async updateParent(
    parentId: number,
    payload: { name: string; email: string; phone: string; password?: string }
  ): Promise<User> {
    const { data } = await apiClient.patch<unknown>(`/admin/parents/${parentId}`, {
      name: payload.name.trim(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      ...(payload.password ? { password: payload.password } : {}),
    });
    return normalizeUser(data);
  },

  async deleteParent(parentId: number): Promise<void> {
    await apiClient.delete(`/admin/parents/${parentId}`);
  },

  async linkParentChildren(parentId: number, childIds: number[]): Promise<User> {
    const { data } = await apiClient.put<unknown>(`/admin/parents/${parentId}/children`, {
      child_ids: childIds,
    });
    return normalizeUser(data);
  },

  async getAnnouncements(): Promise<{
    announcements: Announcement[];
    classes: SchoolClass[];
    sections: Section[];
  }> {
    const { data } = await apiClient.get<unknown>('/admin/announcements');
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      announcements: normalizeArray(raw.announcements, normalizeAnnouncement),
      classes: normalizeArray(raw.classes, normalizeSchoolClass),
      sections: normalizeArray(raw.sections, normalizeSection),
    };
  },

  async createAnnouncement(
    payload: CreateAnnouncementPayload,
    _createdByUserId: number
  ): Promise<Announcement> {
    const formData = new FormData();
    formData.append('title', payload.title.trim());
    formData.append('body', payload.body.trim());
    formData.append('audience', payload.audience);
    formData.append('priority', payload.priority);
    formData.append('circular_date', payload.circularDate);
    formData.append('scheduled_for', payload.circularDate);
    if (payload.targetSectionId) {
      formData.append('target_section_id', String(payload.targetSectionId));
    }
    if (payload.attachment) {
      formData.append('attachment', payload.attachment);
    }
    const { data } = await apiClient.post<unknown>('/admin/announcements', formData);
    return normalizeAnnouncement(data);
  },

  async deleteAnnouncement(announcementId: number): Promise<void> {
    await apiClient.delete(`/admin/announcements/${announcementId}`);
  },

  async getAttendanceReport(filters: {
    startDate: string;
    endDate: string;
    classId?: number | null;
    sectionId?: number | null;
    search?: string;
  }): Promise<{
    rows: AttendanceReportRow[];
    classes: SchoolClass[];
    sections: Section[];
  }> {
    const { data } = await apiClient.get<unknown>('/admin/reports/attendance', {
      params: {
        start_date: filters.startDate,
        end_date: filters.endDate,
        class_id: filters.classId || undefined,
        section_id: filters.sectionId || undefined,
        search: filters.search?.trim() || undefined,
      },
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      rows: normalizeArray(raw.rows, normalizeAttendanceReportRow),
      classes: normalizeArray(raw.classes, normalizeSchoolClass),
      sections: normalizeArray(raw.sections, normalizeSection),
    };
  },

  async getClassPeriods(filters?: {
    date?: string;
    sectionId?: number | null;
  }): Promise<{
    periods: ClassPeriod[];
    dateCounts: Record<string, number>;
    classes: SchoolClass[];
    sections: Section[];
    subjects: Subject[];
    subjectAssignments: SubjectAssignment[];
    teachers: User[];
  }> {
    const { data } = await apiClient.get<unknown>('/admin/class-periods', {
      params: {
        date: filters?.date || undefined,
        section_id: filters?.sectionId || undefined,
      },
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
      periods: normalizeArray(raw.periods, normalizeClassPeriod),
      dateCounts,
      classes: normalizeArray(raw.classes, normalizeSchoolClass),
      sections: normalizeArray(raw.sections, normalizeSection),
      subjects: normalizeArray(raw.subjects, normalizeSubject),
      subjectAssignments: normalizeArray(
        raw.subjectAssignments ?? raw.subject_assignments,
        normalizeSubjectAssignment
      ),
      teachers: normalizeArray(raw.teachers, normalizeUser),
    };
  },

  async createClassPeriod(payload: {
    scheduleDate: string;
    scheduleDates?: string[];
    sectionId: number;
    subjectId: number;
    teacherId: number;
    periodNumber: number;
    title: string;
    startTime: string;
    endTime: string;
    announcementNote: string;
  }): Promise<{ createdCount: number; skippedCount: number; periods: ClassPeriod[] }> {
    const hasMulti = Array.isArray(payload.scheduleDates) && payload.scheduleDates.length > 0;
    const { data } = await apiClient.post<unknown>('/admin/class-periods', {
      schedule_date: payload.scheduleDate,
      schedule_dates: hasMulti ? payload.scheduleDates : undefined,
      section_id: payload.sectionId,
      subject_id: payload.subjectId,
      teacher_id: payload.teacherId,
      period_number: payload.periodNumber,
      title: payload.title.trim(),
      start_time: payload.startTime,
      end_time: payload.endTime,
      announcement_note: payload.announcementNote.trim(),
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    if (Array.isArray(raw.periods)) {
      return {
        createdCount: Number(raw.createdCount ?? raw.created_count ?? raw.periods.length),
        skippedCount: Number(raw.skippedCount ?? raw.skipped_count ?? 0),
        periods: normalizeArray(raw.periods, normalizeClassPeriod),
      };
    }
    const single = normalizeClassPeriod(data);
    return { createdCount: 1, skippedCount: 0, periods: [single] };
  },

  async generateDayPeriods(payload: {
    scheduleDate: string;
    scheduleDates?: string[];
    sectionId: number;
    periodCount: 6 | 7;
    firstStartTime: string;
    durationMinutes: number;
    gapMinutes: number;
  }): Promise<{ createdCount: number; skippedCount: number; periods: ClassPeriod[] }> {
    const hasMulti = Array.isArray(payload.scheduleDates) && payload.scheduleDates.length > 0;
    const { data } = await apiClient.post<unknown>('/admin/class-periods/generate-day', {
      schedule_date: payload.scheduleDate,
      schedule_dates: hasMulti ? payload.scheduleDates : undefined,
      section_id: payload.sectionId,
      period_count: payload.periodCount,
      first_start_time: payload.firstStartTime,
      duration_minutes: payload.durationMinutes,
      gap_minutes: payload.gapMinutes,
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      createdCount: Number(raw.createdCount ?? raw.created_count ?? 0),
      skippedCount: Number(raw.skippedCount ?? raw.skipped_count ?? 0),
      periods: normalizeArray(raw.periods, normalizeClassPeriod),
    };
  },

  async copyDayPeriods(payload: {
    sourceDate: string;
    sectionId: number;
    targetDates: string[];
  }): Promise<{ createdCount: number; skippedCount: number; periods: ClassPeriod[] }> {
    const { data } = await apiClient.post<unknown>('/admin/class-periods/copy-day', {
      source_date: payload.sourceDate,
      section_id: payload.sectionId,
      target_dates: payload.targetDates,
    });
    const raw = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      createdCount: Number(raw.createdCount ?? raw.created_count ?? 0),
      skippedCount: Number(raw.skippedCount ?? raw.skipped_count ?? 0),
      periods: normalizeArray(raw.periods, normalizeClassPeriod),
    };
  },

  async updateClassPeriod(
    periodId: number,
    payload: {
      scheduleDate: string;
      sectionId: number;
      subjectId: number;
      teacherId: number;
      periodNumber: number;
      title: string;
      startTime: string;
      endTime: string;
      announcementNote: string;
    }
  ): Promise<ClassPeriod> {
    const { data } = await apiClient.put<unknown>(`/admin/class-periods/${periodId}`, {
      schedule_date: payload.scheduleDate,
      section_id: payload.sectionId,
      subject_id: payload.subjectId,
      teacher_id: payload.teacherId,
      period_number: payload.periodNumber,
      title: payload.title.trim(),
      start_time: payload.startTime,
      end_time: payload.endTime,
      announcement_note: payload.announcementNote.trim(),
    });
    return normalizeClassPeriod(data);
  },

  async deleteClassPeriod(periodId: number): Promise<void> {
    await apiClient.delete(`/admin/class-periods/${periodId}`);
  },
};

