<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Student;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    public function attendance(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'class_id' => ['nullable', 'integer', 'exists:school_classes,id'],
            'section_id' => ['nullable', 'integer', 'exists:sections,id'],
            'search' => ['nullable', 'string', 'max:100'],
        ]);

        $studentsQuery = Student::with('section.schoolClass')
            ->where('is_active', true);

        if (! empty($validated['section_id'])) {
            $studentsQuery->where('section_id', $validated['section_id']);
        } elseif (! empty($validated['class_id'])) {
            $sectionIds = Section::where('class_id', $validated['class_id'])->pluck('id');
            $studentsQuery->whereIn('section_id', $sectionIds);
        }

        if (! empty($validated['search'])) {
            $q = trim($validated['search']);
            $studentsQuery->where(function ($sub) use ($q) {
                $sub->where('name', 'like', "%{$q}%")
                    ->orWhere('roll_no', 'like', "%{$q}%");
            });
        }

        $students = $studentsQuery->orderBy('roll_no')->get();

        $recordsByStudent = AttendanceRecord::whereIn('student_id', $students->pluck('id'))
            ->whereBetween('date', [$validated['start_date'], $validated['end_date']])
            ->get()
            ->groupBy('student_id');

        $rows = $students->map(function (Student $student) use ($recordsByStudent) {
            $records = $recordsByStudent->get($student->id, collect());
            $presentDays = $records->where('status', 'present')->count();
            $lateDays = $records->where('status', 'late')->count();
            $absentDays = $records->where('status', 'absent')->count();
            $excusedDays = $records->where('status', 'excused')->count();
            $totalDays = $records->count();

            $pct = $totalDays > 0
                ? (int) round((($presentDays + $lateDays) / $totalDays) * 100)
                : 100;

            return [
                'student_id' => $student->id,
                'roll_no' => $student->roll_no,
                'student_name' => $student->name,
                'class_name' => $student->section?->schoolClass?->name ?? '-',
                'section_name' => $student->section?->name ?? '-',
                'total_days' => $totalDays,
                'present_days' => $presentDays,
                'late_days' => $lateDays,
                'absent_days' => $absentDays,
                'excused_days' => $excusedDays,
                'attendance_pct' => $pct,
            ];
        })->values();

        return response()->json([
            'rows' => $rows,
            'classes' => SchoolClass::orderBy('order')->get(),
            'sections' => Section::orderBy('class_id')->orderBy('name')->get(),
        ]);
    }
}
