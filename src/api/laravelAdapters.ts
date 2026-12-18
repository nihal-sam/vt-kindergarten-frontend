import type {
  AcademicYear,
  Announcement,
  AnnouncementAudience,
  AnnouncementPriority,
  AttendanceRecord,
  AttendanceStatus,
  ChildSummary,
  ClassAttendanceTrend,
  ClassPeriod,
  ClassSubmissionStatus,
  DailyTrendPoint,
  LeaveRequest,
  LeaveStatus,
  ParentPeriodAttendanceItem,
  ParentPeriodUpdateNotification,
  PeriodRosterForTeacher,
  PeriodTimingStatus,
  SchoolClass,
  Section,
  SectionRosterForDate,
  Student,
  Subject,
  SubjectAssignment,
  TeacherSectionSummary,
  User,
  UserRole,
} from '../types/school';

type RawRecord = Record<string, unknown>;

function isPlainObject(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function unwrapLaravelResource<T>(payload: unknown): T {
  if (isPlainObject(payload) && 'data' in payload && Object.keys(payload).length <= 3) {
    const inner = payload.data;
    if (inner !== undefined && inner !== null) {
      return inner as T;
    }
  }
  return payload as T;
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isPlainObject(value) && Array.isArray(value.data)) return value.data;
  return [];
}

function asNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asString(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1' || value === 'true') return true;
  if (value === 0 || value === '0' || value === 'false') return false;
  return fallback;
}

function normalizeRole(value: unknown): UserRole {
  const normalized = String(value || '').toLowerCase();
  if (normalized === 'admin' || normalized === 'principal' || normalized === 'super_admin') {
    return 'admin';
  }
  if (normalized === 'teacher') return 'teacher';
  return 'parent';
}

function normalizeAttendanceStatus(value: unknown): AttendanceStatus {
  const normalized = String(value || 'present').toLowerCase();
  if (normalized === 'absent' || normalized === 'late' || normalized === 'excused') {
    return normalized;
  }
  return 'present';
}

function normalizeLeaveStatus(value: unknown): LeaveStatus {
  const normalized = String(value || 'pending').toLowerCase();
  if (normalized === 'approved' || normalized === 'rejected') {
    return normalized;
  }
  return 'pending';
}

