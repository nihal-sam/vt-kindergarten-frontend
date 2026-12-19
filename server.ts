import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  getFirebasePushDiagnostics,
  sendPushToUsers,
  type PushDeliveryResult,
} from './server/firebasePush.ts';
import {
  SCHOOL_HOLIDAYS_2026,
  getDb,
  initDb,
  hashPassword,
  nextId,
  offsetDaysISO,
  removeAttachmentFileIfLocal,
  saveDb,
  todayISO,
  verifyPassword,
  type ServerClassPeriod,
  type ServerDatabase,
  type ServerPeriodAttendanceRecord,
  type ServerUser,
  type UserRole,
} from './server/store.ts';

interface AuthenticatedRequest extends Request {
  authUser?: ServerUser;
  authToken?: string;
}

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.bin';
      cb(null, `circular-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, PNG, JPG, or WebP circular attachments are allowed.'));
    }
  },
});

function validationError(res: Response, errors: Record<string, string[]>, message?: string) {
  const firstMsg = Object.values(errors)[0]?.[0];
  return res.status(422).json({
    message: message || firstMsg || 'Please check the highlighted form fields.',
    errors,
  });
}

function formatUser(db: ServerDatabase, user: ServerUser) {
  const childIds =
    user.role === 'parent'
      ? db.students.filter((s) => s.parent_ids.includes(user.id)).map((s) => s.id)
      : [];
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    phone: user.phone,
    role: user.role,
    is_active: user.is_active,
    subject_specialty: user.subject_specialty ?? undefined,
    child_ids: childIds,
    created_at: user.created_at,
  };
}

function isDateLockedByPolicy(dateStr: string): boolean {
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return true;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (target.getTime() > todayMidnight.getTime()) return true;
  const diffDays = Math.floor((todayMidnight.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays > 7;
}

function isDateInRange(dateStr: string, startStr: string, endStr: string): boolean {
  return dateStr >= startStr && dateStr <= endStr;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_LOGIN_FAILURES = 8;
const loginFailures = new Map<string, { count: number; resetAt: number }>();

function isTokenExpired(tokenRow: { created_at: string; expires_at?: string }): boolean {
  if (tokenRow.expires_at) {
    return Date.now() > new Date(tokenRow.expires_at).getTime();
  }
  return Date.now() - new Date(tokenRow.created_at).getTime() > TOKEN_TTL_MS;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ message: 'Unauthenticated.' });
  }
  const db = getDb();
  const tokenIdx = db.tokens.findIndex((t) => t.token === token);
  if (tokenIdx === -1) {
    return res.status(401).json({ message: 'Session expired or invalid token.' });
  }
  const tokenRow = db.tokens[tokenIdx];
  if (isTokenExpired(tokenRow)) {
    db.tokens.splice(tokenIdx, 1);
    saveDb(db);
    return res.status(401).json({ message: 'Session expired. Please sign in again.' });
  }
  const user = db.users.find((u) => u.id === tokenRow.user_id);
  if (!user || !user.is_active) {
    return res.status(401).json({ message: 'Account inactive or not found.' });
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function requireRole(roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      return res.status(403).json({
        message: "You don't have permission to access this resource.",
      });
    }
    next();
  };
}

function formatShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function parseMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  return Number(hStr) * 60 + Number(mStr);
}

function computePeriodTimingStatus(
  scheduleDate: string,
  startTime: string,
  endTime: string
): 'live' | 'starting_soon' | 'upcoming' | 'completed' | 'scheduled' | 'past' {
  const today = todayISO();
  if (scheduleDate > today) return 'scheduled';
  if (scheduleDate < today) return 'past';

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = parseMinutes(startTime);
  const endMinutes = parseMinutes(endTime);

  if (nowMinutes >= startMinutes && nowMinutes <= endMinutes) return 'live';
  if (nowMinutes < startMinutes) {
    return startMinutes - nowMinutes <= 30 ? 'starting_soon' : 'upcoming';
  }
  return 'completed';
}

function enrichClassPeriod(
  db: ServerDatabase,
  period: ServerClassPeriod,
  precomputedRecords?: ServerPeriodAttendanceRecord[]
) {
  const section = db.sections.find((s) => s.id === period.section_id);
  const cls = db.school_classes.find((c) => c.id === section?.class_id);
  const subject = db.subjects.find((sub) => sub.id === period.subject_id);
  const teacher = db.users.find((u) => u.id === period.teacher_id);
  const activeStudents = db.students.filter((st) => st.section_id === period.section_id && st.is_active);
  const records =
    precomputedRecords ??
    db.period_attendance_records.filter((r) => r.class_period_id === period.id);

  return {
    ...period,
    class_name: cls?.name || 'Class',
    section_name: section?.name || 'A',
    room_number: section?.room_number || '-',
    subject_name: subject?.name || 'Subject',
    subject_code: subject?.code || '-',
    teacher_name: teacher?.name || 'Teacher',
    teacher_username: teacher?.username || '',
    timing_status: computePeriodTimingStatus(period.schedule_date, period.start_time, period.end_time),
    total_students: activeStudents.length,
    marked_count: records.length,
    present_count: records.filter((r) => r.status === 'present').length,
    absent_count: records.filter((r) => r.status === 'absent').length,
    late_count: records.filter((r) => r.status === 'late').length,
    excused_count: records.filter((r) => r.status === 'excused').length,
    is_attendance_submitted: records.length > 0,
  };
}

function computeTrendPoints(
  records: ServerDatabase['attendance_records'],
  daysCount: number
) {
  const points = [];
  for (let offset = daysCount - 1; offset >= 0; offset--) {
    const date = offsetDaysISO(-offset);
    const dow = new Date(`${date}T00:00:00`).getDay();
    if (dow === 5 || dow === 6) continue;
    const dayRecords = records.filter((r) => r.date === date);
    if (dayRecords.length === 0) continue;

    const present = dayRecords.filter((r) => r.status === 'present').length;
    const late = dayRecords.filter((r) => r.status === 'late').length;
    const absent = dayRecords.filter((r) => r.status === 'absent' || r.status === 'excused').length;
    const total = dayRecords.length;

    points.push({
      date,
      label: formatShortDate(date),
      present,
      absent,
      late,
      rate: total > 0 ? Math.round(((present + late) / total) * 100) : 0,
    });
  }
  return points;
}

function buildTrend(db: ServerDatabase, daysCount: number) {
  return computeTrendPoints(db.attendance_records, daysCount);
}

function buildClassTrends(db: ServerDatabase) {
  const sortedClasses = [...db.school_classes].sort((a, b) => a.order - b.order);
  const activeStudents = db.students.filter((s) => s.is_active);

  return sortedClasses.map((cls) => {
    const classSections = db.sections.filter((sec) => sec.class_id === cls.id);
    const sectionIds = new Set(classSections.map((sec) => sec.id));
    const classStudents = activeStudents.filter((st) => sectionIds.has(st.section_id));
    const classRecords = db.attendance_records.filter((r) => sectionIds.has(r.section_id));

    return {
      class_id: cls.id,
      class_name: cls.name,
      age_group: cls.age_group,
      total_students: classStudents.length,
      section_names: classSections.map((sec) => sec.name),
      trend_7_days: computeTrendPoints(classRecords, 10),
      trend_30_days: computeTrendPoints(classRecords, 30),
    };
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Security headers on all responses
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Restrict CORS to known production & local origins
  const allowedOrigins = new Set(
    [
      'https://www.vtkindergarten.in',
      'https://vtkindergarten.in',
      'https://vtkindergarden.netlify.app',
      'https://vtkindergarten-admin.netlify.app',
      'http://localhost:3000',
      'http://localhost:5173',
      ...(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()),
    ].filter(Boolean)
  );

  const applyCorsHeaders = (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      if (allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      } else if (req.method === 'OPTIONS') {
        return res.sendStatus(403);
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, Accept, X-Requested-With'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  };

  // Serve uploaded circulars safely with CORS/CORP + nosniff for mobile & web
  app.use(
    '/uploads',
    applyCorsHeaders,
    (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      next();
    },
    express.static(UPLOADS_DIR)
  );

  const api = express.Router();
  api.use(applyCorsHeaders);
  api.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    next();
  });

  // ========================
  // AUTH ROUTES (/api/v1/auth/*)
  // ========================
  api.post('/auth/login', (req, res) => {
    const loginIdentifier = String(
      req.body?.email ?? req.body?.username ?? req.body?.identifier ?? ''
    )
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');
    const deviceName = String(req.body?.device_name || 'vt-kindergarten-web');
    const rateKey = `${req.ip || 'unknown'}|${loginIdentifier || 'anon'}`;

    const now = Date.now();
    const attempt = loginFailures.get(rateKey);
    if (attempt && attempt.resetAt > now && attempt.count >= MAX_LOGIN_FAILURES) {
      const retrySec = Math.ceil((attempt.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        message: `Too many failed login attempts. Please wait ${Math.ceil(retrySec / 60)} minute(s) and try again.`,
      });
    }

    if (!loginIdentifier) {
      return validationError(res, { email: ['School email or username is required.'] });
    }
    if (!password) {
      return validationError(res, { password: ['Password is required.'] });
    }

    const db = getDb();
    const user = db.users.find(
      (u) =>
        u.email.toLowerCase() === loginIdentifier ||
        u.username.toLowerCase() === loginIdentifier
    );
    if (!user || !verifyPassword(password, user.password_hash)) {
      const nextCount = attempt && attempt.resetAt > now ? attempt.count + 1 : 1;
      loginFailures.set(rateKey, {
        count: nextCount,
        resetAt: attempt && attempt.resetAt > now ? attempt.resetAt : now + LOGIN_WINDOW_MS,
      });
      return validationError(res, {
        email: ['These credentials do not match our records.'],
      });
    }
    if (!user.is_active) {
      return validationError(res, {
        email: ['Your account is inactive. Contact the Principal.'],
      });
    }

    loginFailures.delete(rateKey);
    db.tokens = db.tokens.filter((t) => !isTokenExpired(t));

    const token = crypto.randomBytes(32).toString('hex');
    const issuedAt = new Date();
    db.tokens.push({
      token,
      user_id: user.id,
      device_name: deviceName,
      created_at: issuedAt.toISOString(),
      expires_at: new Date(issuedAt.getTime() + TOKEN_TTL_MS).toISOString(),
    });

    const loginFcmToken = String(
      req.body?.fcm_token ?? req.body?.fcmToken ?? req.body?.device_token ?? ''
    ).trim();
    if (loginFcmToken) {
      const platform = String(req.body?.platform || 'flutter').trim();
      db.device_tokens = (db.device_tokens || []).filter(
        (t) => t.fcm_token !== loginFcmToken
      );
      db.device_tokens.push({
        user_id: user.id,
        fcm_token: loginFcmToken,
        platform,
        updated_at: new Date().toISOString(),
      });
    }

    saveDb(db);

    return res.json({
      token,
      user: formatUser(db, user),
    });
  });

  api.post('/auth/register', (_req, res) => {
    return res.status(403).json({
      message: 'Self-registration is disabled. Teacher and Parent accounts are created by the School Principal.',
    });
  });

  api.post('/auth/forgot-password', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return validationError(res, { email: ['Enter a valid school email address.'] });
    }
    return res.json({
      message: `If an account exists for ${email}, password reset instructions have been dispatched.`,
    });
  });

  api.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    return res.json({ user: formatUser(db, req.authUser!) });
  });

  api.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    db.tokens = db.tokens.filter((t) => t.token !== req.authToken);
    const logoutFcmToken = String(
      req.body?.fcm_token ?? req.body?.fcmToken ?? req.body?.device_token ?? ''
    ).trim();
    if (logoutFcmToken && Array.isArray(db.device_tokens)) {
      db.device_tokens = db.device_tokens.filter(
        (t) => !(t.user_id === req.authUser!.id && t.fcm_token === logoutFcmToken)
      );
    }
    saveDb(db);
    return res.json({ message: 'Signed out successfully.' });
  });

  api.put('/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const name = String(req.body?.name || '').trim();
    const phone = String(req.body?.phone || '').trim();

    if (name.length < 2) {
      return validationError(res, { name: ['Full name must be at least 2 characters.'] });
    }
    if (phone.length < 7) {
      return validationError(res, { phone: ['Enter a valid phone number.'] });
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    user.name = name;
    user.phone = phone;
    saveDb(db);

    return res.json({ user: formatUser(db, user) });
  });

  api.put('/auth/password', requireAuth, (req: AuthenticatedRequest, res) => {
    const currentPassword = String(req.body?.current_password || '');
    const newPassword = String(req.body?.password || req.body?.new_password || '');
    const confirmPassword = String(
      req.body?.password_confirmation || req.body?.new_password_confirmation || ''
    );

    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (!verifyPassword(currentPassword, user.password_hash)) {
      return validationError(res, {
        current_password: ['Your current password does not match our records.'],
      });
    }
    if (newPassword.length < 8) {
      return validationError(res, {
        new_password: ['New password must be at least 8 characters.'],
      });
    }
    if (newPassword !== confirmPassword) {
      return validationError(res, {
        confirm_password: ['Password confirmation does not match.'],
      });
    }

    user.password_hash = hashPassword(newPassword);
    db.tokens = db.tokens.filter((t) => t.user_id !== user.id || t.token === req.authToken);
    saveDb(db);

    return res.json({ message: 'Password updated successfully.' });
  });

  // Shared announcement read receipt
  api.post('/announcements/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const ann = db.announcements.find((a) => a.id === id);
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });
    if (!ann.read_by_user_ids.includes(req.authUser!.id)) {
      ann.read_by_user_ids.push(req.authUser!.id);
      saveDb(db);
    }
    return res.json(ann);
  });

  // Shared Individual Student Attendance Analytics (Owner & Teacher)
  api.get('/student-analytics', requireAuth, requireRole(['admin', 'teacher']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;

    // Teacher sees sections they are assigned to; Owner sees all sections
    const allowedSections =
      user.role === 'admin'
        ? db.sections
        : db.sections.filter((s) => s.class_teacher_id === user.id);

    const allowedSectionIds = new Set(allowedSections.map((s) => s.id));
    const allowedClassIds = new Set(allowedSections.map((s) => s.class_id));
    const allowedClasses =
      user.role === 'admin'
        ? db.school_classes
        : db.school_classes.filter((c) => allowedClassIds.has(c.id));

    const allowedStudents = db.students
      .filter((st) => allowedSectionIds.has(st.section_id))
      .sort((a, b) => a.roll_no.localeCompare(b.roll_no));

    const requestedClassId = req.query.class_id && req.query.class_id !== 'all' ? Number(req.query.class_id) : null;
    const requestedSectionId = req.query.section_id && req.query.section_id !== 'all' ? Number(req.query.section_id) : null;
    const scopedSectionIds = new Set(
      allowedSections
        .filter((s) => {
          if (requestedSectionId) return s.id === requestedSectionId;
          if (requestedClassId) return s.class_id === requestedClassId;
          return true;
        })
        .map((s) => s.id)
    );
    const scopedStudents = allowedStudents.filter((st) => scopedSectionIds.has(st.section_id));

    const isAllStudents = req.query.student_id === 'all';
    const requestedStudentId = !isAllStudents ? Number(req.query.student_id || 0) : 0;
    const selectedStudent = isAllStudents
      ? null
      : scopedStudents.find((s) => s.id === requestedStudentId) ?? scopedStudents[0] ?? null;

    const startDate = String(req.query.start_date || '2026-07-01').slice(0, 10);
    const endDate = String(req.query.end_date || todayISO()).slice(0, 10);

    const scopedStudentIds = new Set(scopedStudents.map((s) => s.id));
    const recordByDate = new Map<string, { status: string; remark: string }>();
    const countsByDate = new Map<string, { present: number; absent: number }>();
    const markedDatesSet = new Set<string>();

    const presentMap = new Map<number, { count: number; dates: string[] }>();
    const absentMap = new Map<number, { count: number; dates: string[] }>();

    for (const rec of db.attendance_records) {
      const recDow = new Date(`${rec.date}T00:00:00`).getDay();
      const isOffDay = recDow === 0 || recDow === 6 || Boolean(SCHOOL_HOLIDAYS_2026[rec.date]);
      if (isOffDay) continue;

      if (scopedStudentIds.has(rec.student_id)) {
        markedDatesSet.add(rec.date);
      }
      if (rec.date < startDate || rec.date > endDate) continue;

      const isPresentStatus = rec.status === 'present' || rec.status === 'late';
      const isAbsentStatus = rec.status === 'absent' || rec.status === 'excused';

      const targetMatch = selectedStudent
        ? rec.student_id === selectedStudent.id
        : isAllStudents && scopedStudentIds.has(rec.student_id);

      if (targetMatch) {
        if (isPresentStatus) {
          const entry = presentMap.get(rec.student_id) || { count: 0, dates: [] };
          entry.count += 1;
          entry.dates.push(rec.date);
          presentMap.set(rec.student_id, entry);
        } else if (isAbsentStatus) {
          const entry = absentMap.get(rec.student_id) || { count: 0, dates: [] };
          entry.count += 1;
          entry.dates.push(rec.date);
          absentMap.set(rec.student_id, entry);
        }
      }

      if (selectedStudent) {
        if (rec.student_id === selectedStudent.id) {
          recordByDate.set(rec.date, { status: isPresentStatus ? 'present' : 'absent', remark: rec.remark || '' });
        }
      } else if (isAllStudents && scopedStudentIds.has(rec.student_id)) {
        const cur = countsByDate.get(rec.date) || { present: 0, absent: 0 };
        if (isPresentStatus) cur.present += 1;
        else if (isAbsentStatus) cur.absent += 1;
        countsByDate.set(rec.date, cur);
      }
    }

    let totalDays = 0;
    let schoolDays = 0;
    let holidaysCount = 0;
    let weekendDaysCount = 0;
    let presentCount = 0;
    let absentCount = 0;
    let unmarkedCount = 0;

    const daily: {
      date: string;
      dayType: 'school' | 'weekend' | 'holiday';
      holidayName?: string;
      status: string;
      remark: string;
    }[] = [];

    if ((selectedStudent || isAllStudents) && startDate <= endDate) {
      const cursor = new Date(`${startDate}T00:00:00`);
      const end = new Date(`${endDate}T00:00:00`);
      let guard = 0;
      while (cursor <= end && guard < 400) {
        guard += 1;
        const iso = cursor.toISOString().slice(0, 10);
        const dow = cursor.getDay();
        totalDays += 1;
        const holidayName = SCHOOL_HOLIDAYS_2026[iso];

        if (holidayName) {
          holidaysCount += 1;
          daily.push({ date: iso, dayType: 'holiday', holidayName, status: 'holiday', remark: holidayName });
        } else if (dow === 0 || dow === 6) {
          weekendDaysCount += 1;
          daily.push({ date: iso, dayType: 'weekend', status: 'weekend', remark: 'Saturday / Sunday Weekly Off' });
        } else {
          schoolDays += 1;
          if (selectedStudent) {
            const rec = recordByDate.get(iso);
            const status = rec?.status || 'unmarked';
            if (status === 'present') presentCount += 1;
            else if (status === 'absent') absentCount += 1;
            else unmarkedCount += 1;
            daily.push({ date: iso, dayType: 'school', status, remark: rec?.remark || '' });
          } else {
            const c = countsByDate.get(iso);
            if (c) {
              presentCount += c.present;
              absentCount += c.absent;
              const markedToday = c.present + c.absent;
              if (markedToday < scopedStudents.length) {
                unmarkedCount += scopedStudents.length - markedToday;
              }
              daily.push({
                date: iso,
                dayType: 'school',
                status: 'present',
                remark: `Present: ${c.present}, Absent: ${c.absent}`,
              });
            } else {
              unmarkedCount += scopedStudents.length;
              daily.push({ date: iso, dayType: 'school', status: 'unmarked', remark: 'No attendance marked' });
            }
          }
        }
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    const markedDays = presentCount + absentCount;
    const attendancePct =
      markedDays > 0 ? Math.round((presentCount / markedDays) * 100) : 0;

    const sectionById = new Map(db.sections.map((s) => [s.id, s]));
    const classById = new Map(db.school_classes.map((c) => [c.id, c]));

    const buildStudentSummaryList = (map: Map<number, { count: number; dates: string[] }>) =>
      Array.from(map.entries())
        .map(([sid, info]) => {
          const st = db.students.find((x) => x.id === sid);
          const sec = st ? sectionById.get(st.section_id) : undefined;
          const cls = sec ? classById.get(sec.class_id) : undefined;
          return {
            studentId: sid,
            rollNo: st?.roll_no || '',
            name: st?.name || 'Student',
            className: cls?.name || '',
            sectionName: sec?.name || '',
            count: info.count,
            dates: info.dates.sort().reverse(),
          };
        })
        .sort((a, b) => a.rollNo.localeCompare(b.rollNo));

    const selectedSec = selectedStudent ? sectionById.get(selectedStudent.section_id) : undefined;
    const selectedCls = selectedSec ? classById.get(selectedSec.class_id) : undefined;

    return res.json({
      classes: allowedClasses,
      sections: allowedSections,
      students: allowedStudents.map((s) => {
        const sec = sectionById.get(s.section_id);
        const cls = sec ? classById.get(sec.class_id) : undefined;
        return {
          id: s.id,
          rollNo: s.roll_no,
          name: s.name,
          sectionId: s.section_id,
          className: cls?.name || '',
          sectionName: sec?.name || '',
        };
      }),
      selectedStudent: selectedStudent
        ? {
            id: selectedStudent.id,
            rollNo: selectedStudent.roll_no,
            name: selectedStudent.name,
            sectionId: selectedStudent.section_id,
            className: selectedCls?.name || '',
            sectionName: selectedSec?.name || '',
            guardianName: selectedStudent.guardian_name,
            guardianPhone: selectedStudent.guardian_phone,
          }
        : null,
      markedDates: Array.from(markedDatesSet).sort(),
      holidays: SCHOOL_HOLIDAYS_2026,
      range: { startDate, endDate },
      summary: {
        totalDays,
        schoolDays,
        holidaysCount,
        weekendDaysCount,
        markedDays,
        presentCount,
        absentCount,
        unmarkedCount,
        attendancePct,
      },
      presentList: buildStudentSummaryList(presentMap),
      absentList: buildStudentSummaryList(absentMap),
      daily: daily.reverse(),
    });
  });

  // ========================
  // PUBLIC WEBSITE ROUTES (/api/v1/public/*)
  // ========================
  const BOT_UA_PATTERN =
    /bot|crawler|spider|headlesschrome|playwright|puppeteer|phantomjs|selenium|curl|wget|python-requests|httpclient|axios|lighthouse|pagespeed|gptbot|claudebot|perplexitybot|anthropic|openai|googlebot|bingbot|yandex|ahrefs|semrush|mj12bot|bytespider|applebot|facebookexternalhit|slackbot|whatsapp/i;

  api.post('/public/visits', (req, res) => {
    const ua = String(req.body?.user_agent || req.headers['user-agent'] || '').slice(0, 250);
    if (!ua || BOT_UA_PATTERN.test(ua)) {
      return res.status(200).json({ ok: true, ignored: true });
    }
    const db = getDb();
    if (!Array.isArray(db.website_visits)) db.website_visits = [];
    const visit = {
      id: nextId(db),
      user_agent: ua,
      referrer: String(req.body?.referrer || 'Direct/Unknown').slice(0, 200),
      language: String(req.body?.language || 'Unknown').slice(0, 40),
      screen_width: Number(req.body?.screen_width || 0),
      created_at: new Date().toISOString(),
    };
    db.website_visits.unshift(visit);
    if (db.website_visits.length > 1000) db.website_visits.length = 1000;
    saveDb(db);
    return res.status(201).json({ ok: true });
  });

  api.post('/public/admissions', (req, res) => {
    const db = getDb();
    if (!Array.isArray(db.admissions_enquiries)) db.admissions_enquiries = [];
    const kind = req.body?.kind === 'admission' ? 'admission' : 'enquiry';
    const childName = String(req.body?.child_name || '').trim();
    const parentName = String(req.body?.parent_name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    if (!parentName && !childName) {
      return validationError(res, { parent_name: ['Name is required.'] });
    }
    const item = {
      id: nextId(db),
      kind,
      child_name: childName || 'Child',
      dob: String(req.body?.dob || '').trim(),
      program: String(req.body?.program || '').trim(),
      parent_name: parentName || 'Parent',
      relation: String(req.body?.relation || '').trim(),
      phone,
      email: String(req.body?.email || '').trim(),
      message: String(req.body?.message || '').trim(),
      status: kind === 'admission' ? 'Pending' : 'New',
      source: String(req.body?.source || 'website').trim(),
      created_at: new Date().toISOString(),
    } as const;
    db.admissions_enquiries.unshift(item);
    saveDb(db);
    return res.status(201).json(item);
  });

  // ========================
  // PRINCIPAL / ADMIN ROUTES (/api/v1/admin/*)
  // ========================
  const adminRouter = express.Router();
  adminRouter.use(requireAuth, requireRole(['admin']));

  // Admission Dashboard Hub (Overview, Admissions, Enquiries, Live Visitors, Bill Generation)
  adminRouter.get('/admissions-hub', (_req, res) => {
    const db = getDb();
    const list = db.admissions_enquiries || [];
    const admissions = list.filter((x) => x.kind === 'admission');
    const enquiries = list.filter((x) => x.kind === 'enquiry');
    const visits = (db.website_visits || []).filter(
      (v) => v.user_agent && !BOT_UA_PATTERN.test(v.user_agent)
    );
    const feeReceipts = db.fee_receipts || [];
    return res.json({
      admissions,
      enquiries,
      visits: visits.slice(0, 200),
      visitsCount: visits.length,
      feeReceipts,
    });
  });

  adminRouter.post('/admissions-hub/admissions', (req, res) => {
    const db = getDb();
    if (!Array.isArray(db.admissions_enquiries)) db.admissions_enquiries = [];
    const kind = req.body?.kind === 'enquiry' ? 'enquiry' : 'admission';
    const item = {
      id: nextId(db),
      kind,
      child_name: String(req.body?.child_name || '').trim() || 'Student',
      dob: String(req.body?.dob || '').trim(),
      program: String(req.body?.program || '').trim(),
      parent_name: String(req.body?.parent_name || '').trim() || 'Parent',
      relation: String(req.body?.relation || '').trim(),
      phone: String(req.body?.phone || '').trim(),
      email: String(req.body?.email || '').trim(),
      message: String(req.body?.message || '').trim(),
      status: String(req.body?.status || (kind === 'admission' ? 'Enrolled' : 'New')),
      source: String(req.body?.source || 'admin'),
      created_at: new Date().toISOString(),
    } as const;
    db.admissions_enquiries.unshift(item);
    saveDb(db);
    return res.status(201).json(item);
  });

  adminRouter.patch('/admissions-hub/admissions/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const list = db.admissions_enquiries || [];
    const item = list.find((x) => x.id === id);
    if (!item) return res.status(404).json({ message: 'Record not found.' });
    if (req.body?.status) item.status = String(req.body.status);
    if (req.body?.kind === 'admission' || req.body?.kind === 'enquiry') item.kind = req.body.kind;
    if (req.body?.program !== undefined) item.program = String(req.body.program);
    if (req.body?.message !== undefined) item.message = String(req.body.message);
    saveDb(db);
    return res.json(item);
  });

  adminRouter.delete('/admissions-hub/admissions/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const list = db.admissions_enquiries || [];
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) return res.status(404).json({ message: 'Record not found.' });
    list.splice(idx, 1);
    saveDb(db);
    return res.json({ deleted: true });
  });

  adminRouter.post('/admissions-hub/visits/clear', (_req, res) => {
    const db = getDb();
    db.website_visits = [];
    saveDb(db);
    return res.json({ cleared: true });
  });

  adminRouter.get('/admissions-hub/fee-receipts', (_req, res) => {
    const db = getDb();
    return res.json(db.fee_receipts || []);
  });

  adminRouter.post('/admissions-hub/fee-receipts', (req, res) => {
    const db = getDb();
    if (!Array.isArray(db.fee_receipts)) db.fee_receipts = [];
    const receipt = {
      id: nextId(db),
      receipt_no: String(req.body?.receipt_no || `VT-${Date.now().toString().slice(-5)}`),
      student_name: String(req.body?.student_name || '').trim(),
      grade: String(req.body?.grade || '').trim(),
      parent_name: String(req.body?.parent_name || '').trim(),
      phone: String(req.body?.phone || '').trim(),
      payment_mode: String(req.body?.payment_mode || 'Cash'),
      items: Array.isArray(req.body?.items) ? req.body.items : [],
      total_amount: Number(req.body?.total_amount || 0),
      notes: String(req.body?.notes || '').trim(),
      receipt_date: String(req.body?.receipt_date || todayISO()),
      created_at: new Date().toISOString(),
    };
    db.fee_receipts.unshift(receipt);
    saveDb(db);
    return res.status(201).json(receipt);
  });

  adminRouter.delete('/admissions-hub/fee-receipts/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const list = db.fee_receipts || [];
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) return res.status(404).json({ message: 'Receipt not found.' });
    list.splice(idx, 1);
    saveDb(db);
    return res.json({ deleted: true });
  });

  // Owner / Admin Direct Daily Attendance (Students by Class + Teachers)
  adminRouter.get('/daily-attendance', (req, res) => {
    const db = getDb();
    const classes = [...db.school_classes].sort((a, b) => a.order - b.order);
    const requestedClassId = Number(req.query.class_id || 0);
    const selectedClass = classes.find((c) => c.id === requestedClassId) ?? classes[0] ?? null;
    const date = String(req.query.date || todayISO()).slice(0, 10);

    const sectionIds = selectedClass
      ? new Set(db.sections.filter((s) => s.class_id === selectedClass.id).map((s) => s.id))
      : new Set<number>();

    const students = db.students
      .filter((st) => sectionIds.has(st.section_id))
      .sort((a, b) => a.roll_no.localeCompare(b.roll_no))
      .map((st) => {
        const existing = db.attendance_records.find(
          (r) => r.student_id === st.id && r.date === date
        );
        return {
          id: st.id,
          rollNo: st.roll_no,
          name: st.name,
          sectionId: st.section_id,
          status: existing ? (existing.status === 'absent' || existing.status === 'excused' ? 'absent' : 'present') : null,
          remark: existing?.remark || '',
        };
      });

    return res.json({
      classes,
      selectedClassId: selectedClass?.id ?? null,
      date,
      students,
    });
  });

  adminRouter.post('/daily-attendance', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const date = String(req.body?.date || todayISO()).slice(0, 10);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    const markedBy = req.authUser?.id ?? 1;
    let savedCount = 0;

    for (const entry of entries) {
      const studentId = Number(entry?.student_id);
      const status = entry?.status === 'absent' ? 'absent' : 'present';
      const remark = String(entry?.remark || '').trim();
      const student = db.students.find((s) => s.id === studentId);
      if (!student) continue;

      const existing = db.attendance_records.find(
        (r) => r.student_id === studentId && r.date === date
      );
      if (existing) {
        existing.status = status;
        existing.remark = remark;
        existing.marked_by = markedBy;
        existing.updated_at = new Date().toISOString();
      } else {
        db.attendance_records.push({
          id: nextId(db),
          student_id: studentId,
          section_id: student.section_id,
          date,
          status,
          remark,
          marked_by: markedBy,
          updated_at: new Date().toISOString(),
        });
      }
      savedCount += 1;
    }

    saveDb(db);
    return res.json({ savedCount, date });
  });

  adminRouter.get('/teacher-attendance', (req, res) => {
    const db = getDb();
    const date = String(req.query.date || todayISO()).slice(0, 10);
    const records = db.teacher_attendance_records || [];
    const teachers = db.users
      .filter((u) => u.role === 'teacher')
      .map((t) => {
        const existing = records.find((r) => r.teacher_id === t.id && r.date === date);
        return {
          id: t.id,
          name: t.name,
          username: t.username,
          email: t.email,
          phone: t.phone,
          isActive: t.is_active,
          status: existing ? existing.status : null,
          remark: existing?.remark || '',
        };
      });

    return res.json({ date, teachers });
  });

  adminRouter.post('/teacher-attendance', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    if (!Array.isArray(db.teacher_attendance_records)) {
      db.teacher_attendance_records = [];
    }
    const date = String(req.body?.date || todayISO()).slice(0, 10);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    const markedBy = req.authUser?.id ?? 1;
    let savedCount = 0;

    for (const entry of entries) {
      const teacherId = Number(entry?.teacher_id);
      const status = entry?.status === 'absent' ? 'absent' : 'present';
      const remark = String(entry?.remark || '').trim();
      const teacher = db.users.find((u) => u.id === teacherId && u.role === 'teacher');
      if (!teacher) continue;

      const existing = db.teacher_attendance_records.find(
        (r) => r.teacher_id === teacherId && r.date === date
      );
      if (existing) {
        existing.status = status;
        existing.remark = remark;
        existing.marked_by = markedBy;
        existing.updated_at = new Date().toISOString();
      } else {
        db.teacher_attendance_records.push({
          id: nextId(db),
          teacher_id: teacherId,
          date,
          status,
          remark,
          marked_by: markedBy,
          updated_at: new Date().toISOString(),
        });
      }
      savedCount += 1;
    }

    saveDb(db);
    return res.json({ savedCount, date });
  });

  adminRouter.get('/dashboard', (_req, res) => {
    const db = getDb();
    const today = todayISO();
    const activeStudents = db.students.filter((s) => s.is_active);
    const activeTeachers = db.users.filter((u) => u.role === 'teacher' && u.is_active);
    const pendingLeaves = db.leave_requests.filter((l) => l.status === 'pending').length;

    const class_statuses = db.sections.map((section) => {
      const cls = db.school_classes.find((c) => c.id === section.class_id);
      const teacher = db.users.find((u) => u.id === section.class_teacher_id);
      const sectionStudents = activeStudents.filter((s) => s.section_id === section.id);
      const todayRecords = db.attendance_records.filter(
        (r) => r.section_id === section.id && r.date === today
      );
      const isSubmitted = todayRecords.length > 0;
      return {
        section_id: section.id,
        class_name: cls?.name || 'Class',
        section_name: section.name,
        teacher_name: teacher?.name || 'Unassigned',
        total_students: sectionStudents.length,
        present_count: todayRecords.filter((r) => r.status === 'present').length,
        absent_count: todayRecords.filter((r) => r.status === 'absent').length,
        late_count: todayRecords.filter((r) => r.status === 'late').length,
        excused_count: todayRecords.filter((r) => r.status === 'excused').length,
        is_submitted: isSubmitted,
        submitted_at: isSubmitted ? todayRecords[0].updated_at : null,
      };
    });

    const todayAll = db.attendance_records.filter((r) => r.date === today);
    const todayPresentOrLate = todayAll.filter(
      (r) => r.status === 'present' || r.status === 'late'
    ).length;
    const todayRate =
      todayAll.length > 0 ? Math.round((todayPresentOrLate / todayAll.length) * 100) : 0;

    return res.json({
      kpis: {
        total_students: activeStudents.length,
        total_teachers: activeTeachers.length,
        today_attendance_rate: todayRate,
        pending_leave_requests: pendingLeaves,
        submitted_sections_count: class_statuses.filter((c) => c.is_submitted).length,
        total_sections_count: class_statuses.length,
      },
      trend_7_days: buildTrend(db, 10),
      trend_30_days: buildTrend(db, 30),
      class_trends: buildClassTrends(db),
      class_statuses,
      recent_announcements: [...db.announcements]
        .sort((a, b) => b.published_at.localeCompare(a.published_at))
        .slice(0, 4),
    });
  });

  adminRouter.get('/academics', (_req, res) => {
    const db = getDb();
    return res.json({
      academic_years: db.academic_years,
      classes: [...db.school_classes].sort((a, b) => a.order - b.order),
      sections: db.sections,
      subjects: db.subjects,
      subject_assignments: db.subject_assignments,
      teachers: db.users
        .filter((u) => u.role === 'teacher')
        .map((t) => formatUser(db, t)),
    });
  });

  adminRouter.post('/academic-years', (req, res) => {
    const label = String(req.body?.label || '').trim();
    const startDate = String(req.body?.start_date || '').trim();
    const endDate = String(req.body?.end_date || '').trim();
    if (!label || !startDate || !endDate) {
      return validationError(res, { label: ['Label, start date, and end date are required.'] });
    }
    const db = getDb();
    const item = {
      id: nextId(db),
      label,
      start_date: startDate,
      end_date: endDate,
      is_active: false,
    };
    db.academic_years.push(item);
    saveDb(db);
    return res.status(201).json(item);
  });

  adminRouter.post('/academic-years/:id/activate', (req, res) => {
    const yearId = Number(req.params.id);
    const db = getDb();
    if (!db.academic_years.some((y) => y.id === yearId)) {
      return res.status(404).json({ message: 'Academic year not found.' });
    }
    db.academic_years = db.academic_years.map((y) => ({
      ...y,
      is_active: y.id === yearId,
    }));
    saveDb(db);
    return res.json(db.academic_years);
  });

  adminRouter.post('/classes', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const ageGroup = String(req.body?.age_group || '').trim();
    if (!name || !ageGroup) {
      return validationError(res, { name: ['Class name and age group are required.'] });
    }
    const db = getDb();
    const item = {
      id: nextId(db),
      name,
      age_group: ageGroup,
      order: db.school_classes.length + 1,
    };
    db.school_classes.push(item);
    saveDb(db);
    return res.status(201).json(item);
  });

  adminRouter.patch('/classes/:id', (req, res) => {
    const classId = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const ageGroup = String(req.body?.age_group || '').trim();
    if (!name || !ageGroup) {
      return validationError(res, { name: ['Class name and age group are required.'] });
    }
    const db = getDb();
    const cls = db.school_classes.find((c) => c.id === classId);
    if (!cls) return res.status(404).json({ message: 'Class not found.' });
    cls.name = name;
    cls.age_group = ageGroup;
    saveDb(db);
    return res.json(cls);
  });

  adminRouter.delete('/classes/:id', (req, res) => {
    const classId = Number(req.params.id);
    const db = getDb();
    const idx = db.school_classes.findIndex((c) => c.id === classId);
    if (idx === -1) return res.status(404).json({ message: 'Class not found.' });
    const sectionIds = db.sections.filter((s) => s.class_id === classId).map((s) => s.id);
    const hasStudents = db.students.some((st) => sectionIds.includes(st.section_id));
    if (hasStudents) {
      return validationError(res, {
        class: ['Cannot delete a class that still has enrolled students.'],
      });
    }
    db.sections = db.sections.filter((s) => s.class_id !== classId);
    db.school_classes.splice(idx, 1);
    saveDb(db);
    return res.json({ deleted: true });
  });

  adminRouter.post('/sections', (req, res) => {
    const classId = Number(req.body?.class_id);
    const name = String(req.body?.name || '').trim();
    const roomNumber = String(req.body?.room_number || '').trim();
    if (!classId || !name || !roomNumber) {
      return validationError(res, { name: ['Class, section name, and room number are required.'] });
    }
    const db = getDb();
    const item = {
      id: nextId(db),
      class_id: classId,
      name,
      room_number: roomNumber,
      class_teacher_id: null,
    };
    db.sections.push(item);
    saveDb(db);
    return res.status(201).json(item);
  });

  adminRouter.patch('/sections/:id', (req, res) => {
    const sectionId = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const roomNumber = String(req.body?.room_number || '').trim();
    if (!name || !roomNumber) {
      return validationError(res, { name: ['Section name and room number are required.'] });
    }
    const db = getDb();
    const section = db.sections.find((s) => s.id === sectionId);
    if (!section) return res.status(404).json({ message: 'Section not found.' });
    section.name = name;
    section.room_number = roomNumber;
    saveDb(db);
    return res.json(section);
  });

  adminRouter.delete('/sections/:id', (req, res) => {
    const sectionId = Number(req.params.id);
    const db = getDb();
    const idx = db.sections.findIndex((s) => s.id === sectionId);
    if (idx === -1) return res.status(404).json({ message: 'Section not found.' });
    if (db.students.some((st) => st.section_id === sectionId)) {
      return validationError(res, {
        section: ['Cannot delete a section that still has enrolled students.'],
      });
    }
    db.sections.splice(idx, 1);
    saveDb(db);
    return res.json({ deleted: true });
  });

  adminRouter.put('/sections/:id/class-teacher', (req, res) => {
    const sectionId = Number(req.params.id);
    const rawTeacher = req.body?.teacher_id;
    const teacherId = rawTeacher === null || rawTeacher === undefined || rawTeacher === '' ? null : Number(rawTeacher);

    const db = getDb();
    const section = db.sections.find((s) => s.id === sectionId);
    if (!section) return res.status(404).json({ message: 'Section not found.' });

    if (teacherId !== null) {
      const teacher = db.users.find((u) => u.id === teacherId && u.role === 'teacher');
      if (!teacher) return validationError(res, { teacher_id: ['Invalid teacher selected.'] });
    }

    section.class_teacher_id = teacherId;
    saveDb(db);
    return res.json(section);
  });

  adminRouter.post('/subjects', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim().toUpperCase();
    const rawTeacher = req.body?.teacher_id ?? req.body?.teacherId;
    const teacherId =
      rawTeacher === null || rawTeacher === undefined || rawTeacher === ''
        ? null
        : Number(rawTeacher);

    if (!name || !code) {
      return validationError(res, { name: ['Subject name and code are required.'] });
    }
    const db = getDb();
    if (db.subjects.some((s) => s.code.toLowerCase() === code.toLowerCase())) {
      return validationError(res, { code: ['A subject with this code already exists.'] });
    }
    if (teacherId !== null) {
      const teacher = db.users.find((u) => u.id === teacherId && u.role === 'teacher');
      if (!teacher) {
        return validationError(res, { teacher_id: ['Select a valid teacher account.'] });
      }
      teacher.subject_specialty = name;
    }
    const item = { id: nextId(db), name, code };
    db.subjects.push(item);
    saveDb(db);
    return res.status(201).json(item);
  });

  adminRouter.put('/subjects/:id', (req, res) => {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim().toUpperCase();
    const hasTeacherField = 'teacher_id' in (req.body || {}) || 'teacherId' in (req.body || {});
    const rawTeacher = req.body?.teacher_id ?? req.body?.teacherId;
    const teacherId =
      rawTeacher === null || rawTeacher === undefined || rawTeacher === ''
        ? null
        : Number(rawTeacher);

    if (!name || !code) {
      return validationError(res, { name: ['Subject name and code are required.'] });
    }
    const db = getDb();
    const subject = db.subjects.find((s) => s.id === id);
    if (!subject) return res.status(404).json({ message: 'Subject not found.' });
    if (db.subjects.some((s) => s.id !== id && s.code.toLowerCase() === code.toLowerCase())) {
      return validationError(res, { code: ['Another subject already uses this code.'] });
    }

    const oldName = subject.name;
    subject.name = name;
    subject.code = code;

    if (hasTeacherField) {
      for (const u of db.users) {
        if (
          u.role === 'teacher' &&
          (u.subject_specialty || '').trim().toLowerCase() === oldName.trim().toLowerCase()
        ) {
          u.subject_specialty = null;
        }
      }
      if (teacherId !== null) {
        const teacher = db.users.find((u) => u.id === teacherId && u.role === 'teacher');
        if (!teacher) {
          return validationError(res, { teacher_id: ['Select a valid teacher account.'] });
        }
        teacher.subject_specialty = name;
      }
    } else if (oldName !== name) {
      for (const u of db.users) {
        if (
          u.role === 'teacher' &&
          (u.subject_specialty || '').trim().toLowerCase() === oldName.trim().toLowerCase()
        ) {
          u.subject_specialty = name;
        }
      }
    }

    saveDb(db);
    return res.json(subject);
  });

  adminRouter.delete('/subjects/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    if (!db.subjects.some((s) => s.id === id)) {
      return res.status(404).json({ message: 'Subject not found.' });
    }
    db.subjects = db.subjects.filter((s) => s.id !== id);
    db.subject_assignments = db.subject_assignments.filter((a) => a.subject_id !== id);
    saveDb(db);
    return res.json({ message: 'Subject deleted.' });
  });

  adminRouter.put('/assignments/subject', (req, res) => {
    const sectionId = Number(req.body?.section_id);
    const subjectId = Number(req.body?.subject_id);
    const rawTeacher = req.body?.teacher_id;
    const teacherId = rawTeacher === null || rawTeacher === undefined || rawTeacher === '' ? null : Number(rawTeacher);

    const db = getDb();
    const existing = db.subject_assignments.find(
      (a) => a.section_id === sectionId && a.subject_id === subjectId
    );
    if (existing) {
      existing.teacher_id = teacherId;
      saveDb(db);
      return res.json(existing);
    }
    const created = {
      id: nextId(db),
      section_id: sectionId,
      subject_id: subjectId,
      teacher_id: teacherId,
    };
    db.subject_assignments.push(created);
    saveDb(db);
    return res.json(created);
  });

  adminRouter.get('/people', (_req, res) => {
    const db = getDb();
    return res.json({
      teachers: db.users.filter((u) => u.role === 'teacher').map((u) => formatUser(db, u)),
      parents: db.users.filter((u) => u.role === 'parent').map((u) => formatUser(db, u)),
      students: db.students,
      classes: db.school_classes,
      sections: db.sections,
      subjects: db.subjects,
    });
  });

  adminRouter.post('/teachers', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');
    const subjectSpecialty = String(req.body?.subject_specialty || '').trim();

    if (!name) {
      return validationError(res, { name: ['Teacher full name is required.'] });
    }
    const username = rawUsername || email.split('@')[0].replace(/[^a-z0-9._@-]/g, '');
    if (!/^[a-z0-9._@-]{3,32}$/.test(username)) {
      return validationError(res, {
        username: ['Username must be 3-32 characters (letters, numbers, ., _, -, @).'],
      });
    }
    if (!email || !email.includes('@')) {
      return validationError(res, { email: ['A valid school email is required.'] });
    }
    if (!phone || phone.length < 7) {
      return validationError(res, { phone: ['A valid phone number is required.'] });
    }
    if (password.length < 6) {
      return validationError(res, {
        password: ['Login password must be at least 6 characters.'],
      });
    }

    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return validationError(res, {
        email: ['A staff or parent account with this email already exists.'],
      });
    }
    if (db.users.some((u) => u.username.toLowerCase() === username)) {
      return validationError(res, {
        username: ['This login username is already taken. Choose another.'],
      });
    }

    const teacher: ServerUser = {
      id: nextId(db),
      name,
      username,
      email,
      phone,
      role: 'teacher',
      is_active: true,
      subject_specialty: subjectSpecialty || 'General Early Childhood',
      password_hash: hashPassword(password),
      created_at: todayISO(),
    };
    db.users.push(teacher);
    saveDb(db);
    return res.status(201).json(formatUser(db, teacher));
  });

  adminRouter.patch('/teachers/:id/toggle-status', (req, res) => {
    const teacherId = Number(req.params.id);
    const db = getDb();
    const teacher = db.users.find((u) => u.id === teacherId && u.role === 'teacher');
    if (!teacher) return res.status(404).json({ message: 'Teacher not found.' });
    teacher.is_active = !teacher.is_active;
    saveDb(db);
    return res.json(formatUser(db, teacher));
  });

  adminRouter.patch('/teachers/:id', (req, res) => {
    const teacherId = Number(req.params.id);
    const db = getDb();
    const teacher = db.users.find((u) => u.id === teacherId && u.role === 'teacher');
    if (!teacher) return res.status(404).json({ message: 'Teacher not found.' });
    const name = String(req.body?.name ?? teacher.name).trim();
    const email = String(req.body?.email ?? teacher.email).trim();
    const phone = String(req.body?.phone ?? teacher.phone).trim();
    const specialty = req.body?.subject_specialty !== undefined
      ? String(req.body.subject_specialty || '').trim() || null
      : teacher.subject_specialty;
    const password = String(req.body?.password || '').trim();
    if (!name || !email || !phone) {
      return validationError(res, { name: ['Name, email, and phone are required.'] });
    }
    if (password && password.length < 6) {
      return validationError(res, { password: ['Password must be at least 6 characters.'] });
    }
    teacher.name = name;
    teacher.email = email;
    teacher.phone = phone;
    teacher.subject_specialty = specialty;
    if (password) {
      teacher.password_hash = hashPassword(password);
    }
    saveDb(db);
    return res.json(formatUser(db, teacher));
  });

  adminRouter.delete('/teachers/:id', (req, res) => {
    const teacherId = Number(req.params.id);
    const db = getDb();
    const idx = db.users.findIndex((u) => u.id === teacherId && u.role === 'teacher');
    if (idx === -1) return res.status(404).json({ message: 'Teacher not found.' });
    db.sections.forEach((s) => {
      if (s.class_teacher_id === teacherId) s.class_teacher_id = null;
    });
    db.users.splice(idx, 1);
    saveDb(db);
    return res.json({ deleted: true });
  });

  adminRouter.patch('/students/:id', (req, res) => {
    const studentId = Number(req.params.id);
    const db = getDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student) return res.status(404).json({ message: 'Student not found.' });
    const name = String(req.body?.name ?? student.name).trim();
    const rollNo = String(req.body?.roll_no ?? student.roll_no).trim().toUpperCase();
    const sectionId = Number(req.body?.section_id ?? student.section_id);
    const guardianName = String(req.body?.guardian_name ?? student.guardian_name).trim();
    const guardianPhone = String(req.body?.guardian_phone ?? student.guardian_phone).trim();
    if (!name || !rollNo || !sectionId || !guardianName || !guardianPhone) {
      return validationError(res, { name: ['All student fields are required.'] });
    }
    student.name = name;
    student.roll_no = rollNo;
    student.section_id = sectionId;
    student.guardian_name = guardianName;
    student.guardian_phone = guardianPhone;
    saveDb(db);
    return res.json(student);
  });

  adminRouter.delete('/students/:id', (req, res) => {
    const studentId = Number(req.params.id);
    const db = getDb();
    const idx = db.students.findIndex((s) => s.id === studentId);
    if (idx === -1) return res.status(404).json({ message: 'Student not found.' });
    db.students.splice(idx, 1);
    saveDb(db);
    return res.json({ deleted: true });
  });

  adminRouter.patch('/parents/:id', (req, res) => {
    const parentId = Number(req.params.id);
    const db = getDb();
    const parent = db.users.find((u) => u.id === parentId && u.role === 'parent');
    if (!parent) return res.status(404).json({ message: 'Parent not found.' });
    const name = String(req.body?.name ?? parent.name).trim();
    const email = String(req.body?.email ?? parent.email).trim();
    const phone = String(req.body?.phone ?? parent.phone).trim();
    const password = String(req.body?.password || '').trim();
    if (!name || !email || !phone) {
      return validationError(res, { name: ['Name, email, and phone are required.'] });
    }
    if (password && password.length < 6) {
      return validationError(res, { password: ['Password must be at least 6 characters.'] });
    }
    parent.name = name;
    parent.email = email;
    parent.phone = phone;
    if (password) {
      parent.password_hash = hashPassword(password);
    }
    saveDb(db);
    return res.json(formatUser(db, parent));
  });

  adminRouter.delete('/parents/:id', (req, res) => {
    const parentId = Number(req.params.id);
    const db = getDb();
    const idx = db.users.findIndex((u) => u.id === parentId && u.role === 'parent');
    if (idx === -1) return res.status(404).json({ message: 'Parent not found.' });
    db.students.forEach((s) => {
      s.parent_ids = s.parent_ids.filter((id) => id !== parentId);
    });
    db.users.splice(idx, 1);
    saveDb(db);
    return res.json({ deleted: true });
  });

  adminRouter.post('/students', (req, res) => {
    const rollNo = String(req.body?.roll_no || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const sectionId = Number(req.body?.section_id);
    const guardianName = String(req.body?.guardian_name || '').trim();
    const guardianPhone = String(req.body?.guardian_phone || '').trim();
    const parentId = req.body?.parent_id ? Number(req.body.parent_id) : null;

    if (!rollNo || !name || !sectionId || !guardianName || !guardianPhone) {
      return validationError(res, { roll_no: ['All required student fields must be filled.'] });
    }

    const db = getDb();
    if (db.students.some((s) => s.roll_no.toLowerCase() === rollNo.toLowerCase())) {
      return validationError(res, {
        roll_no: ['Another student already uses this roll number.'],
      });
    }

    const student = {
      id: nextId(db),
      roll_no: rollNo,
      name,
      section_id: sectionId,
      parent_ids: parentId ? [parentId] : [],
      guardian_name: guardianName,
      guardian_phone: guardianPhone,
      admission_date: todayISO(),
      is_active: true,
    };
    db.students.push(student);
    saveDb(db);
    return res.status(201).json(student);
  });

  adminRouter.post('/students/bulk-import', (req, res) => {
    const rows = Array.isArray(req.body?.students) ? req.body.students : [];
    if (rows.length === 0) {
      return validationError(res, { students: ['Provide at least one student row to import.'] });
    }
    const db = getDb();
    let importedCount = 0;
    let skippedDuplicates = 0;

    for (const row of rows) {
      const rollNo = String(row.roll_no || '').trim().toUpperCase();
      if (!rollNo || db.students.some((s) => s.roll_no.toLowerCase() === rollNo.toLowerCase())) {
        skippedDuplicates += 1;
        continue;
      }
      db.students.push({
        id: nextId(db),
        roll_no: rollNo,
        name: String(row.name || '').trim(),
        section_id: Number(row.section_id),
        parent_ids: [],
        guardian_name: String(row.guardian_name || '').trim(),
        guardian_phone: String(row.guardian_phone || '').trim(),
        admission_date: todayISO(),
        is_active: true,
      });
      importedCount += 1;
    }

    saveDb(db);
    return res.json({ imported_count: importedCount, skipped_duplicates: skippedDuplicates });
  });

  adminRouter.post('/parents', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');
    const childIds = Array.isArray(req.body?.child_ids) ? req.body.child_ids.map(Number) : [];

    if (!name) {
      return validationError(res, { name: ['Parent full name is required.'] });
    }
    const username = rawUsername || email.split('@')[0].replace(/[^a-z0-9._@-]/g, '');
    if (!/^[a-z0-9._@-]{3,32}$/.test(username)) {
      return validationError(res, {
        username: ['Username must be 3-32 characters (letters, numbers, ., _, -, @).'],
      });
    }
    if (!email || !email.includes('@')) {
      return validationError(res, { email: ['A valid parent email is required.'] });
    }
    if (!phone || phone.length < 7) {
      return validationError(res, { phone: ['A valid phone number is required.'] });
    }
    if (password.length < 6) {
      return validationError(res, {
        password: ['Login password must be at least 6 characters.'],
      });
    }

    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return validationError(res, { email: ['A user with this email already exists.'] });
    }
    if (db.users.some((u) => u.username.toLowerCase() === username)) {
      return validationError(res, {
        username: ['This login username is already taken. Choose another.'],
      });
    }

    const parent: ServerUser = {
      id: nextId(db),
      name,
      username,
      email,
      phone,
      role: 'parent',
      is_active: true,
      password_hash: hashPassword(password),
      created_at: todayISO(),
    };
    db.users.push(parent);

    for (const st of db.students) {
      if (childIds.includes(st.id) && !st.parent_ids.includes(parent.id)) {
        st.parent_ids.push(parent.id);
      }
    }
    saveDb(db);
    return res.status(201).json(formatUser(db, parent));
  });

  adminRouter.put('/parents/:id/children', (req, res) => {
    const parentId = Number(req.params.id);
    const childIds = Array.isArray(req.body?.child_ids) ? req.body.child_ids.map(Number) : [];
    const db = getDb();
    const parent = db.users.find((u) => u.id === parentId && u.role === 'parent');
    if (!parent) return res.status(404).json({ message: 'Parent not found.' });

    for (const st of db.students) {
      if (childIds.includes(st.id)) {
        if (!st.parent_ids.includes(parentId)) st.parent_ids.push(parentId);
      } else {
        st.parent_ids = st.parent_ids.filter((id) => id !== parentId);
      }
    }
    saveDb(db);
    return res.json(formatUser(db, parent));
  });

  adminRouter.get('/announcements', (_req, res) => {
    const db = getDb();
    return res.json({
      announcements: [...db.announcements].sort((a, b) =>
        a.circular_date.localeCompare(b.circular_date) ||
        b.published_at.localeCompare(a.published_at)
      ),
      classes: db.school_classes,
      sections: db.sections,
    });
  });

  adminRouter.get('/push-status', (_req, res) => {
    const db = getDb();
    return res.json(getFirebasePushDiagnostics(db));
  });

  adminRouter.post('/announcements', upload.single('attachment'), async (req: AuthenticatedRequest, res) => {
    const title = String(req.body?.title || '').trim();
    const body = String(req.body?.body || '').trim();
    const audience = String(req.body?.audience || 'all');
    const priority = String(req.body?.priority || 'normal');
    const targetSectionId = req.body?.target_section_id ? Number(req.body.target_section_id) : null;
    const rawCircularDate = String(
      req.body?.circular_date || req.body?.scheduled_for || todayISO()
    )
      .trim()
      .slice(0, 10);

    if (title.length < 4) {
      return validationError(res, { title: ['Circular title must be at least 4 characters.'] });
    }
    if (body.length < 10) {
      return validationError(res, { body: ['Circular message body is too short.'] });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawCircularDate)) {
      return validationError(res, { circularDate: ['Provide a valid YYYY-MM-DD circular date.'] });
    }
    if (rawCircularDate < todayISO()) {
      return validationError(res, {
        circularDate: ['Circular date cannot be in the past; past circulars are auto-deleted.'],
      });
    }

    const db = getDb();
    const targetCount =
      audience === 'teachers'
        ? db.users.filter((u) => u.role === 'teacher').length
        : audience === 'parents'
          ? db.users.filter((u) => u.role === 'parent').length
          : audience === 'section' && targetSectionId
            ? db.students.filter((s) => s.section_id === targetSectionId).length
            : db.users.length;

    const file = req.file;
    const item = {
      id: nextId(db),
      title,
      body,
      audience: (['all', 'teachers', 'parents', 'section'].includes(audience)
        ? audience
        : 'all') as 'all' | 'teachers' | 'parents' | 'section',
      target_section_id: audience === 'section' ? targetSectionId : null,
      priority: (priority === 'urgent' ? 'urgent' : 'normal') as 'normal' | 'urgent',
      attachment_name: file ? path.basename(file.originalname) : null,
      attachment_url: file ? `/uploads/${file.filename}` : null,
      circular_date: rawCircularDate,
      published_at: new Date().toISOString(),
      scheduled_for: rawCircularDate,
      created_by: req.authUser!.id,
      read_by_user_ids: [req.authUser!.id],
      target_count: Math.max(targetCount, 1),
    };
    db.announcements.unshift(item);
    saveDb(db);

    let pushDelivery: PushDeliveryResult | null = null;
    if (item.audience === 'all' || item.audience === 'parents' || item.audience === 'section') {
      const targetParentIds =
        item.audience === 'section' && item.target_section_id
          ? Array.from(
              new Set(
                db.students
                  .filter((s) => s.is_active && s.section_id === item.target_section_id)
                  .flatMap((s) => s.parent_ids)
              )
            )
          : db.users.filter((u) => u.role === 'parent' && u.is_active).map((u) => u.id);

      pushDelivery = await sendPushToUsers(
        db,
        targetParentIds,
        item.priority === 'urgent' ? `Urgent Circular: ${item.title}` : `School Circular: ${item.title}`,
        item.body.slice(0, 140),
        {
          type: 'circular',
          announcement_id: String(item.id),
          audience: item.audience,
          priority: item.priority,
          circular_date: item.circular_date,
        }
      );
    }

    return res.status(201).json({
      ...item,
      push_delivery: pushDelivery,
    });
  });

  adminRouter.delete('/announcements/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const idx = db.announcements.findIndex((a) => a.id === id);
    if (idx === -1) {
      return res.status(404).json({ message: 'Circular not found.' });
    }
    const [removed] = db.announcements.splice(idx, 1);
    removeAttachmentFileIfLocal(removed.attachment_url);
    saveDb(db);
    return res.json({ deleted_id: id, message: 'Circular deleted.' });
  });

  adminRouter.get('/reports/attendance', (req, res) => {
    const startDate = String(req.query.start_date || offsetDaysISO(-30));
    const endDate = String(req.query.end_date || todayISO());
    const classId = req.query.class_id ? Number(req.query.class_id) : null;
    const sectionId = req.query.section_id ? Number(req.query.section_id) : null;
    const search = String(req.query.search || '').trim().toLowerCase();

    const db = getDb();
    let students = db.students.filter((s) => s.is_active);

    if (sectionId) {
      students = students.filter((s) => s.section_id === sectionId);
    } else if (classId) {
      const classSections = db.sections.filter((sec) => sec.class_id === classId).map((s) => s.id);
      students = students.filter((s) => classSections.includes(s.section_id));
    }

    if (search) {
      students = students.filter(
        (s) => s.name.toLowerCase().includes(search) || s.roll_no.toLowerCase().includes(search)
      );
    }

    const rows = students.map((student) => {
      const sec = db.sections.find((s) => s.id === student.section_id);
      const cls = db.school_classes.find((c) => c.id === sec?.class_id);
      const records = db.attendance_records.filter(
        (r) => r.student_id === student.id && r.date >= startDate && r.date <= endDate
      );
      const presentDays = records.filter((r) => r.status === 'present').length;
      const lateDays = records.filter((r) => r.status === 'late').length;
      const absentDays = records.filter((r) => r.status === 'absent').length;
      const excusedDays = records.filter((r) => r.status === 'excused').length;
      const totalDays = records.length;
      const attendancePct =
        totalDays > 0 ? Math.round(((presentDays + lateDays) / totalDays) * 100) : 100;

      return {
        student_id: student.id,
        roll_no: student.roll_no,
        student_name: student.name,
        class_name: cls?.name || '-',
        section_name: sec?.name || '-',
        total_days: totalDays,
        present_days: presentDays,
        late_days: lateDays,
        absent_days: absentDays,
        excused_days: excusedDays,
        attendance_pct: attendancePct,
      };
    });

    return res.json({
      rows,
      classes: db.school_classes,
      sections: db.sections,
    });
  });

  // ========================
  // ADMIN CLASS PERIODS & TIME FIXING
  // ========================
  adminRouter.get('/class-periods', (req, res) => {
    const db = getDb();
    const dateFilter = req.query.date ? String(req.query.date).trim() : todayISO();
    const sectionFilter = req.query.section_id ? Number(req.query.section_id) : null;

    let periods = db.class_periods;
    const dateCounts: Record<string, number> = {};
    for (const p of db.class_periods) {
      if (sectionFilter && p.section_id !== sectionFilter) continue;
      dateCounts[p.schedule_date] = (dateCounts[p.schedule_date] || 0) + 1;
    }

    if (dateFilter && dateFilter !== 'all') {
      periods = periods.filter((p) => p.schedule_date === dateFilter);
    }
    if (sectionFilter) {
      periods = periods.filter((p) => p.section_id === sectionFilter);
    }

    const filteredPeriods = [...periods];
    const targetPeriodIds = new Set(filteredPeriods.map((p) => p.id));
    const recordsByPeriodId = new Map<number, ServerPeriodAttendanceRecord[]>();
    for (const rec of db.period_attendance_records) {
      if (!targetPeriodIds.has(rec.class_period_id)) continue;
      const list = recordsByPeriodId.get(rec.class_period_id) || [];
      list.push(rec);
      recordsByPeriodId.set(rec.class_period_id, list);
    }

    const sorted = filteredPeriods
      .sort(
        (a, b) =>
          a.schedule_date.localeCompare(b.schedule_date) ||
          a.section_id - b.section_id ||
          a.period_number - b.period_number ||
          a.start_time.localeCompare(b.start_time)
      )
      .map((p) => enrichClassPeriod(db, p, recordsByPeriodId.get(p.id) || []));

    return res.json({
      periods: sorted,
      date_counts: dateCounts,
      classes: [...db.school_classes].sort((a, b) => a.order - b.order),
      sections: db.sections,
      subjects: db.subjects,
      subject_assignments: db.subject_assignments,
      teachers: db.users
        .filter((u) => u.role === 'teacher' && u.is_active)
        .map((t) => formatUser(db, t)),
    });
  });

  adminRouter.post('/class-periods', (req: AuthenticatedRequest, res) => {
    const rawDates = Array.isArray(req.body?.schedule_dates ?? req.body?.scheduleDates)
      ? (req.body.schedule_dates ?? req.body.scheduleDates).map((d: unknown) =>
          String(d || '').trim().slice(0, 10)
        )
      : [];
    const isMultiDate = rawDates.length > 0;
    const singleDate = String(req.body?.schedule_date ?? req.body?.scheduleDate ?? todayISO())
      .trim()
      .slice(0, 10);
    const targetDates: string[] = isMultiDate
      ? Array.from(new Set<string>(rawDates))
      : [singleDate];

    const sectionId = Number(req.body?.section_id ?? req.body?.sectionId);
    const subjectId = Number(req.body?.subject_id ?? req.body?.subjectId);
    const teacherId = Number(req.body?.teacher_id ?? req.body?.teacherId);
    const periodNumber = Number(req.body?.period_number ?? req.body?.periodNumber);
    const title = String(req.body?.title || '').trim();
    const startTime = String(req.body?.start_time ?? req.body?.startTime ?? '').trim();
    const endTime = String(req.body?.end_time ?? req.body?.endTime ?? '').trim();
    const announcementNote = String(
      req.body?.announcement_note ?? req.body?.announcementNote ?? ''
    ).trim();

    if (targetDates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) {
      return validationError(res, { schedule_date: ['Provide valid YYYY-MM-DD schedule date(s).'] });
    }
    if (!Number.isInteger(periodNumber) || periodNumber < 1 || periodNumber > 7) {
      return validationError(res, {
        period_number: ['Period number must be between 1 and 7 per day.'],
      });
    }
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      return validationError(res, {
        start_time: ['Start time and end time must use HH:MM format.'],
      });
    }
    if (parseMinutes(endTime) <= parseMinutes(startTime)) {
      return validationError(res, {
        end_time: ['End time must be after the start time.'],
      });
    }

    const db = getDb();
    const section = db.sections.find((s) => s.id === sectionId);
    if (!section) {
      return validationError(res, { section_id: ['Select a valid class section.'] });
    }
    const subject = db.subjects.find((s) => s.id === subjectId);
    if (!subject) {
      return validationError(res, { subject_id: ['Select a valid subject.'] });
    }
    const teacher = db.users.find((u) => u.id === teacherId && u.role === 'teacher' && u.is_active);
    if (!teacher) {
      return validationError(res, { teacher_id: ['Select an active teacher.'] });
    }

    if (!isMultiDate) {
      const duplicate = db.class_periods.find(
        (p) =>
          p.schedule_date === targetDates[0] &&
          p.section_id === sectionId &&
          p.period_number === periodNumber
      );
      if (duplicate) {
        return validationError(res, {
          period_number: [
            `Period ${periodNumber} is already scheduled for this section on ${targetDates[0]}.`,
          ],
        });
      }
    }

    const createdList: ReturnType<typeof enrichClassPeriod>[] = [];
    let skippedCount = 0;

    for (const scheduleDate of targetDates) {
      const duplicate = db.class_periods.some(
        (p) =>
          p.schedule_date === scheduleDate &&
          p.section_id === sectionId &&
          p.period_number === periodNumber
      );
      if (duplicate) {
        skippedCount += 1;
        continue;
      }

      const created: ServerClassPeriod = {
        id: nextId(db),
        schedule_date: scheduleDate,
        section_id: sectionId,
        subject_id: subjectId,
        teacher_id: teacherId,
        period_number: periodNumber,
        title: title || `Period ${periodNumber} · ${subject.name}`,
        start_time: startTime,
        end_time: endTime,
        announcement_note:
          announcementNote || `Period ${periodNumber} ${subject.name} attendance & session update.`,
        created_by: req.authUser!.id,
        created_at: new Date().toISOString(),
        read_by_teacher_ids: [],
      };
      db.class_periods.push(created);
      createdList.push(enrichClassPeriod(db, created));
    }

    saveDb(db);
    if (!isMultiDate) {
      return res.status(201).json(createdList[0]);
    }
    return res.status(201).json({
      created_count: createdList.length,
      skipped_count: skippedCount,
      periods: createdList,
    });
  });

  adminRouter.post('/class-periods/generate-day', (req: AuthenticatedRequest, res) => {
    const rawDates = Array.isArray(req.body?.schedule_dates ?? req.body?.scheduleDates)
      ? (req.body.schedule_dates ?? req.body.scheduleDates).map((d: unknown) =>
          String(d || '').trim().slice(0, 10)
        )
      : [];
    const singleDate = String(req.body?.schedule_date ?? req.body?.scheduleDate ?? todayISO())
      .trim()
      .slice(0, 10);
    const targetDates: string[] =
      rawDates.length > 0 ? Array.from(new Set<string>(rawDates)) : [singleDate];

    const sectionId = Number(req.body?.section_id ?? req.body?.sectionId);
    const periodCount = Number(req.body?.period_count ?? req.body?.periodCount ?? 6);
    const firstStartTime = String(
      req.body?.first_start_time ?? req.body?.firstStartTime ?? '09:00'
    ).trim();
    const durationMinutes = Number(
      req.body?.duration_minutes ?? req.body?.durationMinutes ?? 45
    );
    const gapMinutes = Number(req.body?.gap_minutes ?? req.body?.gapMinutes ?? 5);

    if (targetDates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) {
      return validationError(res, { schedule_date: ['Provide valid YYYY-MM-DD schedule date(s).'] });
    }
    if (periodCount !== 6 && periodCount !== 7) {
      return validationError(res, { period_count: ['Choose either 6 or 7 class periods per day.'] });
    }
    if (!/^\d{2}:\d{2}$/.test(firstStartTime)) {
      return validationError(res, { first_start_time: ['Start time must use HH:MM format.'] });
    }

    const db = getDb();
    const section = db.sections.find((s) => s.id === sectionId);
    if (!section) {
      return validationError(res, { section_id: ['Select a valid class section.'] });
    }

    const activeTeachers = db.users.filter((u) => u.role === 'teacher' && u.is_active);
    const sectionAssignments = db.subject_assignments.filter((a) => a.section_id === sectionId);
    const fallbackTeacherId = section.class_teacher_id || activeTeachers[0]?.id || 0;
    const subjects = db.subjects;

    if (!fallbackTeacherId || subjects.length === 0) {
      return validationError(res, {
        section_id: ['Ensure at least one active teacher and subject exist before generating periods.'],
      });
    }

    const formatHHMM = (mins: number) => {
      const clamped = Math.min(mins, 23 * 60 + 55);
      const h = Math.floor(clamped / 60);
      const m = clamped % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };

    const createdList: ReturnType<typeof enrichClassPeriod>[] = [];
    let skippedCount = 0;

    for (const scheduleDate of targetDates) {
      let cursor = parseMinutes(firstStartTime);

      for (let num = 1; num <= periodCount; num++) {
        const startTime = formatHHMM(cursor);
        const dur = Math.max(20, Math.min(90, durationMinutes));
        const endTime = formatHHMM(cursor + dur);
        cursor += dur + (num === 3 ? Math.max(15, gapMinutes) : gapMinutes);

        const exists = db.class_periods.some(
          (p) =>
            p.schedule_date === scheduleDate &&
            p.section_id === sectionId &&
            p.period_number === num
        );
        if (exists) {
          skippedCount += 1;
          continue;
        }

        const subject = subjects[(num - 1) % subjects.length];
        const mappedAssignment = sectionAssignments.find((a) => a.subject_id === subject.id);
        const teacherId = mappedAssignment?.teacher_id || fallbackTeacherId;

        const period: ServerClassPeriod = {
          id: nextId(db),
          schedule_date: scheduleDate,
          section_id: sectionId,
          subject_id: subject.id,
          teacher_id: teacherId,
          period_number: num,
          title: `Period ${num} · ${subject.name}`,
          start_time: startTime,
          end_time: endTime,
          announcement_note: `Scheduled Period ${num} (${startTime}–${endTime}) for ${subject.name}. Please mark student attendance on time.`,
          created_by: req.authUser!.id,
          created_at: new Date().toISOString(),
          read_by_teacher_ids: [],
        };
        db.class_periods.push(period);
        createdList.push(enrichClassPeriod(db, period));
      }
    }

    saveDb(db);
    return res.status(201).json({
      created_count: createdList.length,
      skipped_count: skippedCount,
      dates_processed: targetDates.length,
      periods: createdList,
    });
  });

  adminRouter.post('/class-periods/copy-day', (req: AuthenticatedRequest, res) => {
    const sourceDate = String(req.body?.source_date ?? req.body?.sourceDate ?? '').trim().slice(0, 10);
    const sectionId = Number(req.body?.section_id ?? req.body?.sectionId);
    const rawTargets = Array.isArray(req.body?.target_dates ?? req.body?.targetDates)
      ? (req.body.target_dates ?? req.body.targetDates).map((d: unknown) =>
          String(d || '').trim().slice(0, 10)
        )
      : [];
    const targetDates = Array.from(new Set<string>(rawTargets)).filter(
      (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d !== sourceDate
    );

    if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) {
      return validationError(res, { source_date: ['Provide a valid source YYYY-MM-DD date.'] });
    }
    if (targetDates.length === 0) {
      return validationError(res, {
        target_dates: ['Select at least one target date different from the source date.'],
      });
    }

    const db = getDb();
    const sourcePeriods = db.class_periods.filter(
      (p) => p.schedule_date === sourceDate && p.section_id === sectionId
    );
    if (sourcePeriods.length === 0) {
      return validationError(res, {
        source_date: ['No periods found on the source date for this section to copy.'],
      });
    }

    const createdList: ReturnType<typeof enrichClassPeriod>[] = [];
    let skippedCount = 0;

    for (const targetDate of targetDates) {
      for (const src of sourcePeriods) {
        const exists = db.class_periods.some(
          (p) =>
            p.schedule_date === targetDate &&
            p.section_id === sectionId &&
            p.period_number === src.period_number
        );
        if (exists) {
          skippedCount += 1;
          continue;
        }
        const copied: ServerClassPeriod = {
          id: nextId(db),
          schedule_date: targetDate,
          section_id: sectionId,
          subject_id: src.subject_id,
          teacher_id: src.teacher_id,
          period_number: src.period_number,
          title: src.title,
          start_time: src.start_time,
          end_time: src.end_time,
          announcement_note: src.announcement_note,
          created_by: req.authUser!.id,
          created_at: new Date().toISOString(),
          read_by_teacher_ids: [],
        };
        db.class_periods.push(copied);
        createdList.push(enrichClassPeriod(db, copied));
      }
    }

    saveDb(db);
    return res.status(201).json({
      created_count: createdList.length,
      skipped_count: skippedCount,
      dates_processed: targetDates.length,
      periods: createdList,
    });
  });

  adminRouter.put('/class-periods/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const period = db.class_periods.find((p) => p.id === id);
    if (!period) return res.status(404).json({ message: 'Class period not found.' });

    const scheduleDate = req.body?.schedule_date ?? req.body?.scheduleDate ?? period.schedule_date;
    const sectionId = Number(req.body?.section_id ?? req.body?.sectionId ?? period.section_id);
    const subjectId = Number(req.body?.subject_id ?? req.body?.subjectId ?? period.subject_id);
    const teacherId = Number(req.body?.teacher_id ?? req.body?.teacherId ?? period.teacher_id);
    const periodNumber = Number(req.body?.period_number ?? req.body?.periodNumber ?? period.period_number);
    const title = String(req.body?.title ?? period.title).trim();
    const startTime = String(req.body?.start_time ?? req.body?.startTime ?? period.start_time).trim();
    const endTime = String(req.body?.end_time ?? req.body?.endTime ?? period.end_time).trim();
    const announcementNote = String(
      req.body?.announcement_note ?? req.body?.announcementNote ?? period.announcement_note
    ).trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(scheduleDate))) {
      return validationError(res, { schedule_date: ['Provide a valid YYYY-MM-DD schedule date.'] });
    }
    if (!Number.isInteger(periodNumber) || periodNumber < 1 || periodNumber > 7) {
      return validationError(res, { period_number: ['Period number must be between 1 and 7.'] });
    }
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      return validationError(res, { start_time: ['Start and end times must use HH:MM format.'] });
    }
    if (parseMinutes(endTime) <= parseMinutes(startTime)) {
      return validationError(res, { end_time: ['End time must be after start time.'] });
    }

    const conflict = db.class_periods.find(
      (p) =>
        p.id !== id &&
        p.schedule_date === String(scheduleDate) &&
        p.section_id === sectionId &&
        p.period_number === periodNumber
    );
    if (conflict) {
      return validationError(res, {
        period_number: [`Period ${periodNumber} already exists for this section on ${scheduleDate}.`],
      });
    }

    period.schedule_date = String(scheduleDate);
    period.section_id = sectionId;
    period.subject_id = subjectId;
    period.teacher_id = teacherId;
    period.period_number = periodNumber;
    period.title = title || period.title;
    period.start_time = startTime;
    period.end_time = endTime;
    period.announcement_note = announcementNote;

    saveDb(db);
    return res.json(enrichClassPeriod(db, period));
  });

  adminRouter.delete('/class-periods/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const idx = db.class_periods.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ message: 'Class period not found.' });
    db.class_periods.splice(idx, 1);
    db.period_attendance_records = db.period_attendance_records.filter(
      (r) => r.class_period_id !== id
    );
    saveDb(db);
    return res.json({ deleted_id: id, message: 'Class period deleted.' });
  });

  api.use('/admin', adminRouter);

  // ========================
  // TEACHER ROUTES (/api/v1/teacher/*)
  // ========================
  const teacherRouter = express.Router();
  teacherRouter.use(requireAuth, requireRole(['teacher']));

  teacherRouter.get('/dashboard', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const teacherId = req.authUser!.id;
    const today = todayISO();

    const mySections = db.sections.filter((s) => s.class_teacher_id === teacherId);
    const assigned_sections = mySections.map((sec) => {
      const cls = db.school_classes.find((c) => c.id === sec.class_id);
      const students = db.students.filter((st) => st.section_id === sec.id && st.is_active);
      const todayRecs = db.attendance_records.filter(
        (r) => r.section_id === sec.id && r.date === today
      );
      return {
        section_id: sec.id,
        class_name: cls?.name || 'Class',
        section_name: sec.name,
        room_number: sec.room_number,
        student_count: students.length,
        is_submitted_today: todayRecs.length > 0,
        today_stats: {
          present: todayRecs.filter((r) => r.status === 'present').length,
          absent: todayRecs.filter((r) => r.status === 'absent').length,
          late: todayRecs.filter((r) => r.status === 'late').length,
          excused: todayRecs.filter((r) => r.status === 'excused').length,
        },
      };
    });

    const mySectionIds = new Set(mySections.map((s) => s.id));
    const pending_leave_count = db.leave_requests.filter((lr) => {
      if (lr.status !== 'pending') return false;
      const st = db.students.find((s) => s.id === lr.student_id);
      return st ? mySectionIds.has(st.section_id) : false;
    }).length;

    const announcements = db.announcements
      .filter(
        (a) =>
          a.circular_date === today &&
          (a.audience === 'all' ||
            a.audience === 'teachers' ||
            (a.audience === 'section' && a.target_section_id && mySectionIds.has(a.target_section_id)))
      )
      .sort((a, b) => b.published_at.localeCompare(a.published_at));

    return res.json({
      assigned_sections,
      pending_leave_count,
      announcements,
    });
  });

  teacherRouter.get('/sections/:sectionId/attendance', (req: AuthenticatedRequest, res) => {
    const sectionId = Number(req.params.sectionId);
    const date = String(req.query.date || todayISO());
    const db = getDb();

    const section = db.sections.find((s) => s.id === sectionId);
    if (!section) return res.status(404).json({ message: 'Classroom section not found.' });
    if (section.class_teacher_id !== req.authUser!.id) {
      return res.status(403).json({ message: 'You are not assigned as class teacher for this section.' });
    }

    const classInfo = db.school_classes.find((c) => c.id === section.class_id);
    const students = db.students.filter((s) => s.section_id === section.id && s.is_active);
    const existing = db.attendance_records.filter(
      (r) => r.section_id === section.id && r.date === date
    );

    return res.json({
      section,
      class_info: classInfo,
      date,
      is_locked: isDateLockedByPolicy(date),
      is_already_submitted: existing.length > 0,
      students: students.map((student) => {
        const rec = existing.find((r) => r.student_id === student.id);
        const approvedLeave = db.leave_requests.find(
          (lr) =>
            lr.student_id === student.id &&
            lr.status === 'approved' &&
            isDateInRange(date, lr.start_date, lr.end_date)
        );
        return {
          student,
          existing_status: rec ? rec.status : approvedLeave ? 'excused' : null,
          existing_remark: rec?.remark || (approvedLeave ? approvedLeave.reason : ''),
          has_approved_leave: Boolean(approvedLeave),
          leave_reason: approvedLeave?.reason,
        };
      }),
    });
  });

  teacherRouter.post('/sections/:sectionId/attendance', async (req: AuthenticatedRequest, res) => {
    const sectionId = Number(req.params.sectionId);
    const date = String(req.body?.date || '');
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    const db = getDb();
    const section = db.sections.find((s) => s.id === sectionId);
    if (!section) return res.status(404).json({ message: 'Section not found.' });
    if (section.class_teacher_id !== req.authUser!.id) {
      return res.status(403).json({ message: 'You are not assigned as class teacher for this section.' });
    }
    if (!date || isDateLockedByPolicy(date)) {
      return res.status(422).json({
        message: 'Attendance cannot be marked for future dates or dates older than 7 days.',
      });
    }

    const sectionStudentIds = new Set(
      db.students.filter((s) => s.section_id === sectionId).map((s) => s.id)
    );
    const timestamp = new Date().toISOString();
    let savedCount = 0;

    for (const entry of entries) {
      const studentId = Number(entry.student_id ?? entry.studentId);
      const status = String(entry.status);
      if (!sectionStudentIds.has(studentId)) continue;
      if (!['present', 'absent', 'late', 'excused'].includes(status)) continue;

      const idx = db.attendance_records.findIndex(
        (r) => r.student_id === studentId && r.section_id === sectionId && r.date === date
      );
      const remark = entry.remark ? String(entry.remark).trim() : null;

      if (idx !== -1) {
        db.attendance_records[idx] = {
          ...db.attendance_records[idx],
          status: status as 'present' | 'absent' | 'late' | 'excused',
          remark: remark || null,
          marked_by: req.authUser!.id,
          updated_at: timestamp,
        };
      } else {
        db.attendance_records.push({
          id: nextId(db),
          student_id: studentId,
          section_id: sectionId,
          date,
          status: status as 'present' | 'absent' | 'late' | 'excused',
          remark: remark || null,
          marked_by: req.authUser!.id,
          updated_at: timestamp,
        });
      }
      savedCount += 1;
    }

    saveDb(db);

    const cls = db.school_classes.find((c) => c.id === section.class_id);
    const affectedParentIds = Array.from(
      new Set(
        db.students
          .filter(
            (s) =>
              s.section_id === sectionId &&
              entries.some((e: Record<string, unknown>) => Number(e.student_id ?? e.studentId) === s.id)
          )
          .flatMap((s) => s.parent_ids)
      )
    );
    let pushDelivery = null;
    if (affectedParentIds.length > 0) {
      pushDelivery = await sendPushToUsers(
        db,
        affectedParentIds,
        `VT Kindergarten · Daily Attendance (${cls?.name || 'Class'} ${section.name})`,
        `Attendance for ${date} has been updated.`,
        { type: 'daily_attendance', date }
      );
    }

    return res.json({ saved_count: savedCount, push_delivery: pushDelivery });
  });

  teacherRouter.get('/attendance-history', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const mySections = db.sections.filter((s) => s.class_teacher_id === req.authUser!.id);
    const requestedSectionId = req.query.section_id ? Number(req.query.section_id) : null;
    const year = Number(req.query.year || new Date().getFullYear());
    const month = Number(req.query.month || new Date().getMonth() + 1);

    const chosenId = requestedSectionId || mySections[0]?.id || 0;
    if (chosenId && !mySections.some((s) => s.id === chosenId)) {
      return res.status(403).json({ message: 'You do not have access to this section register.' });
    }

    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
    return res.json({
      sections: mySections.map((sec) => ({
        section: sec,
        class_info: db.school_classes.find((c) => c.id === sec.class_id),
      })),
      selected_section_id: chosenId,
      students: chosenId
        ? db.students.filter((s) => s.section_id === chosenId && s.is_active)
        : [],
      records: chosenId
        ? db.attendance_records.filter(
            (r) => r.section_id === chosenId && r.date.startsWith(monthPrefix)
          )
        : [],
    });
  });

  teacherRouter.get('/leave-requests', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const mySectionIds = new Set(
      db.sections.filter((s) => s.class_teacher_id === req.authUser!.id).map((s) => s.id)
    );

    const items = db.leave_requests
      .filter((lr) => {
        const st = db.students.find((s) => s.id === lr.student_id);
        return st ? mySectionIds.has(st.section_id) : false;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((leave) => {
        const st = db.students.find((s) => s.id === leave.student_id);
        const sec = db.sections.find((s) => s.id === st?.section_id);
        const cls = db.school_classes.find((c) => c.id === sec?.class_id);
        const parent = db.users.find((u) => u.id === leave.parent_id);
        return {
          leave,
          student_name: st?.name || 'Student',
          roll_no: st?.roll_no || '-',
          class_section_label: cls && sec ? `${cls.name} · Sec ${sec.name}` : '-',
          parent_name: parent?.name || st?.guardian_name || 'Parent',
        };
      });

    return res.json(items);
  });

  teacherRouter.patch('/leave-requests/:leaveId', (req: AuthenticatedRequest, res) => {
    const leaveId = Number(req.params.leaveId);
    const status = String(req.body?.status || '');
    if (status !== 'approved' && status !== 'rejected') {
      return validationError(res, { status: ['Status must be approved or rejected.'] });
    }

    const db = getDb();
    const leave = db.leave_requests.find((l) => l.id === leaveId);
    if (!leave) return res.status(404).json({ message: 'Leave request not found.' });

    const student = db.students.find((s) => s.id === leave.student_id);
    const section = db.sections.find((s) => s.id === student?.section_id);
    if (!section || section.class_teacher_id !== req.authUser!.id) {
      return res.status(403).json({
        message: 'You can only review leave requests for your assigned classrooms.',
      });
    }

    leave.status = status;
    leave.reviewed_by = req.authUser!.id;
    leave.reviewed_at = todayISO();
    saveDb(db);
    return res.json(leave);
  });

  // ========================
  // TEACHER CLASS PERIODS & NOTIFICATIONS
  // ========================
  teacherRouter.get('/class-periods', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const teacherId = req.authUser!.id;
    const date = req.query.date ? String(req.query.date).trim().slice(0, 10) : todayISO();

    const dateCounts: Record<string, number> = {};
    for (const p of db.class_periods) {
      if (p.teacher_id !== teacherId) continue;
      dateCounts[p.schedule_date] = (dateCounts[p.schedule_date] || 0) + 1;
    }

    const filteredTeacherPeriods = db.class_periods.filter(
      (p) => p.teacher_id === teacherId && (!date || date === 'all' || p.schedule_date === date)
    );
    const targetPeriodIds = new Set(filteredTeacherPeriods.map((p) => p.id));
    const recordsByPeriodId = new Map<number, ServerPeriodAttendanceRecord[]>();
    for (const rec of db.period_attendance_records) {
      if (!targetPeriodIds.has(rec.class_period_id)) continue;
      const list = recordsByPeriodId.get(rec.class_period_id) || [];
      list.push(rec);
      recordsByPeriodId.set(rec.class_period_id, list);
    }

    const periods = filteredTeacherPeriods
      .sort(
        (a, b) =>
          a.schedule_date.localeCompare(b.schedule_date) ||
          a.period_number - b.period_number ||
          a.start_time.localeCompare(b.start_time)
      )
      .map((p) => enrichClassPeriod(db, p, recordsByPeriodId.get(p.id) || []));

    return res.json({ date, date_counts: dateCounts, periods });
  });

  teacherRouter.post('/class-periods/:periodId/acknowledge', (req: AuthenticatedRequest, res) => {
    const periodId = Number(req.params.periodId);
    const db = getDb();
    const period = db.class_periods.find((p) => p.id === periodId);
    if (!period) return res.status(404).json({ message: 'Class period not found.' });
    if (period.teacher_id !== req.authUser!.id) {
      return res.status(403).json({ message: 'This class period is not assigned to you.' });
    }
    if (!period.read_by_teacher_ids.includes(req.authUser!.id)) {
      period.read_by_teacher_ids.push(req.authUser!.id);
      saveDb(db);
    }
    return res.json(enrichClassPeriod(db, period));
  });

  teacherRouter.get('/class-periods/:periodId/attendance', (req: AuthenticatedRequest, res) => {
    const periodId = Number(req.params.periodId);
    const db = getDb();
    const period = db.class_periods.find((p) => p.id === periodId);
    if (!period) return res.status(404).json({ message: 'Class period not found.' });
    if (period.teacher_id !== req.authUser!.id) {
      return res.status(403).json({ message: 'You are not assigned to teach this class period.' });
    }

    const section = db.sections.find((s) => s.id === period.section_id);
    const classInfo = db.school_classes.find((c) => c.id === section?.class_id);
    const students = db.students.filter((s) => s.section_id === period.section_id && s.is_active);
    const existing = db.period_attendance_records.filter((r) => r.class_period_id === period.id);

    if (!period.read_by_teacher_ids.includes(req.authUser!.id)) {
      period.read_by_teacher_ids.push(req.authUser!.id);
      saveDb(db);
    }

    return res.json({
      period: enrichClassPeriod(db, period),
      section,
      class_info: classInfo,
      is_locked: isDateLockedByPolicy(period.schedule_date),
      students: students.map((student) => {
        const rec = existing.find((r) => r.student_id === student.id);
        const approvedLeave = db.leave_requests.find(
          (lr) =>
            lr.student_id === student.id &&
            lr.status === 'approved' &&
            isDateInRange(period.schedule_date, lr.start_date, lr.end_date)
        );
        return {
          student,
          existing_status: rec ? rec.status : approvedLeave ? 'excused' : null,
          existing_remark: rec?.remark || (approvedLeave ? approvedLeave.reason : ''),
          has_approved_leave: Boolean(approvedLeave),
          leave_reason: approvedLeave?.reason,
        };
      }),
    });
  });

  teacherRouter.post('/class-periods/:periodId/attendance', async (req: AuthenticatedRequest, res) => {
    const periodId = Number(req.params.periodId);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    const db = getDb();
    const period = db.class_periods.find((p) => p.id === periodId);
    if (!period) return res.status(404).json({ message: 'Class period not found.' });
    if (period.teacher_id !== req.authUser!.id) {
      return res.status(403).json({ message: 'You are not assigned to mark attendance for this period.' });
    }
    if (isDateLockedByPolicy(period.schedule_date)) {
      return res.status(422).json({
        message: 'Period attendance cannot be marked for future dates or dates older than 7 days.',
      });
    }

    const sectionStudentIds = new Set(
      db.students.filter((s) => s.section_id === period.section_id && s.is_active).map((s) => s.id)
    );
    const timestamp = new Date().toISOString();
    let savedCount = 0;

    for (const entry of entries) {
      const studentId = Number(entry.student_id ?? entry.studentId);
      const status = String(entry.status);
      if (!sectionStudentIds.has(studentId)) continue;
      if (!['present', 'absent', 'late', 'excused'].includes(status)) continue;

      const idx = db.period_attendance_records.findIndex(
        (r) => r.class_period_id === period.id && r.student_id === studentId
      );
      const remark = entry.remark ? String(entry.remark).trim() : null;

      if (idx !== -1) {
        db.period_attendance_records[idx] = {
          ...db.period_attendance_records[idx],
          status: status as 'present' | 'absent' | 'late' | 'excused',
          remark: remark || null,
          marked_by: req.authUser!.id,
          updated_at: timestamp,
        };
      } else {
        db.period_attendance_records.push({
          id: nextId(db),
          class_period_id: period.id,
          student_id: studentId,
          section_id: period.section_id,
          date: period.schedule_date,
          status: status as 'present' | 'absent' | 'late' | 'excused',
          remark: remark || null,
          marked_by: req.authUser!.id,
          updated_at: timestamp,
        });
      }
      savedCount += 1;
    }

    if (!period.read_by_teacher_ids.includes(req.authUser!.id)) {
      period.read_by_teacher_ids.push(req.authUser!.id);
    }

    saveDb(db);

    const subject = db.subjects.find((s) => s.id === period.subject_id);
    const affectedParentIds = Array.from(
      new Set(
        db.students
          .filter((s) => s.section_id === period.section_id && entries.some((e: Record<string, unknown>) => Number(e.student_id ?? e.studentId) === s.id))
          .flatMap((s) => s.parent_ids)
      )
    );
    let pushDelivery = null;
    if (affectedParentIds.length > 0) {
      pushDelivery = await sendPushToUsers(
        db,
        affectedParentIds,
        `VT Kindergarten · Period ${period.period_number} (${subject?.name || 'Class'})`,
        `Attendance has been updated for ${period.start_time}–${period.end_time}.`,
        { type: 'period_attendance', period_id: String(period.id) }
      );
    }

    return res.json({
      saved_count: savedCount,
      period: enrichClassPeriod(db, period),
      push_delivery: pushDelivery,
    });
  });

  api.use('/teacher', teacherRouter);

  // ========================
  // PARENT ROUTES (/api/v1/parent/*)
  // ========================
  const parentRouter = express.Router();
  parentRouter.use(requireAuth, requireRole(['parent']));

  const handleRegisterParentDeviceToken = (req: AuthenticatedRequest, res: Response) => {
    const fcmToken = String(
      req.body?.fcm_token ?? req.body?.fcmToken ?? req.body?.device_token ?? req.body?.token ?? ''
    ).trim();
    const platform = String(req.body?.platform || 'flutter').trim();
    if (!fcmToken) {
      return validationError(res, { fcm_token: ['Device FCM token is required.'] });
    }
    const db = getDb();
    // Ensure a physical device token maps only to the active parent account
    db.device_tokens = (db.device_tokens || []).filter((t) => t.fcm_token !== fcmToken);
    db.device_tokens.push({
      user_id: req.authUser!.id,
      fcm_token: fcmToken,
      platform,
      updated_at: new Date().toISOString(),
    });
    saveDb(db);
    return res.json({
      registered: true,
      user_id: req.authUser!.id,
      platform,
      device_count: db.device_tokens.filter((t) => t.user_id === req.authUser!.id).length,
    });
  };

  parentRouter.post('/device-token', handleRegisterParentDeviceToken);
  parentRouter.put('/device-token', handleRegisterParentDeviceToken);

  parentRouter.delete('/device-token', (req: AuthenticatedRequest, res) => {
    const fcmToken = String(
      req.body?.fcm_token ?? req.body?.fcmToken ?? req.body?.device_token ?? req.body?.token ?? ''
    ).trim();
    const db = getDb();
    if (Array.isArray(db.device_tokens)) {
      db.device_tokens = fcmToken
        ? db.device_tokens.filter(
            (t) => !(t.user_id === req.authUser!.id && t.fcm_token === fcmToken)
          )
        : db.device_tokens.filter((t) => t.user_id !== req.authUser!.id);
      saveDb(db);
    }
    return res.json({ unregistered: true });
  });

  parentRouter.get('/children', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const parentId = req.authUser!.id;
    const children = db.students.filter((s) => s.is_active && s.parent_ids.includes(parentId));

    return res.json(
      children.map((student) => {
        const section = db.sections.find((s) => s.id === student.section_id) || db.sections[0];
        const classInfo = db.school_classes.find((c) => c.id === section.class_id) || db.school_classes[0];
        const teacher = db.users.find((u) => u.id === section.class_teacher_id);
        return {
          student,
          class_info: classInfo,
          section,
          teacher_name: teacher?.name || 'Class Teacher',
        };
      })
    );
  });

  parentRouter.get('/children/:studentId/attendance', (req: AuthenticatedRequest, res) => {
    const studentId = Number(req.params.studentId);
    const db = getDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student || !student.parent_ids.includes(req.authUser!.id)) {
      return res.status(403).json({
        message: 'You do not have permission to view attendance for this student.',
      });
    }

    const rawMonth = req.query.month ? String(req.query.month).trim() : '';
    const ymMatch = /^(\d{4})-(\d{1,2})$/.exec(rawMonth);
    const year = ymMatch
      ? Number(ymMatch[1])
      : Number(req.query.year || new Date().getFullYear());
    const month = ymMatch
      ? Number(ymMatch[2])
      : Number(req.query.month || new Date().getMonth() + 1);
    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
    const month_records = db.attendance_records.filter(
      (r) => r.student_id === studentId && r.date.startsWith(monthPrefix)
    );

    const present_days = month_records.filter((r) => r.status === 'present').length;
    const absent_days = month_records.filter((r) => r.status === 'absent').length;
    const late_days = month_records.filter((r) => r.status === 'late').length;
    const excused_days = month_records.filter((r) => r.status === 'excused').length;
    const total_school_days = month_records.length;
    const attendance_pct =
      total_school_days > 0
        ? Math.round(((present_days + late_days) / total_school_days) * 100)
        : 100;

    const scheduledPeriodsByDate = new Map<string, number>();
    for (const cp of db.class_periods) {
      if (cp.section_id === student.section_id && cp.schedule_date.startsWith(monthPrefix)) {
        scheduledPeriodsByDate.set(
          cp.schedule_date,
          (scheduledPeriodsByDate.get(cp.schedule_date) || 0) + 1
        );
      }
    }

    const period_summary_by_date: Record<
      string,
      {
        total_periods: number;
        marked_periods: number;
        present: number;
        late: number;
        absent: number;
        excused: number;
      }
    > = {};

    for (const rec of db.period_attendance_records) {
      if (rec.student_id !== studentId || !rec.date.startsWith(monthPrefix)) continue;
      if (!period_summary_by_date[rec.date]) {
        period_summary_by_date[rec.date] = {
          total_periods: scheduledPeriodsByDate.get(rec.date) || 0,
          marked_periods: 0,
          present: 0,
          late: 0,
          absent: 0,
          excused: 0,
        };
      }
      const bucket = period_summary_by_date[rec.date];
      bucket.marked_periods += 1;
      if (rec.status === 'present') bucket.present += 1;
      else if (rec.status === 'late') bucket.late += 1;
      else if (rec.status === 'absent') bucket.absent += 1;
      else if (rec.status === 'excused') bucket.excused += 1;
    }

    return res.json({
      summary: {
        total_school_days,
        present_days,
        absent_days,
        late_days,
        excused_days,
        attendance_pct,
      },
      month_records,
      period_summary_by_date,
    });
  });

  parentRouter.get('/announcements', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const sectionId = req.query.section_id ? Number(req.query.section_id) : null;
    const childSectionIds = new Set(
      db.students
        .filter((s) => s.parent_ids.includes(req.authUser!.id))
        .map((s) => s.section_id)
    );

    const today = todayISO();
    const items = db.announcements
      .filter(
        (a) =>
          a.circular_date >= today &&
          (a.audience === 'all' ||
            a.audience === 'parents' ||
            (a.audience === 'section' &&
              a.target_section_id &&
              (sectionId
                ? a.target_section_id === sectionId && childSectionIds.has(sectionId)
                : childSectionIds.has(a.target_section_id))))
      )
      .sort((a, b) => b.published_at.localeCompare(a.published_at));

    return res.json(items);
  });

  parentRouter.get('/leave-requests', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const studentId = req.query.student_id ? Number(req.query.student_id) : null;
    const items = db.leave_requests
      .filter(
        (lr) => lr.parent_id === req.authUser!.id && (!studentId || lr.student_id === studentId)
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return res.json(items);
  });

  parentRouter.post('/leave-requests', (req: AuthenticatedRequest, res) => {
    const studentId = Number(req.body?.student_id ?? req.body?.studentId);
    const startDate = String(req.body?.start_date ?? req.body?.startDate ?? '');
    const endDate = String(req.body?.end_date ?? req.body?.endDate ?? '');
    const reason = String(req.body?.reason || '').trim();

    if (!startDate || !endDate) {
      return validationError(res, { start_date: ['Start and end dates are required.'] });
    }
    if (endDate < startDate) {
      return validationError(res, { end_date: ['End date must be on or after start date.'] });
    }
    if (reason.length < 6) {
      return validationError(res, { reason: ['Provide a clear reason (at least 6 characters).'] });
    }

    const db = getDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student || !student.parent_ids.includes(req.authUser!.id)) {
      return res.status(403).json({
        message: 'You can only submit leave requests for your own children.',
      });
    }

    const created = {
      id: nextId(db),
      student_id: studentId,
      parent_id: req.authUser!.id,
      start_date: startDate,
      end_date: endDate,
      reason,
      status: 'pending' as const,
      reviewed_by: null,
      reviewed_at: null,
      created_at: todayISO(),
    };
    db.leave_requests.unshift(created);
    saveDb(db);
    return res.status(201).json(created);
  });

  // Parent Live Class-Period Attendance Updates
  parentRouter.get('/children/:studentId/period-attendance', (req: AuthenticatedRequest, res) => {
    const studentId = Number(req.params.studentId);
    const date = req.query.date ? String(req.query.date).trim().slice(0, 10) : todayISO();

    const db = getDb();
    const student = db.students.find((s) => s.id === studentId);
    if (!student || !student.parent_ids.includes(req.authUser!.id)) {
      return res.status(403).json({
        message: 'You do not have permission to view class period attendance for this student.',
      });
    }

    const periods = db.class_periods
      .filter((p) => p.section_id === student.section_id && p.schedule_date === date)
      .sort((a, b) => a.period_number - b.period_number || a.start_time.localeCompare(b.start_time))
      .map((p) => {
        const subject = db.subjects.find((sub) => sub.id === p.subject_id);
        const teacher = db.users.find((u) => u.id === p.teacher_id);
        const record = db.period_attendance_records.find(
          (r) => r.class_period_id === p.id && r.student_id === student.id
        );
        const markedBy = record ? db.users.find((u) => u.id === record.marked_by) : null;

        return {
          period_id: p.id,
          period_number: p.period_number,
          title: p.title,
          schedule_date: p.schedule_date,
          start_time: p.start_time,
          end_time: p.end_time,
          subject_name: subject?.name || 'Subject',
          subject_code: subject?.code || '-',
          teacher_name: teacher?.name || 'Teacher',
          announcement_note: p.announcement_note,
          timing_status: computePeriodTimingStatus(p.schedule_date, p.start_time, p.end_time),
          status: record ? record.status : null,
          remark: record?.remark || null,
          updated_at: record?.updated_at || null,
          marked_by_name: markedBy?.name || null,
        };
      });

    return res.json({
      student_id: student.id,
      date,
      periods,
    });
  });

  parentRouter.get('/period-updates', (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const parentId = req.authUser!.id;
    const today = todayISO();
    const children = db.students.filter((s) => s.is_active && s.parent_ids.includes(parentId));
    const childMap = new Map(children.map((c) => [c.id, c]));

    const updates = db.period_attendance_records
      .filter((r) => r.date === today && childMap.has(r.student_id))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((r) => {
        const student = childMap.get(r.student_id)!;
        const period = db.class_periods.find((p) => p.id === r.class_period_id);
        const subject = period ? db.subjects.find((sub) => sub.id === period.subject_id) : null;
        return {
          id: r.id,
          student_id: student.id,
          student_name: student.name,
          class_period_id: r.class_period_id,
          period_number: period?.period_number || 1,
          period_title: period?.title || 'Class Period',
          subject_name: subject?.name || 'Class',
          start_time: period?.start_time || '',
          end_time: period?.end_time || '',
          status: r.status,
          remark: r.remark || null,
          updated_at: r.updated_at,
        };
      });

    return res.json(updates);
  });

  api.use('/parent', parentRouter);

  api.use((_req, res) => {
    res.status(404).json({ message: 'API endpoint not found.' });
  });

  api.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(422).json({ message: err.message || 'Request failed.' });
  });

  app.use('/api/v1', api);

  // Mount Vite dev server in development or static dist/ in production (skip Vite on Render to save RAM)
  const isProdOrRender = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  if (!isProdOrRender) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({ status: 'ok', service: 'vt-kindergarten-api' });
      });
    }
  }

  await initDb();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VT Kindergarten full-stack server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
