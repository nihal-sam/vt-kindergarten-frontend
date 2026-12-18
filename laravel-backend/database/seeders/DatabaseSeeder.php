<?php

namespace Database\Seeders;

use App\Models\AcademicYear;
use App\Models\Announcement;
use App\Models\AttendanceRecord;
use App\Models\LeaveRequest;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Student;
use App\Models\Subject;
use App\Models\SubjectAssignment;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $passwordHash = Hash::make('password123');

        $principal = User::create([
            'name' => 'Dr. Maya Menon',
            'username' => 'principal',
            'email' => 'principal@vtkg.edu',
            'phone' => '+1 555-010-1000',
            'role' => 'admin',
            'is_active' => true,
            'password' => $passwordHash,
        ]);

        $t1 = User::create([
            'name' => 'Ms. Clara Bennett',
            'username' => 'teacher',
            'email' => 'teacher@vtkg.edu',
            'phone' => '+1 555-010-2001',
            'role' => 'teacher',
            'is_active' => true,
            'subject_specialty' => 'Montessori Literacy & Circle Time',
            'password' => $passwordHash,
        ]);

        $t2 = User::create([
            'name' => 'Mr. Rohan Kapoor',
            'username' => 'rohan',
            'email' => 'rohan@vtkg.edu',
            'phone' => '+1 555-010-2002',
            'role' => 'teacher',
            'is_active' => true,
            'subject_specialty' => 'Early Numeracy & Wooden Blocks',
            'password' => $passwordHash,
        ]);

        $t3 = User::create([
            'name' => 'Ms. Elena Alvarez',
            'username' => 'elena',
            'email' => 'elena@vtkg.edu',
            'phone' => '+1 555-010-2003',
            'role' => 'teacher',
            'is_active' => true,
            'subject_specialty' => 'Sensory Art & Music',
            'password' => $passwordHash,
        ]);

        $parent1 = User::create([
            'name' => 'Priya Sharma',
            'username' => 'parent',
            'email' => 'parent@vtkg.edu',
            'phone' => '+1 555-010-3001',
            'role' => 'parent',
            'is_active' => true,
            'password' => $passwordHash,
        ]);

        $parent2 = User::create([
            'name' => 'David Brooks',
            'username' => 'david',
            'email' => 'david@vtkg.edu',
            'phone' => '+1 555-010-3002',
            'role' => 'parent',
            'is_active' => true,
            'password' => $passwordHash,
        ]);

        AcademicYear::create(['label' => '2025-2026', 'start_date' => '2025-06-01', 'end_date' => '2026-04-30', 'is_active' => false]);
        AcademicYear::create(['label' => '2026-2027', 'start_date' => '2026-06-01', 'end_date' => '2027-04-30', 'is_active' => true]);

        $nursery = SchoolClass::create(['name' => 'Nursery', 'order' => 1, 'age_group' => '3-4 yrs']);
        $lkg = SchoolClass::create(['name' => 'LKG', 'order' => 2, 'age_group' => '4-5 yrs']);
        $ukg = SchoolClass::create(['name' => 'UKG', 'order' => 3, 'age_group' => '5-6 yrs']);
        $prep = SchoolClass::create(['name' => 'Prep', 'order' => 4, 'age_group' => '6-7 yrs']);

        $s1 = Section::create(['class_id' => $nursery->id, 'name' => 'A', 'room_number' => 'Rainbow 101', 'class_teacher_id' => $t1->id]);
        $s2 = Section::create(['class_id' => $lkg->id, 'name' => 'A', 'room_number' => 'Sunshine 102', 'class_teacher_id' => $t1->id]);
        $s3 = Section::create(['class_id' => $ukg->id, 'name' => 'A', 'room_number' => 'Acorn 103', 'class_teacher_id' => $t2->id]);
        $s4 = Section::create(['class_id' => $prep->id, 'name' => 'A', 'room_number' => 'Oak 104', 'class_teacher_id' => $t3->id]);

        $sub1 = Subject::create(['name' => 'Early Literacy & Phonics', 'code' => 'LIT-K1']);
        $sub2 = Subject::create(['name' => 'Numeracy & Block Play', 'code' => 'NUM-K1']);
        $sub3 = Subject::create(['name' => 'Creative Art & Rhythm', 'code' => 'ART-K1']);
        $sub4 = Subject::create(['name' => 'Nature & Discovery', 'code' => 'NAT-K1']);

        foreach ([$s1, $s2, $s3, $s4] as $sec) {
            SubjectAssignment::create(['section_id' => $sec->id, 'subject_id' => $sub1->id, 'teacher_id' => $t1->id]);
            SubjectAssignment::create(['section_id' => $sec->id, 'subject_id' => $sub2->id, 'teacher_id' => $t2->id]);
            SubjectAssignment::create(['section_id' => $sec->id, 'subject_id' => $sub3->id, 'teacher_id' => $t3->id]);
            SubjectAssignment::create(['section_id' => $sec->id, 'subject_id' => $sub4->id, 'teacher_id' => $sec->class_teacher_id]);
        }

        $roster = [
            ['VT-N-01', 'Aarav Sharma', $s1->id, 'Priya Sharma', '+1 555-010-3001', $parent1->id],
            ['VT-N-02', 'Mia Brooks', $s1->id, 'David Brooks', '+1 555-010-3002', $parent2->id],
            ['VT-N-03', 'Noah Patel', $s1->id, 'Kiran Patel', '+1 555-010-3003', null],
            ['VT-N-04', 'Lily Chen', $s1->id, 'Mei Chen', '+1 555-010-3004', null],
            ['VT-N-05', 'Oliver Vance', $s1->id, 'Sarah Vance', '+1 555-010-3005', null],
            ['VT-L-01', 'Diya Sharma', $s2->id, 'Priya Sharma', '+1 555-010-3001', $parent1->id],
            ['VT-L-02', 'Ethan Kim', $s2->id, 'Min-Jae Kim', '+1 555-010-3006', null],
            ['VT-L-03', 'Zoya Khan', $s2->id, 'Farah Khan', '+1 555-010-3007', null],
            ['VT-U-01', 'Leo Brooks', $s3->id, 'David Brooks', '+1 555-010-3002', $parent2->id],
            ['VT-U-02', 'Aria Nair', $s3->id, 'Vikram Nair', '+1 555-010-3008', null],
            ['VT-P-01', 'Lucas Diaz', $s4->id, 'Sofia Diaz', '+1 555-010-3009', null],
            ['VT-P-02', 'Hannah Park', $s4->id, 'Grace Park', '+1 555-010-3010', null],
        ];

        $students = [];
        foreach ($roster as [$roll, $name, $secId, $gName, $gPhone, $pid]) {
            $st = Student::create([
                'roll_no' => $roll,
                'name' => $name,
                'section_id' => $secId,
                'guardian_name' => $gName,
                'guardian_phone' => $gPhone,
                'admission_date' => '2026-06-05',
                'is_active' => true,
            ]);
            if ($pid) {
                $st->parents()->attach($pid);
            }
            $students[] = $st;
        }

        // Seed 28 school days of attendance
        for ($offset = 28; $offset >= 1; $offset--) {
            $day = Carbon::today()->subDays($offset);
            if ($day->isWeekend()) {
                continue;
            }
            foreach ($students as $idx => $st) {
                $hash = ($offset * 7 + $idx * 3) % 20;
                $status = $hash === 0 ? 'absent' : ($hash === 1 ? 'late' : 'present');
                AttendanceRecord::create([
                    'student_id' => $st->id,
                    'section_id' => $st->section_id,
                    'date' => $day->toDateString(),
                    'status' => $status,
                    'remark' => $status === 'late' ? 'Arrived 10 mins after morning bell' : null,
                    'marked_by' => $t1->id,
                ]);
            }
        }

        LeaveRequest::create([
            'student_id' => $students[0]->id,
            'parent_id' => $parent1->id,
            'start_date' => Carbon::today()->toDateString(),
            'end_date' => Carbon::today()->toDateString(),
            'reason' => 'Pediatric dental checkup in the morning',
            'status' => 'pending',
        ]);

        $today = Carbon::today()->toDateString();

        $ann1 = Announcement::create([
            'title' => 'Spring Botanical Garden Picnic & Show-and-Tell',
            'body' => "Dear Parents & Teachers,\n\nAll Nursery, LKG, and UKG classrooms will visit the Sunburst Botanical Courtyard today from 9:30 AM to 12:00 PM. Please send sun hats and labeled water bottles.",
            'audience' => 'all',
            'priority' => 'urgent',
            'circular_date' => $today,
            'published_at' => now(),
            'scheduled_for' => $today,
            'created_by' => $principal->id,
            'target_count' => 18,
        ]);
        $ann1->readers()->attach([$principal->id]);

        $ann2 = Announcement::create([
            'title' => 'Morning Attendance Submission Before 10:00 AM',
            'body' => 'Friendly reminder to all Class Teachers to finalize morning attendance before 10:00 AM so parent absence notifications dispatch promptly.',
            'audience' => 'teachers',
            'priority' => 'normal',
            'circular_date' => $today,
            'published_at' => now(),
            'scheduled_for' => $today,
            'created_by' => $principal->id,
            'target_count' => 3,
        ]);
        $ann2->readers()->attach([$principal->id, $t1->id]);
    }
}
