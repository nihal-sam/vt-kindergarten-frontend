import type {
  AttendanceStatus,
  ServerAttendanceRecord,
  ServerDatabase,
  ServerStudent,
} from './store.ts';

export const REAL_SCHOOL_HOLIDAYS_2026: Record<string, string> = {
  '2026-06-01': 'Summer Vacation',
  '2026-06-02': 'Summer Vacation',
  '2026-06-03': 'Summer Vacation',
  '2026-06-04': 'School Reopen Day',
  '2026-07-24': 'PTM (Parent-Teacher Meeting)',
  '2026-08-12': 'Pre Quarterly Holidays',
  '2026-08-13': 'Pre Quarterly Holidays',
  '2026-08-14': 'Pre Quarterly Holidays',
  '2026-08-15': 'Pre Quarterly Holidays / Independence Day',
  '2026-08-16': 'Pre Quarterly Holidays',
  '2026-08-17': 'Pre Quarterly Holidays',
  '2026-08-18': 'Pre Quarterly Holidays',
  '2026-08-19': 'Pre Quarterly Holidays',
  '2026-08-20': 'Pre Quarterly Holidays',
  '2026-08-21': 'Pre Quarterly Holidays',
  '2026-08-22': 'Pre Quarterly Holidays',
  '2026-08-23': 'Pre Quarterly Holidays',
  '2026-08-26': 'Miladi Nabi',
  '2026-09-04': 'Krishna Jayanthi',
  '2026-09-11': 'Local Gov Holiday (Immanuel Sekaran)',
  '2026-09-14': 'Vinagar Chathurthi',
  '2026-10-01': 'Quarterly Exam Holiday',
  '2026-10-02': 'Quarterly Exam Holiday / Gandhi Jayanti',
  '2026-10-03': 'Quarterly Exam Holiday',
  '2026-10-04': 'Quarterly Exam Holiday',
  '2026-10-16': 'Pooja Holidays',
  '2026-10-17': 'Pooja Holidays',
  '2026-10-18': 'Pooja Holidays',
  '2026-10-19': 'Pooja Holidays',
  '2026-10-20': 'Pooja Holidays',
  '2026-10-30': 'Local Holiday (Devar Jayanthi)',
  '2026-11-07': 'Diwali Holidays',
  '2026-11-08': 'Diwali Holidays',
  '2026-11-09': 'Diwali Holidays',
  '2026-11-14': "Children's Day (Half Day)",
  '2026-12-21': 'PTM (Parent-Teacher Meeting)',
  '2026-12-22': 'Half Yearly Holidays',
  '2026-12-23': 'Half Yearly Holidays',
  '2026-12-24': 'Half Yearly Holidays',
  '2026-12-25': 'Half Yearly Holidays / Christmas',
  '2026-12-26': 'Half Yearly Holidays',
  '2026-12-27': 'Half Yearly Holidays',
  '2026-12-28': 'Half Yearly Holidays',
  '2026-12-29': 'Half Yearly Holidays',
  '2026-12-30': 'Half Yearly Holidays',
  '2026-12-31': 'Half Yearly Holidays',
};

