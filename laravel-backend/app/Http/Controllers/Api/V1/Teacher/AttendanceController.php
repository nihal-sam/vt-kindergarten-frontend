<?php

namespace App\Http\Controllers\Api\V1\Teacher;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\LeaveRequest;
use App\Models\Section;
use App\Models\Student;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AttendanceController extends Controller
{
    public function roster(Request $request, Section $section): JsonResponse
    {
        abort_if(
            $section->class_teacher_id !== $request->user()->id,
            403,
            'You are not assigned as the class teacher for this section.'
        );

        $validated = $request->validate([
            'date' => ['required', 'date'],
        ]);

        $date = Carbon::parse($validated['date'])->toDateString();
        $isLocked = $this->isDateLocked($date);

        $section->load('schoolClass');
        $students = Student::where('section_id', $section->id)
            ->where('is_active', true)
            ->orderBy('roll_no')
            ->get();

        $existingByStudent = AttendanceRecord::where('section_id', $section->id)
            ->whereDate('date', $date)
            ->get()
            ->keyBy('student_id');

        $approvedLeaves = LeaveRequest::whereIn('student_id', $students->pluck('id'))
            ->where('status', 'approved')
            ->whereDate('start_date', '<=', $date)
            ->whereDate('end_date', '>=', $date)
            ->get()
            ->keyBy('student_id');

        $rosterRows = $students->map(function (Student $student) use ($existingByStudent, $approvedLeaves) {
            $rec = $existingByStudent->get($student->id);
            $leave = $approvedLeaves->get($student->id);

            return [
                'student' => [
                    'id' => $student->id,
                    'roll_no' => $student->roll_no,
                    'name' => $student->name,
                    'section_id' => $student->section_id,
                    'parent_ids' => [],
                    'guardian_name' => $student->guardian_name,
                    'guardian_phone' => $student->guardian_phone,
                    'admission_date' => $student->admission_date,
                    'is_active' => (bool) $student->is_active,
                ],
                'existing_status' => $rec?->status ?? ($leave ? 'excused' : null),
                'existing_remark' => $rec?->remark ?? ($leave?->reason ?? ''),
                'has_approved_leave' => (bool) $leave,
                'leave_reason' => $leave?->reason,
            ];
        })->values();

        return response()->json([
            'section' => $section,
            'class_info' => $section->schoolClass,
            'date' => $date,
            'is_locked' => $isLocked,
            'is_already_submitted' => $existingByStudent->isNotEmpty(),
            'students' => $rosterRows,
        ]);
    }

    public function store(Request $request, Section $section): JsonResponse
    {
        abort_if(
            $section->class_teacher_id !== $request->user()->id,
            403,
            'You are not assigned as the class teacher for this section.'
        );

        $validated = $request->validate([
            'date' => ['required', 'date'],
            'entries' => ['required', 'array', 'min:1'],
            'entries.*.student_id' => ['required', 'integer', 'exists:students,id'],
            'entries.*.status' => ['required', 'in:present,absent,late,excused'],
            'entries.*.remark' => ['nullable', 'string', 'max:255'],
        ]);

        $date = Carbon::parse($validated['date'])->toDateString();

        if (Carbon::parse($date)->isFuture()) {
            return response()->json(['message' => 'Attendance cannot be marked for future dates.'], 422);
        }

        if ($this->isDateLocked($date)) {
            return response()->json(['message' => 'This date is locked by school policy (older than 7 days).'], 422);
        }

        $sectionStudentIds = Student::where('section_id', $section->id)->pluck('id')->all();
        $teacherId = $request->user()->id;
        $savedCount = 0;

        DB::transaction(function () use ($validated, $section, $date, $teacherId, $sectionStudentIds, &$savedCount) {
            foreach ($validated['entries'] as $entry) {
                if (! in_array((int) $entry['student_id'], $sectionStudentIds, true)) {
                    continue;
                }

                AttendanceRecord::updateOrCreate(
                    [
                        'student_id' => $entry['student_id'],
                        'date' => $date,
                    ],
                    [
                        'section_id' => $section->id,
                        'status' => $entry['status'],
                        'remark' => isset($entry['remark']) && trim($entry['remark']) !== ''
                            ? trim($entry['remark'])
                            : null,
                        'marked_by' => $teacherId,
                    ]
                );
                $savedCount++;
            }
        });

        return response()->json(['saved_count' => $savedCount]);
    }

    public function monthlyRegister(Request $request): JsonResponse
    {
        $teacher = $request->user();
        $validated = $request->validate([
            'section_id' => ['nullable', 'integer', 'exists:sections,id'],
            'year' => ['required', 'integer', 'min:2020', 'max:2100'],
            'month' => ['required', 'integer', 'min:1', 'max:12'],
        ]);

        $sections = Section::with('schoolClass')
            ->where('class_teacher_id', $teacher->id)
            ->orderBy('class_id')
            ->orderBy('name')
            ->get();

        $selectedSectionId = $validated['section_id']
            ? (int) $validated['section_id']
            : ($sections->first()?->id ?? 0);

        if ($selectedSectionId && ! $sections->contains('id', $selectedSectionId)) {
            abort(403, 'You do not have access to this section register.');
        }

        $monthStart = Carbon::createFromDate((int) $validated['year'], (int) $validated['month'], 1)->startOfMonth();
        $monthEnd = $monthStart->copy()->endOfMonth();

        $students = $selectedSectionId
            ? Student::where('section_id', $selectedSectionId)->where('is_active', true)->orderBy('roll_no')->get()
            : collect();

        $records = $selectedSectionId
            ? AttendanceRecord::where('section_id', $selectedSectionId)
                ->whereBetween('date', [$monthStart->toDateString(), $monthEnd->toDateString()])
                ->get()
            : collect();

        return response()->json([
            'sections' => $sections->map(fn (Section $s) => [
                'section' => $s,
                'class_info' => $s->schoolClass,
            ])->values(),
            'selected_section_id' => $selectedSectionId,
            'students' => $students,
            'records' => $records,
        ]);
    }

    private function isDateLocked(string $date): bool
    {
        $target = Carbon::parse($date)->startOfDay();
        $today = Carbon::today();
        return $target->isFuture() || $target->lt($today->copy()->subDays(7));
    }
}
