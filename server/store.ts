import crypto from 'crypto';
import { loadDbFromSupabase, saveDbToSupabase } from './supabase.ts';
import fs from 'fs';
import path from 'path';

export type UserRole = 'admin' | 'teacher' | 'parent';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';
export type AnnouncementAudience = 'all' | 'teachers' | 'parents' | 'section';
export type AnnouncementPriority = 'normal' | 'urgent';

export interface ServerUser {
  id: number;
  name: string;
  username: string;
  email: string;
  phone: string;
  role: UserRole;
  is_active: boolean;
  subject_specialty?: string | null;
  password_hash: string;
  created_at: string;
}

export interface ServerAcademicYear {
  id: number;
  label: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export interface ServerSchoolClass {
  id: number;
  name: string;
  order: number;
  age_group: string;
}

export interface ServerSection {
  id: number;
  class_id: number;
  name: string;
  room_number: string;
  class_teacher_id: number | null;
}

export interface ServerSubject {
  id: number;
  name: string;
  code: string;
}

export interface ServerSubjectAssignment {
  id: number;
  section_id: number;
  subject_id: number;
  teacher_id: number | null;
}

export interface ServerStudent {
  id: number;
  roll_no: string;
  name: string;
  section_id: number;
  parent_ids: number[];
  guardian_name: string;
  guardian_phone: string;
  admission_date: string;
  is_active: boolean;
}

export interface ServerAttendanceRecord {
  id: number;
  student_id: number;
  section_id: number;
  date: string;
  status: AttendanceStatus;
  remark?: string | null;
  marked_by: number;
  updated_at: string;
}

export interface ServerLeaveRequest {
  id: number;
  student_id: number;
  parent_id: number;
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface ServerAnnouncement {
  id: number;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  target_section_id: number | null;
  priority: AnnouncementPriority;
  attachment_name: string | null;
  attachment_url: string | null;
  circular_date: string;
  published_at: string;
  scheduled_for: string | null;
  created_by: number;
  read_by_user_ids: number[];
  target_count: number;
}

export interface ServerClassPeriod {
  id: number;
  schedule_date: string; // YYYY-MM-DD
  section_id: number;
  subject_id: number;
  teacher_id: number;
  period_number: number; // 1..7
  title: string;
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  announcement_note: string;
  created_by: number;
  created_at: string;
  read_by_teacher_ids: number[];
}

export interface ServerPeriodAttendanceRecord {
  id: number;
  class_period_id: number;
  student_id: number;
  section_id: number;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  remark?: string | null;
  marked_by: number;
  updated_at: string;
}

export interface ServerToken {
  token: string;
  user_id: number;
  device_name: string;
  created_at: string;
}

export interface ServerDeviceToken {
  user_id: number;
  fcm_token: string;
  platform: string;
  updated_at: string;
}

export interface ServerDatabase {
  seq: number;
  users: ServerUser[];
  tokens: ServerToken[];
  device_tokens?: ServerDeviceToken[];
  academic_years: ServerAcademicYear[];
  school_classes: ServerSchoolClass[];
  sections: ServerSection[];
  subjects: ServerSubject[];
  subject_assignments: ServerSubjectAssignment[];
  students: ServerStudent[];
  attendance_records: ServerAttendanceRecord[];
  leave_requests: ServerLeaveRequest[];
  announcements: ServerAnnouncement[];
  class_periods: ServerClassPeriod[];
  period_attendance_records: ServerPeriodAttendanceRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'vtkg-db.json');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function offsetDaysISO(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function deriveUsername(email: string, existingUsernames: Set<string>): string {
  const base =
    email
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '') || 'user';
  let candidate = base;
  let counter = 2;
  while (existingUsernames.has(candidate)) {
    candidate = `${base}${counter}`;
    counter += 1;
  }
  existingUsernames.add(candidate);
  return candidate;
}

export function removeAttachmentFileIfLocal(attachmentUrl: string | null | undefined): void {
  if (!attachmentUrl || !attachmentUrl.startsWith('/uploads/')) return;
  const filename = path.basename(attachmentUrl);
  const fullPath = path.join(UPLOADS_DIR, filename);
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Automatically deletes any circulars whose circular_date has already passed (< today).
 * Returns true if any expired circulars were deleted.
 */
export function pruneExpiredCirculars(db: ServerDatabase): boolean {
  const today = todayISO();
  const kept: ServerAnnouncement[] = [];
  let changed = false;

  for (const ann of db.announcements) {
    const activeDate = (ann.circular_date || ann.scheduled_for || ann.published_at || today).slice(0, 10);
    if (!ann.circular_date) {
      ann.circular_date = activeDate;
      changed = true;
    }
    if (activeDate < today) {
      removeAttachmentFileIfLocal(ann.attachment_url);
      changed = true;
    } else {
      kept.push(ann);
    }
  }

  if (kept.length !== db.announcements.length) {
    db.announcements = kept;
    changed = true;
  }
  return changed;
}

export function buildSeedDatabase(): ServerDatabase {
  const defaultHash = hashPassword('123456');
  const principalHash = hashPassword('rakesh123');
  const teacherHash = hashPassword('123456');
  const today = todayISO();

  const users: ServerUser[] = [
    {
      id: 1,
      name: 'Rakesh Bala',
      username: 'superadmin',
      email: 'superadmin@vtkindergarten.com',
      phone: '+91 98400 10000',
      role: 'admin',
      is_active: true,
      password_hash: principalHash,
      created_at: '2026-06-01',
    },
    {
      id: 2,
      name: 'Ms. Clara Bennett',
      username: 'nihalsam@28',
      email: 'teacher@vtkg.edu',
      phone: '+91 98400 20001',
      role: 'teacher',
      is_active: true,
      subject_specialty: 'English',
      password_hash: teacherHash,
      created_at: '2026-06-01',
    },
    {
      id: 3,
      name: 'Mr. Rohan Kapoor',
      username: 'rohan',
      email: 'rohan@vtkg.edu',
      phone: '+91 98400 20002',
      role: 'teacher',
      is_active: true,
      subject_specialty: 'Mathematics',
      password_hash: defaultHash,
      created_at: '2026-06-01',
    },
    {
      id: 4,
      name: 'Ms. Elena Alvarez',
      username: 'elena',
      email: 'elena@vtkg.edu',
      phone: '+91 98400 20003',
      role: 'teacher',
      is_active: true,
      subject_specialty: 'Tamil',
      password_hash: defaultHash,
      created_at: '2026-06-01',
    },
    {
      id: 7,
      name: 'Mr. Arjun Verma',
      username: 'arjun.pt',
      email: 'arjun@vtkg.edu',
      phone: '+91 98400 20004',
      role: 'teacher',
      is_active: true,
      subject_specialty: 'PT',
      password_hash: defaultHash,
      created_at: '2026-06-01',
    },
    {
      id: 8,
      name: 'Ms. Kavya Iyer',
      username: 'kavya',
      email: 'kavya@vtkg.edu',
      phone: '+91 98400 20005',
      role: 'teacher',
      is_active: true,
      subject_specialty: 'EVS & Nature',
      password_hash: defaultHash,
      created_at: '2026-06-01',
    },
    {
      id: 9,
      name: 'Ms. Meera Nair',
      username: 'meera.nair',
      email: 'meera@vtkg.edu',
      phone: '+91 98400 20006',
      role: 'teacher',
      is_active: true,
      subject_specialty: 'Rhymes & Art',
      password_hash: defaultHash,
      created_at: '2026-06-01',
    },
    {
      id: 5,
      name: 'Priya Sharma',
      username: 'parent',
      email: 'parent@vtkg.edu',
      phone: '+91 98401 30001',
      role: 'parent',
      is_active: true,
      password_hash: defaultHash,
      created_at: '2026-06-05',
    },
    {
      id: 6,
      name: 'David Brooks',
      username: 'david',
      email: 'david@vtkg.edu',
      phone: '+91 98401 30002',
      role: 'parent',
      is_active: true,
      password_hash: defaultHash,
      created_at: '2026-06-05',
    },
  ];

  // Add 28 more parent logins (total = 30 parent logins, default password 123456)
  const extraParents: Array<{ name: string; username: string; email: string; phone: string }> = [
    { name: 'Ananya Rajendran', username: 'ananya.r', email: 'ananya.r@vtkg.edu', phone: '+91 98401 30003' },
    { name: 'Karthik Velu', username: 'karthik.v', email: 'karthik.v@vtkg.edu', phone: '+91 98401 30004' },
    { name: 'Sneha Menon', username: 'sneha.m', email: 'sneha.m@vtkg.edu', phone: '+91 98401 30005' },
    { name: 'Vikram Sundar', username: 'vikram.s', email: 'vikram.s@vtkg.edu', phone: '+91 98401 30006' },
    { name: 'Deepa Narayanan', username: 'deepa.n', email: 'deepa.n@vtkg.edu', phone: '+91 98401 30007' },
    { name: 'Rajesh Kumar', username: 'rajesh.k', email: 'rajesh.k@vtkg.edu', phone: '+91 98401 30008' },
    { name: 'Divya Prakash', username: 'divya.p', email: 'divya.p@vtkg.edu', phone: '+91 98401 30009' },
    { name: 'Suresh Babu', username: 'suresh.b', email: 'suresh.b@vtkg.edu', phone: '+91 98401 30010' },
    { name: 'Lakshmi Ganesh', username: 'lakshmi.g', email: 'lakshmi.g@vtkg.edu', phone: '+91 98401 30011' },
    { name: 'Manoj Tiwari', username: 'manoj.t', email: 'manoj.t@vtkg.edu', phone: '+91 98401 30012' },
    { name: 'Pooja Deshmukh', username: 'pooja.d', email: 'pooja.d@vtkg.edu', phone: '+91 98401 30013' },
    { name: 'Aravind Chandran', username: 'aravind.c', email: 'aravind.c@vtkg.edu', phone: '+91 98401 30014' },
    { name: 'Revathi Subramanian', username: 'revathi.s', email: 'revathi.s@vtkg.edu', phone: '+91 98401 30015' },
    { name: 'Prakash Joshi', username: 'prakash.j', email: 'prakash.j@vtkg.edu', phone: '+91 98401 30016' },
    { name: 'Geetha Mohan', username: 'geetha.m', email: 'geetha.m@vtkg.edu', phone: '+91 98401 30017' },
    { name: 'Sanjay Raghavan', username: 'sanjay.r', email: 'sanjay.r@vtkg.edu', phone: '+91 98401 30018' },
    { name: 'Nithya Krishnan', username: 'nithya.k', email: 'nithya.k@vtkg.edu', phone: '+91 98401 30019' },
    { name: 'Harish Venkatesh', username: 'harish.v', email: 'harish.v@vtkg.edu', phone: '+91 98401 30020' },
    { name: 'Shanthi Palani', username: 'shanthi.p', email: 'shanthi.p@vtkg.edu', phone: '+91 98401 30021' },
    { name: 'Vignesh Anand', username: 'vignesh.a', email: 'vignesh.a@vtkg.edu', phone: '+91 98401 30022' },
    { name: 'Kalpana Natarajan', username: 'kalpana.n', email: 'kalpana.n@vtkg.edu', phone: '+91 98401 30023' },
    { name: 'Naveen Balaji', username: 'naveen.b', email: 'naveen.b@vtkg.edu', phone: '+91 98401 30024' },
    { name: 'Usha Ramakrishnan', username: 'usha.r', email: 'usha.r@vtkg.edu', phone: '+91 98401 30025' },
    { name: 'Dinesh Karthikeyan', username: 'dinesh.k', email: 'dinesh.k@vtkg.edu', phone: '+91 98401 30026' },
    { name: 'Padma Srinivasan', username: 'padma.s', email: 'padma.s@vtkg.edu', phone: '+91 98401 30027' },
    { name: 'Mohan Thangavel', username: 'mohan.t', email: 'mohan.t@vtkg.edu', phone: '+91 98401 30028' },
    { name: 'Rekha Viswanathan', username: 'rekha.v', email: 'rekha.v@vtkg.edu', phone: '+91 98401 30029' },
    { name: 'Ganesh Pandian', username: 'ganesh.p', email: 'ganesh.p@vtkg.edu', phone: '+91 98401 30030' },
  ];

  let nextUserId = 10;
  for (const p of extraParents) {
    users.push({
      id: nextUserId++,
      name: p.name,
      username: p.username,
      email: p.email,
      phone: p.phone,
      role: 'parent',
      is_active: true,
      password_hash: defaultHash,
      created_at: '2026-06-05',
    });
  }

  const parentUsers = users.filter((u) => u.role === 'parent');

  const academic_years: ServerAcademicYear[] = [
    { id: 1, label: '2026-2027', start_date: '2026-06-01', end_date: '2027-04-30', is_active: true },
  ];

  const school_classes: ServerSchoolClass[] = [
    { id: 1, name: 'PreKG', order: 1, age_group: '2.5 - 3.5 yrs' },
    { id: 2, name: 'LKG', order: 2, age_group: '3.5 - 4.5 yrs' },
    { id: 3, name: 'UKG', order: 3, age_group: '4.5 - 5.5 yrs' },
  ];

  const sections: ServerSection[] = [
    { id: 1, class_id: 1, name: 'A', room_number: 'P-101', class_teacher_id: 2 },
    { id: 2, class_id: 1, name: 'B', room_number: 'P-102', class_teacher_id: 3 },
    { id: 3, class_id: 1, name: 'C', room_number: 'P-103', class_teacher_id: 4 },
    { id: 4, class_id: 2, name: 'A', room_number: 'L-201', class_teacher_id: 7 },
    { id: 5, class_id: 2, name: 'B', room_number: 'L-202', class_teacher_id: 8 },
    { id: 6, class_id: 3, name: 'A', room_number: 'U-301', class_teacher_id: 9 },
  ];

  const subjects: ServerSubject[] = [
    { id: 1, name: 'English', code: 'ENG' },
    { id: 2, name: 'Tamil', code: 'TAM' },
    { id: 3, name: 'Mathematics', code: 'MAT' },
    { id: 4, name: 'Rhymes & Art', code: 'ART' },
    { id: 5, name: 'EVS & Nature', code: 'EVS' },
    { id: 6, name: 'PT', code: 'PT' },
  ];

  const teacherPool = [2, 3, 4, 7, 8, 9];
  const subject_assignments: ServerSubjectAssignment[] = [];
  let seq = 200;
  const allocId = () => ++seq;

  for (const sec of sections) {
    subjects.forEach((sub, sIdx) => {
      subject_assignments.push({
        id: allocId(),
        section_id: sec.id,
        subject_id: sub.id,
        teacher_id: teacherPool[(sec.id + sIdx - 1) % teacherPool.length],
      });
    });
  }

  const firstNames = [
    'Aarav', 'Diya', 'Vihaan', 'Anika', 'Reyansh', 'Myra', 'Advait', 'Saanvi',
    'Kabir', 'Ira', 'Vivaan', 'Zoya', 'Arjun', 'Kiara', 'Ishaan', 'Aadhya',
    'Dhruv', 'Meera', 'Riaan', 'Tara', 'Shaurya', 'Naina', 'Kian', 'Rhea',
    'Atharv', 'Pari', 'Dev', 'Siya', 'Pranav', 'Avni', 'Yash', 'Mahi',
    'Siddharth', 'Kavya', 'Rudra', 'Neha', 'Tanish', 'Aarohi', 'Nikhil', 'Sana',
  ];
  const lastNames = [
    'Sharma', 'Brooks', 'Rajendran', 'Velu', 'Menon', 'Sundar', 'Narayanan', 'Kumar',
    'Prakash', 'Babu', 'Ganesh', 'Tiwari', 'Deshmukh', 'Chandran', 'Subramanian', 'Joshi',
    'Mohan', 'Raghavan', 'Krishnan', 'Venkatesh', 'Palani', 'Anand', 'Natarajan', 'Balaji',
    'Ramakrishnan', 'Karthik', 'Srinivasan', 'Thangavel', 'Viswanathan', 'Pandian',
  ];

  const sectionSpecs: Array<{ sectionId: number; prefix: string; count: number }> = [
    { sectionId: 1, prefix: 'VT-PKA', count: 24 },
    { sectionId: 2, prefix: 'VT-PKB', count: 25 },
    { sectionId: 3, prefix: 'VT-PKC', count: 22 },
    { sectionId: 4, prefix: 'VT-LKA', count: 26 },
    { sectionId: 5, prefix: 'VT-LKB', count: 24 },
    { sectionId: 6, prefix: 'VT-UKA', count: 25 },
  ];

  const students: ServerStudent[] = [];
  let nameCursor = 0;
  for (const spec of sectionSpecs) {
    for (let i = 1; i <= spec.count; i += 1) {
      const fName = firstNames[nameCursor % firstNames.length];
      const lName = lastNames[(nameCursor + spec.sectionId * 3) % lastNames.length];
      nameCursor += 1;
      students.push({
        id: allocId(),
        roll_no: `${spec.prefix}-${String(i).padStart(2, '0')}`,
        name: `${fName} ${lName}`,
        section_id: spec.sectionId,
        parent_ids: [],
        guardian_name: `${lName} Family`,
        guardian_phone: `+91 98402 ${String(10000 + spec.sectionId * 100 + i).slice(-5)}`,
        admission_date: '2026-06-10',
        is_active: true,
      });
    }
  }

  // Merge 2 or 3 students under each of the 30 parent logins (16 parents * 2 + 14 parents * 3 = 74 sibling links)
  // Spread across sections so each parent has siblings in different sections/classes.
  const sectionBuckets = sectionSpecs.map((sp) =>
    students.filter((st) => st.section_id === sp.sectionId)
  );
  const bucketOffsets = sectionSpecs.map(() => 0);

  parentUsers.forEach((parent, pIdx) => {
    const childTargetCount = pIdx < 14 ? 3 : 2;
    const parentLastName = parent.name.split(' ').slice(-1)[0] || 'Family';

    for (let c = 0; c < childTargetCount; c += 1) {
      const secIdx = (pIdx + c * 2) % sectionBuckets.length;
      const bucket = sectionBuckets[secIdx];
      const idxInBucket = bucketOffsets[secIdx];
      if (idxInBucket < bucket.length) {
        const student = bucket[idxInBucket];
        bucketOffsets[secIdx] += 1;
        student.parent_ids = [parent.id];
        student.guardian_name = parent.name;
        student.guardian_phone = parent.phone;
        const childFirst = student.name.split(' ')[0];
        student.name = `${childFirst} ${parentLastName}`;
      }
    }
  });

  // Create November 2026 parent leave requests (accepted permissions + pending/rejected samples)
  const leave_requests: ServerLeaveRequest[] = [];
  const leaveReasonsApproved = [
    'Medical checkup and doctor advised rest',
    'Family wedding travel permission',
    'Mild fever — parent permission requested',
    'Dental appointment in morning hours',
    'Outstation grandparent visit',
    'Seasonal cold and pediatrician visit',
  ];

  // November 2026 school days (Sun–Thu; Fri=5 & Sat=6 are weekly off)
  const novSchoolDays: string[] = [];
  for (let day = 1; day <= 30; day += 1) {
    const iso = `2026-11-${String(day).padStart(2, '0')}`;
    const dow = new Date(`${iso}T00:00:00`).getDay();
    if (dow !== 5 && dow !== 6) {
      novSchoolDays.push(iso);
    }
  }

  // Track approved leave days per student for exact consistency in November attendance
  const approvedLeaveReasonByStudentDate = new Map<string, string>();
  const linkedBySection = sections.map((sec) =>
    students.filter((s) => s.section_id === sec.id && s.parent_ids.length > 0)
  );

  for (let i = 0; i < 24; i += 1) {
    const secIdx = i % sections.length;
    const secPool = linkedBySection[secIdx];
    if (!secPool || secPool.length === 0) continue;
    const st = secPool[Math.floor(i / sections.length) % secPool.length];
    const sec = sections[secIdx];
    const startIdx = (i * 2) % (novSchoolDays.length - 1);
    const startDate = novSchoolDays[startIdx];
    const isTwoDay = i % 4 === 0;
    const endDate = isTwoDay ? novSchoolDays[startIdx + 1] : startDate;
    const reason = leaveReasonsApproved[i % leaveReasonsApproved.length];

    leave_requests.push({
      id: allocId(),
      student_id: st.id,
      parent_id: st.parent_ids[0],
      start_date: startDate,
      end_date: endDate,
      reason,
      status: 'approved',
      reviewed_by: sec.class_teacher_id,
      reviewed_at: startDate,
      created_at: startDate,
    });

    approvedLeaveReasonByStudentDate.set(`${st.id}:${startDate}`, reason);
    if (isTwoDay) {
      approvedLeaveReasonByStudentDate.set(`${st.id}:${endDate}`, reason);
    }
  }

  // Add 3 rejected and 3 pending leave requests across sections
  for (let j = 0; j < 3; j += 1) {
    const secIdx = (j * 2 + 1) % sections.length;
    const secPool = linkedBySection[secIdx];
    const st = secPool[secPool.length - 1];
    const sec = sections[secIdx];
    const d = novSchoolDays[Math.min(novSchoolDays.length - 1, 10 + j * 3)];
    leave_requests.push({
      id: allocId(),
      student_id: st.id,
      parent_id: st.parent_ids[0],
      start_date: d,
      end_date: d,
      reason: 'Short casual outing during activity assessment',
      status: 'rejected',
      reviewed_by: sec.class_teacher_id,
      reviewed_at: d,
      created_at: d,
    });
  }

  for (let k = 0; k < 3; k += 1) {
    const secIdx = (k * 2) % sections.length;
    const secPool = linkedBySection[secIdx];
    const st = secPool[Math.max(0, secPool.length - 2)];
    leave_requests.push({
      id: allocId(),
      student_id: st.id,
      parent_id: st.parent_ids[0],
      start_date: offsetDaysISO(2 + k),
      end_date: offsetDaysISO(2 + k),
      reason: 'Family function permission request awaiting teacher review',
      status: 'pending',
      reviewed_by: null,
      reviewed_at: null,
      created_at: today,
    });
  }

  // Generate full November 2026 attendance records (Friday & Saturday excluded as weekly leave)
  const attendance_records: ServerAttendanceRecord[] = [];
  for (const date of novSchoolDays) {
    const dayNum = Number(date.slice(-2));
    for (const st of students) {
      const sec = sections.find((s) => s.id === st.section_id)!;
      const markedBy = sec.class_teacher_id || 2;
      const approvedReason = approvedLeaveReasonByStudentDate.get(`${st.id}:${date}`);

      let status: AttendanceStatus = 'present';
      let remark: string | null = null;

      if (approvedReason) {
        status = 'excused';
        remark = `Permission accepted: ${approvedReason}`;
      } else {
        const hash = (st.id * 17 + dayNum * 31 + st.section_id * 7) % 100;
        if (hash < 8) {
          status = 'absent';
          remark = hash % 2 === 0 ? 'Absent without prior notice' : 'Uninformed absence';
        } else if (hash < 13) {
          status = 'late';
          remark = 'Arrived 15 mins after morning assembly';
        }
      }

      attendance_records.push({
        id: allocId(),
        student_id: st.id,
        section_id: st.section_id,
        date,
        status,
        remark,
        marked_by: markedBy,
        updated_at: `${date}T09:40:00Z`,
      });
    }
  }

  // Generate assigned class periods & completed period attendance across all November 2026 school days (Sun–Thu)
  const class_periods: ServerClassPeriod[] = [];
  for (const date of novSchoolDays) {
    class_periods.push(...buildSeedClassPeriods(date, sections, allocId));
  }

  const dailyAttendanceMap = new Map<string, ServerAttendanceRecord>();
  for (const rec of attendance_records) {
    dailyAttendanceMap.set(`${rec.student_id}:${rec.date}`, rec);
  }
  const studentsBySection = new Map<number, ServerStudent[]>();
  for (const st of students) {
    const list = studentsBySection.get(st.section_id) || [];
    list.push(st);
    studentsBySection.set(st.section_id, list);
  }

  const period_attendance_records: ServerPeriodAttendanceRecord[] = [];
  for (const period of class_periods) {
    const secStudents = studentsBySection.get(period.section_id) || [];
    const dayNum = Number(period.schedule_date.slice(-2));
    for (const st of secStudents) {
      const approvedReason = approvedLeaveReasonByStudentDate.get(`${st.id}:${period.schedule_date}`);
      const dailyRec = dailyAttendanceMap.get(`${st.id}:${period.schedule_date}`);

      let status: AttendanceStatus = dailyRec?.status || 'present';
      let remark: string | null = dailyRec?.remark || null;
      const mixHash = (st.id * 13 + dayNum * 19 + period.section_id * 5) % 100;

      if (approvedReason) {
        status = 'excused';
        remark = `Permission accepted: ${approvedReason}`;
      } else if (status === 'late') {
        const twoLatePeriods = mixHash % 2 === 0;
        if (twoLatePeriods && period.period_number <= 2) {
          status = 'late';
          remark =
            period.period_number === 1
              ? 'Arrived 15 mins after morning assembly'
              : 'Joined Period 2 shortly after settling in';
        } else if (!twoLatePeriods && period.period_number === 1) {
          status = 'late';
          remark = 'Arrived 15 mins after morning assembly';
        } else if (mixHash % 5 === 0 && period.period_number === 6) {
          status = 'absent';
          remark = 'Early parent pickup before final period';
        } else {
          status = 'present';
          remark = null;
        }
      } else if (status === 'present') {
        if (mixHash < 5 && period.period_number === 5) {
          status = 'late';
          remark = 'Returned 10 mins late after lunch break';
        } else if (mixHash >= 5 && mixHash < 9 && period.period_number === 6) {
          status = 'absent';
          remark = 'Early parent pickup before final activity';
        }
      }

      const [hh, mm] = period.start_time.split(':').map(Number);
      const addedMins = status === 'late' ? 15 : 4;
      const totalMins = hh * 60 + mm + addedMins;
      const markedHH = String(Math.floor(totalMins / 60)).padStart(2, '0');
      const markedMM = String(totalMins % 60).padStart(2, '0');

      period_attendance_records.push({
        id: allocId(),
        class_period_id: period.id,
        student_id: st.id,
        section_id: period.section_id,
        date: period.schedule_date,
        status,
        remark,
        marked_by: period.teacher_id,
        updated_at: `${period.schedule_date}T${markedHH}:${markedMM}:00`,
      });
    }
  }

  return {
    seq: seq + 10,
    users,
    tokens: [],
    device_tokens: [],
    academic_years,
    school_classes,
    sections,
    subjects,
    subject_assignments,
    students,
    attendance_records,
    leave_requests,
    announcements: [],
    class_periods,
    period_attendance_records,
  };
}

function buildSeedClassPeriods(
  scheduleDate: string,
  sections: ServerSection[],
  allocId: () => number
): ServerClassPeriod[] {
  const slots = [
    { period: 1, start: '09:00', end: '09:45', subjectId: 1, title: 'Morning Circle & Phonics', note: 'Welcome students, run letter-sound cards, and submit Period 1 roll call.' },
    { period: 2, start: '09:50', end: '10:35', subjectId: 3, title: 'Counting & Wooden Blocks', note: 'Hands-on pattern sorting with wooden Montessori blocks.' },
    { period: 3, start: '10:40', end: '11:25', subjectId: 4, title: 'Rhymes & Watercolor Rhythm', note: 'Watercolor finger painting and acoustic clap rhythm session.' },
    { period: 4, start: '11:45', end: '12:30', subjectId: 5, title: 'Garden Nature Walk', note: 'Leaf matching activity in the courtyard; ensure sun hats and water.' },
    { period: 5, start: '13:15', end: '14:00', subjectId: 2, title: 'Tamil Storytelling & Vocabulary', note: 'Afternoon storytelling circle and vocabulary recap.' },
    { period: 6, start: '14:05', end: '14:50', subjectId: 6, title: 'Outdoor Play & PT Games', note: 'Guided movement games and end-of-day pack-up checklist.' },
  ];

  const periods: ServerClassPeriod[] = [];
  for (const sec of sections) {
    for (const slot of slots) {
      periods.push({
        id: allocId(),
        schedule_date: scheduleDate,
        section_id: sec.id,
        subject_id: slot.subjectId,
        teacher_id: sec.class_teacher_id || 2,
        period_number: slot.period,
        title: slot.title,
        start_time: slot.start,
        end_time: slot.end,
        announcement_note: slot.note,
        created_by: 1,
        created_at: `${scheduleDate}T08:00:00Z`,
        read_by_teacher_ids: [sec.class_teacher_id || 2],
      });
    }
  }
  return periods;
}

let cachedDb: ServerDatabase | null = null;

export function getDb(): ServerDatabase {
  if (!cachedDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        cachedDb = JSON.parse(raw) as ServerDatabase;
      } catch {
        cachedDb = buildSeedDatabase();
        saveDb(cachedDb);
        return cachedDb;
      }
    } else {
      cachedDb = buildSeedDatabase();
      saveDb(cachedDb);
      return cachedDb;
    }
  }