const EXCEL_STUDENTS: {
  id: number;
  rollNo: string;
  name: string;
  gradeId: number;
  sectionId: number;
}[] = [
  { id: 101, rollNo: 'VT-PG-01', name: 'THANVI J', gradeId: 1, sectionId: 1 },
  { id: 102, rollNo: 'VT-PG-02', name: 'R S SASHTIKA', gradeId: 1, sectionId: 1 },
  { id: 103, rollNo: 'VT-PG-03', name: 'P. RITHYA', gradeId: 1, sectionId: 1 },
  { id: 104, rollNo: 'VT-PG-04', name: 'S. MIDHUN KRISHNA', gradeId: 1, sectionId: 1 },
  { id: 105, rollNo: 'VT-PG-05', name: 'SP AADHIRAN SHANMUGAM', gradeId: 1, sectionId: 1 },
  { id: 106, rollNo: 'VT-PG-06', name: 'S DANYA SRI', gradeId: 1, sectionId: 1 },
  { id: 107, rollNo: 'VT-PG-07', name: 'Sashtik Krishvan G', gradeId: 1, sectionId: 1 },
  { id: 108, rollNo: 'VT-PK-01', name: 'NAKSHATRA K', gradeId: 2, sectionId: 2 },
  { id: 109, rollNo: 'VT-PK-02', name: 'K NARGUNA PANDIYAN', gradeId: 2, sectionId: 2 },
  { id: 110, rollNo: 'VT-PK-03', name: 'MOHAMED ASHRAF', gradeId: 2, sectionId: 2 },
  { id: 111, rollNo: 'VT-PK-04', name: 'A MAGIZHISA', gradeId: 2, sectionId: 2 },
  { id: 112, rollNo: 'VT-LK-01', name: 'GUGANESH K', gradeId: 3, sectionId: 3 },
  { id: 113, rollNo: 'VT-LK-02', name: 'J HAMIM', gradeId: 3, sectionId: 3 },
];

// School working days per month (excluding Sat/Sun and REAL_SCHOOL_HOLIDAYS_2026)
function getSchoolDaysForMonth(year: number, month: number): number[] {
  const daysInMonth = new Date(year, month, 0).getDate();
  const result: number[] = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dow = new Date(`${iso}T00:00:00`).getDay();
    if (dow !== 0 && dow !== 6 && !REAL_SCHOOL_HOLIDAYS_2026[iso]) {
      result.push(d);
    }
  }
  return result;
}

// Exact Absent day-of-month lists from the Excel sheet per student per month
// Students not listed in a month had not joined yet (no records for that month)
const ABSENT_DAYS_BY_MONTH: Record<number, Record<number, number[]>> = {
  // June 2026 (18 school days)
  6: {
    102: [11],
    103: [18, 29],
    108: [10],
    109: [25],
    112: [12],
    113: [12, 17, 18, 22],
  },
  // July 2026 (22 school days; 24 = PTM)
  7: {
    101: [],
    102: [22],
    103: [15],
    104: [1, 2, 3, 17, 23, 29],
    108: [28, 29, 30, 31],
    109: [2],
    112: [],
    113: [27],
  },
  // August 2026 (13 school days)
  8: {
    101: [],
    102: [27, 28],
    103: [],
    104: [4, 5, 6, 7, 10, 11, 24, 28, 31],
    108: [24, 25, 27, 28],
    109: [7, 10, 11, 24, 25, 28],
    112: [4, 5],
    113: [4, 5, 24, 25, 27],
  },
  // September 2026 (19 school days)
  9: {
    101: [7],
    102: [28, 29, 30],
    103: [7, 17, 28, 29, 30],
    104: [1, 2, 9, 17, 22, 23, 24, 25],
    108: [2, 18],
    109: [7, 10, 15],
    112: [8, 16, 17, 18],
    113: [25, 28, 29, 30],
  },
  // October 2026 (16 school days)
  10: {
    101: [6, 13],
    102: [],
    103: [7, 14, 15, 23],
    104: [5],
    105: [26, 27, 28, 29],
    106: [],
    107: [27],
    108: [15, 26],
    109: [9, 21, 22],
    110: [],
    111: [],
    112: [],
    113: [8, 12, 14, 15],
  },
  // November 2026 (20 school days)
  11: {
    101: [16, 23],
    102: [11, 12],
    103: [10],
    104: [4, 16, 17, 18, 30],
    105: [16, 17, 20],
    106: [],
    107: [16, 17, 18, 19, 20, 23, 24, 25, 26, 27, 30],
    108: [16, 20, 27, 30],
    109: [5, 11],
    110: [26, 27],
    111: [11],
    112: [18, 19],
    113: [30],
  },
};

