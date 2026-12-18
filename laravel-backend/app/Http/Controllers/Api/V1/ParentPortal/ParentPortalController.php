<?php

namespace App\Http\Controllers\Api\V1\ParentPortal;

use App\Http\Controllers\Api\V1\Admin\AnnouncementController;
use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\AttendanceRecord;
use App\Models\LeaveRequest;
use App\Models\Student;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ParentPortalController extends Controller
{
    public function children(Request $request): JsonResponse
    {
        $children = $request->user()
            ->children()
            ->with(['section.schoolClass', 'section.classTeacher'])
            ->where('students.is_active', true)
            ->orderBy('students.name')
            ->get()
            ->map(function (Student $student) {
                $section = $student->section;
                return [
                    'student' => $student,
                    'class_info' => $section?->schoolClass,
                    'section' => $section,
                    'teacher_name' => $section?->classTeacher?->name ?? 'Class Teacher',
                ];
            })->values();

        return response()->json($children);
    }

    public function attendance(Request $request, Student $student): JsonResponse
    {
        abort_unless(
            $request->user()->children()->where('students.id', $student->id)->exists(),
            403,
            'You do not have permission to view attendance for this student.'
        );

        $validated = $request->validate([
            'year' => ['required', 'integer', 'min:2020', 'max:2100'],
            'month' => ['required', 'integer', 'min:1', 'max:12'],
        ]);

        $monthStart = Carbon::createFromDate((int) $validated['year'], (int) $validated['month'], 1)->startOfMonth();
        $monthEnd = $monthStart->copy()->endOfMonth();

        $monthRecords = AttendanceRecord::where('student_id', $student->id)
            ->whereBetween('date', [$monthStart->toDateString(), $monthEnd->toDateString()])
            ->orderBy('date')
            ->get();

        $present = $monthRecords->where('status', 'present')->count();
        $absent = $monthRecords->where('status', 'absent')->count();
        $late = $monthRecords->where('status', 'late')->count();
        $excused = $monthRecords->where('status', 'excused')->count();
        $total = $monthRecords->count();
        $pct = $total > 0 ? (int) round((($present + $late) / $total) * 100) : 100;

        return response()->json([
            'summary' => [
                'total_school_days' => $total,
                'present_days' => $present,
                'absent_days' => $absent,
                'late_days' => $late,
                'excused_days' => $excused,
                'attendance_pct' => $pct,
            ],
            'month_records' => $monthRecords,
        ]);
    }

    public function announcements(Request $request): JsonResponse
    {
        $sectionId = $request->integer('section_id') ?: null;
        $childSectionIds = $request->user()->children()->pluck('section_id')->unique()->all();

        AnnouncementController::pruneExpired();
        $today = Carbon::today()->toDateString();

        $items = Announcement::with('readers')
            ->whereDate('circular_date', $today)
            ->where(function ($q) use ($sectionId, $childSectionIds) {
                $q->whereIn('audience', ['all', 'parents'])
                    ->orWhere(function ($sub) use ($sectionId, $childSectionIds) {
                        $sub->where('audience', 'section');
                        if ($sectionId && in_array($sectionId, $childSectionIds, true)) {
                            $sub->where('target_section_id', $sectionId);
                        } else {
                            $sub->whereIn('target_section_id', $childSectionIds);
                        }
                    });
            })
            ->latest('published_at')
            ->get()
            ->map(fn (Announcement $a) => AnnouncementController::formatAnnouncement($a));

        return response()->json($items);
    }

    public function leaveRequests(Request $request): JsonResponse
    {
        $studentId = $request->integer('student_id') ?: null;

        $requests = LeaveRequest::where('parent_id', $request->user()->id)
            ->when($studentId, fn ($q) => $q->where('student_id', $studentId))
            ->latest('created_at')
            ->get();

        return response()->json($requests);
    }

    public function submitLeaveRequest(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'student_id' => ['required', 'integer', 'exists:students,id'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'reason' => ['required', 'string', 'min:6', 'max:1000'],
        ]);

        abort_unless(
            $request->user()->children()->where('students.id', $validated['student_id'])->exists(),
            403,
            'You can only submit leave requests for your own children.'
        );

        $leave = LeaveRequest::create([
            'student_id' => $validated['student_id'],
            'parent_id' => $request->user()->id,
            'start_date' => $validated['start_date'],
            'end_date' => $validated['end_date'],
            'reason' => trim($validated['reason']),
            'status' => 'pending',
        ]);

        return response()->json($leave, 201);
    }
}