  let dirty = false;
  const usedUsernames = new Set(
    cachedDb.users
      .map((u) => (u.username ? u.username.toLowerCase() : ''))
      .filter(Boolean)
  );
  for (const user of cachedDb.users) {
    if (!user.username) {
      user.username = deriveUsername(user.email, usedUsernames);
      dirty = true;
    }
  }

  if (!Array.isArray(cachedDb.class_periods)) {
    cachedDb.class_periods = [];
    dirty = true;
  }
  if (!Array.isArray(cachedDb.period_attendance_records)) {
    cachedDb.period_attendance_records = [];
    dirty = true;
  }
  if (!Array.isArray(cachedDb.device_tokens)) {
    cachedDb.device_tokens = [];
    dirty = true;
  }

  if (pruneExpiredCirculars(cachedDb)) {
    dirty = true;
  }

  if (dirty) {
    saveDb(cachedDb);
  }
  return cachedDb;
}

export const SCHOOL_HOLIDAYS_2026: Record<string, string> = {
  '2026-08-15': 'Independence Day',
  '2026-09-14': 'Ganesh Chaturthi',
  '2026-10-02': 'Gandhi Jayanti',
  '2026-10-20': 'Dussehra Holiday',
  '2026-11-09': 'Diwali Holiday',
  '2026-11-10': 'Diwali Break',
  '2026-11-24': 'Guru Nanak Jayanti',
};

export function ensureSixMonthDemoAttendance(db: ServerDatabase): boolean {
  const hasJulyRecord = db.attendance_records.some((r) => r.date.startsWith('2026-07-'));
  if (hasJulyRecord) return false;

  const existingKeys = new Set(
    db.attendance_records.map((r) => `${r.student_id}:${r.date}`)
  );

  const sectionTeacherMap = new Map<number, number>();
  for (const sec of db.sections) {
    sectionTeacherMap.set(sec.id, sec.class_teacher_id ?? 1);
  }

  const start = new Date('2026-07-01T00:00:00');
  const end = new Date('2026-12-18T00:00:00');
  const cursor = new Date(start);
  let added = false;

  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6 && !SCHOOL_HOLIDAYS_2026[iso]) {
      const dayNum = Number(iso.slice(8, 10));
      const monthNum = Number(iso.slice(5, 7));
      for (const st of db.students) {
        const key = `${st.id}:${iso}`;
        if (existingKeys.has(key)) continue;
        const hash = (st.id * 31 + dayNum * 17 + monthNum * 13) % 100;
        let status: AttendanceStatus = 'present';
        let remark = '';
        if (hash < 4) {
          status = 'absent';
          remark = 'Unwell — parent informed';
        } else if (hash < 9) {
          status = 'late';
          remark = 'Arrived 10 mins late';
        } else if (hash < 12) {
          status = 'excused';
          remark = 'Approved family leave';
        }
        db.seq += 1;
        db.attendance_records.push({
          id: db.seq,
          student_id: st.id,
          section_id: st.section_id,
          date: iso,
          status,
          remark,
          marked_by: sectionTeacherMap.get(st.section_id) ?? 1,
          updated_at: `${iso}T09:15:00.000Z`,
        });
        existingKeys.add(key);
        added = true;
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return added;
}

export async function initDb(): Promise<void> {
  const remote = await loadDbFromSupabase();
  if (remote) {
    cachedDb = remote;
    if (ensureSixMonthDemoAttendance(cachedDb)) {
      await saveDbToSupabase(cachedDb);
    }
    console.log('[Store] Loaded database state from Supabase.');
    return;
  }
  const local = getDb();
  if (ensureSixMonthDemoAttendance(local)) {
    saveDb(local);
  } else {
    await saveDbToSupabase(local);
  }
}

export function saveDb(db: ServerDatabase): void {
  cachedDb = db;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    // Ignore local disk write errors on read-only/serverless environments
  }
  void saveDbToSupabase(db);
}

export function nextId(db: ServerDatabase): number {
  db.seq += 1;
  return db.seq;
}