export function buildRealExcelDatabase(principalPasswordHash: string): ServerDatabase {
  let seq = 1000;
  const allocId = () => {
    seq += 1;
    return seq;
  };

  const students: ServerStudent[] = EXCEL_STUDENTS.map((st) => ({
    id: st.id,
    roll_no: st.rollNo,
    name: st.name,
    section_id: st.sectionId,
    guardian_name: `${st.name} Guardian`,
    guardian_phone: '+91 98400 00000',
    admission_date: '2026-06-05',
    parent_ids: [],
    is_active: true,
  }));

  const attendance_records: ServerAttendanceRecord[] = [];
  const sectionByStudentId = new Map(EXCEL_STUDENTS.map((s) => [s.id, s.sectionId]));

  for (const monthStr of Object.keys(ABSENT_DAYS_BY_MONTH)) {
    const month = Number(monthStr);
    const schoolDays = getSchoolDaysForMonth(2026, month);
    const monthMap = ABSENT_DAYS_BY_MONTH[month];

    for (const studentIdStr of Object.keys(monthMap)) {
      const studentId = Number(studentIdStr);
      const absentSet = new Set(monthMap[studentId]);
      const sectionId = sectionByStudentId.get(studentId) ?? 1;

      for (const day of schoolDays) {
        const iso = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const status: AttendanceStatus = absentSet.has(day) ? 'absent' : 'present';
        attendance_records.push({
          id: allocId(),
          student_id: studentId,
          section_id: sectionId,
          date: iso,
          status,
          remark: status === 'absent' ? 'Absent (from VT Attendance Sheet)' : '',
          marked_by: 1,
          updated_at: `${iso}T09:15:00.000Z`,
        });
      }
    }
  }

  // December 1 & 2 explicit entry for NAKSHATRA K (id 108) from Sheet1 row 84
  attendance_records.push(
    {
      id: allocId(),
      student_id: 108,
      section_id: 2,
      date: '2026-12-01',
      status: 'absent',
      remark: 'Absent (from VT Attendance Sheet)',
      marked_by: 1,
      updated_at: '2026-12-01T09:15:00.000Z',
    },
    {
      id: allocId(),
      student_id: 108,
      section_id: 2,
      date: '2026-12-02',
      status: 'absent',
      remark: 'Absent (from VT Attendance Sheet)',
      marked_by: 1,
      updated_at: '2026-12-02T09:15:00.000Z',
    }
  );

  return {
    seq,
    users: [
      {
        id: 1,
        name: 'Rakesh Bala',
        username: 'superadmin',
        email: 'superadmin@vtkindergarten.com',
        phone: '+91 98400 10001',
        role: 'admin',
        is_active: true,
        password_hash: principalPasswordHash,
        created_at: '2026-06-01',
      },
    ],
    academic_years: [
      {
        id: 1,
        label: '2026–2027',
        start_date: '2026-06-01',
        end_date: '2027-04-30',
        is_active: true,
      },
    ],
    school_classes: [
      { id: 1, name: 'Play Group', age_group: '2 - 3 yrs', order: 1 },
      { id: 2, name: 'Pre KG', age_group: '3 - 4 yrs', order: 2 },
      { id: 3, name: 'LKG', age_group: '4 - 5 yrs', order: 3 },
    ],
    sections: [
      { id: 1, class_id: 1, name: 'General', room_number: 'PG-01', class_teacher_id: null },
      { id: 2, class_id: 2, name: 'General', room_number: 'PK-01', class_teacher_id: null },
      { id: 3, class_id: 3, name: 'General', room_number: 'LK-01', class_teacher_id: null },
    ],
    subjects: [],
    subject_assignments: [],
    students,
    attendance_records,
    class_periods: [],
    period_attendance_records: [],
    announcements: [],
    leave_requests: [],
    tokens: [],
    device_tokens: [],
  };
}