function sanitizeAttachmentUrl(rawUrl: unknown): string | null {
  if (!rawUrl) return null;
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/uploads/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeUser(rawInput: unknown): User {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  const rawChildren = raw.childIds ?? raw.child_ids ?? raw.children;
  const childIds = Array.isArray(rawChildren)
    ? rawChildren.map((c) => (isPlainObject(c) ? asNumber(c.id) : asNumber(c))).filter((id) => id > 0)
    : undefined;

  return {
    id: asNumber(raw.id),
    name: asString(raw.name),
    username: asString(raw.username ?? raw.user_name ?? asString(raw.email).split('@')[0]),
    email: asString(raw.email),
    phone: asString(raw.phone),
    role: normalizeRole(raw.role),
    isActive: asBoolean(raw.isActive ?? raw.is_active, true),
    subjectSpecialty: raw.subjectSpecialty
      ? asString(raw.subjectSpecialty)
      : raw.subject_specialty
        ? asString(raw.subject_specialty)
        : undefined,
    childIds,
    createdAt: asString(raw.createdAt ?? raw.created_at),
  };
}

export function normalizeAcademicYear(rawInput: unknown): AcademicYear {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  return {
    id: asNumber(raw.id),
    label: asString(raw.label ?? raw.name),
    startDate: asString(raw.startDate ?? raw.start_date),
    endDate: asString(raw.endDate ?? raw.end_date),
    isActive: asBoolean(raw.isActive ?? raw.is_active, false),
  };
}

export function normalizeSchoolClass(rawInput: unknown): SchoolClass {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  return {
    id: asNumber(raw.id),
    name: asString(raw.name),
    order: asNumber(raw.order ?? raw.sort_order, 1),
    ageGroup: asString(raw.ageGroup ?? raw.age_group),
  };
}

export function normalizeSection(rawInput: unknown): Section {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  return {
    id: asNumber(raw.id),
    classId: asNumber(raw.classId ?? raw.class_id),
    name: asString(raw.name),
    roomNumber: asString(raw.roomNumber ?? raw.room_number),
    classTeacherId: asNullableNumber(raw.classTeacherId ?? raw.class_teacher_id),
  };
}

export function normalizeSubject(rawInput: unknown): Subject {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  return {
    id: asNumber(raw.id),
    name: asString(raw.name),
    code: asString(raw.code),
  };
}

export function normalizeSubjectAssignment(rawInput: unknown): SubjectAssignment {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  return {
    id: asNumber(raw.id),
    sectionId: asNumber(raw.sectionId ?? raw.section_id),
    subjectId: asNumber(raw.subjectId ?? raw.subject_id),
    teacherId: asNullableNumber(raw.teacherId ?? raw.teacher_id),
  };
}

export function normalizeStudent(rawInput: unknown): Student {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  const rawParents = raw.parentIds ?? raw.parent_ids ?? raw.parents;
  const parentIds = Array.isArray(rawParents)
    ? rawParents.map((p) => (isPlainObject(p) ? asNumber(p.id) : asNumber(p))).filter((id) => id > 0)
    : [];

  return {
    id: asNumber(raw.id),
    rollNo: asString(raw.rollNo ?? raw.roll_no),
    name: asString(raw.name),
    sectionId: asNumber(raw.sectionId ?? raw.section_id),
    parentIds,
    guardianName: asString(raw.guardianName ?? raw.guardian_name),
    guardianPhone: asString(raw.guardianPhone ?? raw.guardian_phone),
    admissionDate: asString(raw.admissionDate ?? raw.admission_date ?? raw.created_at),
    isActive: asBoolean(raw.isActive ?? raw.is_active, true),
  };
}

export function normalizeAnnouncement(rawInput: unknown): Announcement {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  const rawReaders = raw.readByUserIds ?? raw.read_by_user_ids ?? [];
  const readByUserIds = Array.isArray(rawReaders)
    ? rawReaders.map((id) => asNumber(id)).filter((id) => id > 0)
    : [];

  const audienceRaw = String(raw.audience || 'all').toLowerCase();
  const audience: AnnouncementAudience =
    audienceRaw === 'teachers' || audienceRaw === 'parents' || audienceRaw === 'section'
      ? audienceRaw
      : 'all';

  const priorityRaw = String(raw.priority || 'normal').toLowerCase();
  const priority: AnnouncementPriority = priorityRaw === 'urgent' ? 'urgent' : 'normal';

  const publishedAt = asString(raw.publishedAt ?? raw.published_at ?? raw.created_at);
  const scheduledFor = raw.scheduledFor
    ? asString(raw.scheduledFor)
    : raw.scheduled_for
      ? asString(raw.scheduled_for)
      : null;
  const circularDate = asString(
    raw.circularDate ?? raw.circular_date ?? scheduledFor ?? publishedAt.slice(0, 10)
  ).slice(0, 10);

  const rawPush = (raw.pushDelivery ?? raw.push_delivery) as RawRecord | null | undefined;
  const pushDelivery =
    rawPush && isPlainObject(rawPush)
      ? {
          status: (String(rawPush.status || 'failed') as
            | 'sent'
            | 'partial'
            | 'no_credentials'
            | 'no_tokens'
            | 'failed'),
          targetedUsers: asNumber(rawPush.targetedUsers ?? rawPush.targeted_users),
          targetedTokens: asNumber(rawPush.targetedTokens ?? rawPush.targeted_tokens),
          sentCount: asNumber(rawPush.sentCount ?? rawPush.sent_count),
          failureCount: asNumber(rawPush.failureCount ?? rawPush.failure_count),
          reason: rawPush.reason ? asString(rawPush.reason) : undefined,
        }
      : null;

  return {
    id: asNumber(raw.id),
    title: asString(raw.title),
    body: asString(raw.body ?? raw.message),
    audience,
    targetSectionId: asNullableNumber(raw.targetSectionId ?? raw.target_section_id),
    priority,
    attachmentName: raw.attachmentName
      ? asString(raw.attachmentName)
      : raw.attachment_name
        ? asString(raw.attachment_name)
        : null,
    attachmentUrl: sanitizeAttachmentUrl(raw.attachmentUrl ?? raw.attachment_url),
    circularDate,
    publishedAt,
    scheduledFor,
    createdBy: asNumber(raw.createdBy ?? raw.created_by),
    readByUserIds,
    targetCount: asNumber(raw.targetCount ?? raw.target_count, 0),
    pushDelivery,
  };
}

export function normalizeClassSubmissionStatus(rawInput: unknown): ClassSubmissionStatus {
  const raw = isPlainObject(rawInput) ? rawInput : {};
  return {
    sectionId: asNumber(raw.sectionId ?? raw.section_id),
    className: asString(raw.className ?? raw.class_name, 'Class'),
    sectionName: asString(raw.sectionName ?? raw.section_name, 'A'),
    teacherName: asString(raw.teacherName ?? raw.teacher_name, 'Unassigned'),
    totalStudents: asNumber(raw.totalStudents ?? raw.total_students),
    presentCount: asNumber(raw.presentCount ?? raw.present_count),
    absentCount: asNumber(raw.absentCount ?? raw.absent_count),
    lateCount: asNumber(raw.lateCount ?? raw.late_count),
    excusedCount: asNumber(raw.excusedCount ?? raw.excused_count),
    isSubmitted: asBoolean(raw.isSubmitted ?? raw.is_submitted),
    submittedAt: raw.submittedAt
      ? asString(raw.submittedAt)
      : raw.submitted_at
        ? asString(raw.submitted_at)
        : null,
  };
}

export function normalizeTrendPoint(rawInput: unknown): DailyTrendPoint {
  const raw = isPlainObject(rawInput) ? rawInput : {};
  return {
    date: asString(raw.date),
    label: asString(raw.label ?? raw.date),
    present: asNumber(raw.present ?? raw.present_count),
    absent: asNumber(raw.absent ?? raw.absent_count),
    late: asNumber(raw.late ?? raw.late_count),
    rate: asNumber(raw.rate ?? raw.attendance_rate),
  };
}

export function normalizeClassAttendanceTrend(rawInput: unknown): ClassAttendanceTrend {
  const raw = isPlainObject(rawInput) ? rawInput : {};
  return {
    classId: asNumber(raw.classId ?? raw.class_id),
    className: asString(raw.className ?? raw.class_name, 'Class'),
    ageGroup: asString(raw.ageGroup ?? raw.age_group, ''),
    totalStudents: asNumber(raw.totalStudents ?? raw.total_students),
    sectionNames: asArray(raw.sectionNames ?? raw.section_names).map((s) => asString(s)),
    trend7Days: asArray(raw.trend7Days ?? raw.trend_7_days).map(normalizeTrendPoint),
    trend30Days: asArray(raw.trend30Days ?? raw.trend_30_days).map(normalizeTrendPoint),
  };
}

export function normalizeAttendanceRecord(rawInput: unknown): AttendanceRecord {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  return {
    id: asNumber(raw.id),
    studentId: asNumber(raw.studentId ?? raw.student_id),
    sectionId: asNumber(raw.sectionId ?? raw.section_id),
    date: asString(raw.date),
    status: normalizeAttendanceStatus(raw.status),
    remark: raw.remark ? asString(raw.remark) : undefined,
    markedBy: asNumber(raw.markedBy ?? raw.marked_by),
    updatedAt: asString(raw.updatedAt ?? raw.updated_at ?? raw.created_at),
  };
}

export function normalizeLeaveRequest(rawInput: unknown): LeaveRequest {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  return {
    id: asNumber(raw.id),
    studentId: asNumber(raw.studentId ?? raw.student_id),
    parentId: asNumber(raw.parentId ?? raw.parent_id),
    startDate: asString(raw.startDate ?? raw.start_date),
    endDate: asString(raw.endDate ?? raw.end_date),
    reason: asString(raw.reason),
    status: normalizeLeaveStatus(raw.status),
    reviewedBy: asNullableNumber(raw.reviewedBy ?? raw.reviewed_by) ?? undefined,
    reviewedAt: raw.reviewedAt
      ? asString(raw.reviewedAt)
      : raw.reviewed_at
        ? asString(raw.reviewed_at)
        : undefined,
    createdAt: asString(raw.createdAt ?? raw.created_at),
  };
}

export function normalizeTeacherSectionSummary(rawInput: unknown): TeacherSectionSummary {
  const raw = isPlainObject(rawInput) ? rawInput : {};
  const stats = isPlainObject(raw.todayStats ?? raw.today_stats)
    ? ((raw.todayStats ?? raw.today_stats) as RawRecord)
    : {};

  return {
    sectionId: asNumber(raw.sectionId ?? raw.section_id),
    className: asString(raw.className ?? raw.class_name, 'Class'),
    sectionName: asString(raw.sectionName ?? raw.section_name, 'A'),
    roomNumber: asString(raw.roomNumber ?? raw.room_number),
    studentCount: asNumber(raw.studentCount ?? raw.student_count),
    isSubmittedToday: asBoolean(raw.isSubmittedToday ?? raw.is_submitted_today),
    todayStats: {
      present: asNumber(stats.present),
      absent: asNumber(stats.absent),
      late: asNumber(stats.late),
      excused: asNumber(stats.excused),
    },
  };
}

export function normalizeSectionRoster(rawInput: unknown): SectionRosterForDate {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  const rawStudents = asArray(raw.students);

  return {
    section: normalizeSection(raw.section),
    classInfo: normalizeSchoolClass(raw.classInfo ?? raw.class_info),
    date: asString(raw.date),
    isLocked: asBoolean(raw.isLocked ?? raw.is_locked),
    isAlreadySubmitted: asBoolean(raw.isAlreadySubmitted ?? raw.is_already_submitted),
    students: rawStudents.map((item) => {
      const row = isPlainObject(item) ? item : {};
      const existingRaw = row.existingStatus ?? row.existing_status;
      return {
        student: normalizeStudent(row.student),
        existingStatus: existingRaw ? normalizeAttendanceStatus(existingRaw) : null,
        existingRemark: asString(row.existingRemark ?? row.existing_remark),
        hasApprovedLeave: asBoolean(row.hasApprovedLeave ?? row.has_approved_leave),
        leaveReason: row.leaveReason
          ? asString(row.leaveReason)
          : row.leave_reason
            ? asString(row.leave_reason)
            : undefined,
      };
    }),
  };
}

export function normalizeChildSummary(rawInput: unknown): ChildSummary {
  const raw = isPlainObject(rawInput) ? rawInput : {};
  return {
    student: normalizeStudent(raw.student),
    classInfo: normalizeSchoolClass(raw.classInfo ?? raw.class_info),
    section: normalizeSection(raw.section),
    teacherName: asString(raw.teacherName ?? raw.teacher_name, 'Class Teacher'),
  };
}

function normalizeTimingStatus(value: unknown): PeriodTimingStatus {
  const normalized = String(value || 'scheduled').toLowerCase();
  if (
    normalized === 'live' ||
    normalized === 'starting_soon' ||
    normalized === 'upcoming' ||
    normalized === 'completed' ||
    normalized === 'past'
  ) {
    return normalized;
  }
  return 'scheduled';
}

export function normalizeClassPeriod(rawInput: unknown): ClassPeriod {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  const rawReaders = raw.readByTeacherIds ?? raw.read_by_teacher_ids ?? [];
  const readByTeacherIds = Array.isArray(rawReaders)
    ? rawReaders.map((id) => asNumber(id)).filter((id) => id > 0)
    : [];

  return {
    id: asNumber(raw.id),
    scheduleDate: asString(raw.scheduleDate ?? raw.schedule_date),
    sectionId: asNumber(raw.sectionId ?? raw.section_id),
    subjectId: asNumber(raw.subjectId ?? raw.subject_id),
    teacherId: asNumber(raw.teacherId ?? raw.teacher_id),
    periodNumber: asNumber(raw.periodNumber ?? raw.period_number, 1),
    title: asString(raw.title),
    startTime: asString(raw.startTime ?? raw.start_time),
    endTime: asString(raw.endTime ?? raw.end_time),
    announcementNote: asString(raw.announcementNote ?? raw.announcement_note),
    createdBy: asNumber(raw.createdBy ?? raw.created_by),
    createdAt: asString(raw.createdAt ?? raw.created_at),
    readByTeacherIds,
    className: asString(raw.className ?? raw.class_name, 'Class'),
    sectionName: asString(raw.sectionName ?? raw.section_name, 'A'),
    roomNumber: asString(raw.roomNumber ?? raw.room_number, '-'),
    subjectName: asString(raw.subjectName ?? raw.subject_name, 'Subject'),
    subjectCode: asString(raw.subjectCode ?? raw.subject_code, '-'),
    teacherName: asString(raw.teacherName ?? raw.teacher_name, 'Teacher'),
    teacherUsername: asString(raw.teacherUsername ?? raw.teacher_username),
    timingStatus: normalizeTimingStatus(raw.timingStatus ?? raw.timing_status),
    totalStudents: asNumber(raw.totalStudents ?? raw.total_students),
    markedCount: asNumber(raw.markedCount ?? raw.marked_count),
    presentCount: asNumber(raw.presentCount ?? raw.present_count),
    absentCount: asNumber(raw.absentCount ?? raw.absent_count),
    lateCount: asNumber(raw.lateCount ?? raw.late_count),
    excusedCount: asNumber(raw.excusedCount ?? raw.excused_count),
    isAttendanceSubmitted: asBoolean(raw.isAttendanceSubmitted ?? raw.is_attendance_submitted),
  };
}

export function normalizePeriodRoster(rawInput: unknown): PeriodRosterForTeacher {
  const raw = unwrapLaravelResource<RawRecord>(rawInput) || {};
  const rawStudents = asArray(raw.students);

  return {
    period: normalizeClassPeriod(raw.period),
    section: normalizeSection(raw.section),
    classInfo: normalizeSchoolClass(raw.classInfo ?? raw.class_info),
    isLocked: asBoolean(raw.isLocked ?? raw.is_locked),
    students: rawStudents.map((item) => {
      const row = isPlainObject(item) ? item : {};
      const existingRaw = row.existingStatus ?? row.existing_status;
      return {
        student: normalizeStudent(row.student),
        existingStatus: existingRaw ? normalizeAttendanceStatus(existingRaw) : null,
        existingRemark: asString(row.existingRemark ?? row.existing_remark),
        hasApprovedLeave: asBoolean(row.hasApprovedLeave ?? row.has_approved_leave),
        leaveReason: row.leaveReason
          ? asString(row.leaveReason)
          : row.leave_reason
            ? asString(row.leave_reason)
            : undefined,
      };
    }),
  };
}

export function normalizeParentPeriodAttendanceItem(rawInput: unknown): ParentPeriodAttendanceItem {
  const raw = isPlainObject(rawInput) ? rawInput : {};
  const statusRaw = raw.status;
  return {
    periodId: asNumber(raw.periodId ?? raw.period_id),
    periodNumber: asNumber(raw.periodNumber ?? raw.period_number, 1),
    title: asString(raw.title),
    scheduleDate: asString(raw.scheduleDate ?? raw.schedule_date),
    startTime: asString(raw.startTime ?? raw.start_time),
    endTime: asString(raw.endTime ?? raw.end_time),
    subjectName: asString(raw.subjectName ?? raw.subject_name, 'Subject'),
    subjectCode: asString(raw.subjectCode ?? raw.subject_code, '-'),
    teacherName: asString(raw.teacherName ?? raw.teacher_name, 'Teacher'),
    announcementNote: asString(raw.announcementNote ?? raw.announcement_note),
    timingStatus: normalizeTimingStatus(raw.timingStatus ?? raw.timing_status),
    status: statusRaw ? normalizeAttendanceStatus(statusRaw) : null,
    remark: raw.remark ? asString(raw.remark) : null,
    updatedAt: raw.updatedAt
      ? asString(raw.updatedAt)
      : raw.updated_at
        ? asString(raw.updated_at)
        : null,
    markedByName: raw.markedByName
      ? asString(raw.markedByName)
      : raw.marked_by_name
        ? asString(raw.marked_by_name)
        : null,
  };
}

export function normalizeParentPeriodUpdate(rawInput: unknown): ParentPeriodUpdateNotification {
  const raw = isPlainObject(rawInput) ? rawInput : {};
  return {
    id: asNumber(raw.id),
    studentId: asNumber(raw.studentId ?? raw.student_id),
    studentName: asString(raw.studentName ?? raw.student_name),
    classPeriodId: asNumber(raw.classPeriodId ?? raw.class_period_id),
    periodNumber: asNumber(raw.periodNumber ?? raw.period_number, 1),
    periodTitle: asString(raw.periodTitle ?? raw.period_title),
    subjectName: asString(raw.subjectName ?? raw.subject_name),
    startTime: asString(raw.startTime ?? raw.start_time),
    endTime: asString(raw.endTime ?? raw.end_time),
    status: normalizeAttendanceStatus(raw.status),
    remark: raw.remark ? asString(raw.remark) : null,
    updatedAt: asString(raw.updatedAt ?? raw.updated_at),
  };
}

export function normalizeArray<T>(input: unknown, mapper: (item: unknown) => T): T[] {
  return asArray(input).map(mapper);
}

