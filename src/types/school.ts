export type UserRole = 'admin' | 'teacher' | 'parent';

export interface User {
  id: number;
  name: string;
  username: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  subjectSpecialty?: string;
  childIds?: number[];
  createdAt: string;
}

export interface AcademicYear {
  id: number;
  label: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface SchoolClass {
  id: number;
  name: string; // e.g., Nursery, LKG, UKG, Prep
  order: number;
  ageGroup: string;
}

export interface Section {
  id: number;
  classId: number;
  name: string; // e.g., A, B, Rose, Sunflower
  roomNumber: string;
  classTeacherId: number | null;
}

export interface Subject {
  id: number;
  name: string;
  code: string;
}

export interface SubjectAssignment {
  id: number;
  sectionId: number;
  subjectId: number;
  teacherId: number | null;
}

export interface Student {
  id: number;
  rollNo: string;
  name: string;
  sectionId: number;
  parentIds: number[];
  guardianName: string;
  guardianPhone: string;
  admissionDate: string;
  isActive: boolean;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

export interface AttendanceRecord {
  id: number;
  studentId: number;
  sectionId: number;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  remark?: string;
  markedBy: number;
  updatedAt: string;
}

export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface LeaveRequest {
  id: number;
  studentId: number;
  parentId: number;
  startDate: string;
  endDate: string;
  reason: string;
  status: LeaveStatus;
  reviewedBy?: number;
  reviewedAt?: string;
  createdAt: string;
}

export type AnnouncementAudience = 'all' | 'teachers' | 'parents' | 'section';
export type AnnouncementPriority = 'normal' | 'urgent';

export interface PushDeliveryInfo {
  status: 'sent' | 'partial' | 'no_credentials' | 'no_tokens' | 'failed';
  targetedUsers: number;
  targetedTokens: number;
  sentCount: number;
  failureCount: number;
  reason?: string;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  targetSectionId?: number | null;
  priority: AnnouncementPriority;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  circularDate: string; // YYYY-MM-DD — active date; auto-deleted after this date passes
  publishedAt: string;
  scheduledFor?: string | null;
  createdBy: number;
  readByUserIds: number[];
  targetCount: number;
  pushDelivery?: PushDeliveryInfo | null;
}

export interface ClassSubmissionStatus {
  sectionId: number;
  className: string;
  sectionName: string;
  teacherName: string;
  totalStudents: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  isSubmitted: boolean;
  submittedAt: string | null;
}

export interface DailyTrendPoint {
  date: string;
  label: string;
  present: number;
  absent: number;
  late: number;
  rate: number;
}

export interface ClassAttendanceTrend {
  classId: number;
  className: string;
  ageGroup: string;
  totalStudents: number;
  sectionNames: string[];
  trend7Days: DailyTrendPoint[];
  trend30Days: DailyTrendPoint[];
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface LaravelValidationErrorResponse {
  message?: string;
  errors?: Record<string, string[]>;
}

export interface TeacherSectionSummary {
  sectionId: number;
  className: string;
  sectionName: string;
  roomNumber: string;
  studentCount: number;
  isSubmittedToday: boolean;
  todayStats: {
    present: number;
    absent: number;
    late: number;
    excused: number;
  };
}

export interface SectionRosterForDate {
  section: Section;
  classInfo: SchoolClass;
  date: string;
  isLocked: boolean;
  isAlreadySubmitted: boolean;
  students: {
    student: Student;
    existingStatus: AttendanceStatus | null;
    existingRemark: string;
    hasApprovedLeave: boolean;
    leaveReason?: string;
  }[];
}

export interface ChildSummary {
  student: Student;
  classInfo: SchoolClass;
  section: Section;
  teacherName: string;
}

export type PeriodTimingStatus =
  | 'live'
  | 'starting_soon'
  | 'upcoming'
  | 'completed'
  | 'scheduled'
  | 'past';

export interface ClassPeriod {
  id: number;
  scheduleDate: string;
  sectionId: number;
  subjectId: number;
  teacherId: number;
  periodNumber: number;
  title: string;
  startTime: string;
  endTime: string;
  announcementNote: string;
  createdBy: number;
  createdAt: string;
  readByTeacherIds: number[];
  className: string;
  sectionName: string;
  roomNumber: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  teacherUsername: string;
  timingStatus: PeriodTimingStatus;
  totalStudents: number;
  markedCount: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  isAttendanceSubmitted: boolean;
}

export interface PeriodRosterForTeacher {
  period: ClassPeriod;
  section: Section;
  classInfo: SchoolClass;
  isLocked: boolean;
  students: {
    student: Student;
    existingStatus: AttendanceStatus | null;
    existingRemark: string;
    hasApprovedLeave: boolean;
    leaveReason?: string;
  }[];
}

export interface ParentPeriodAttendanceItem {
  periodId: number;
  periodNumber: number;
  title: string;
  scheduleDate: string;
  startTime: string;
  endTime: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  announcementNote: string;
  timingStatus: PeriodTimingStatus;
  status: AttendanceStatus | null;
  remark: string | null;
  updatedAt: string | null;
  markedByName: string | null;
}

export interface ParentPeriodUpdateNotification {
  id: number;
  studentId: number;
  studentName: string;
  classPeriodId: number;
  periodNumber: number;
  periodTitle: string;
  subjectName: string;
  startTime: string;
  endTime: string;
  status: AttendanceStatus;
  remark: string | null;
  updatedAt: string;
}

export interface DailyPeriodCountSummary {
  totalPeriods: number;
  markedPeriods: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
}

