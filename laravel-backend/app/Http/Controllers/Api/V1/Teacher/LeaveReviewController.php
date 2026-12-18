<?php

namespace App\Http\Controllers\Api\V1\Teacher;

use App\Http\Controllers\Controller;
use App\Models\LeaveRequest;
use App\Models\Section;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LeaveReviewController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $mySectionIds = Section::where('class_teacher_id', $request->user()->id)->pluck('id');

        $leaves = LeaveRequest::with(['student.section.schoolClass', 'parent'])
            ->whereHas('student', fn ($q) => $q->whereIn('section_id', $mySectionIds))
            ->latest('created_at')
            ->get()
            ->map(function (LeaveRequest $leave) {
                $st = $leave->student;
                $sec = $st?->section;
                $cls = $sec?->schoolClass;

                return [
                    'leave' => [
                        'id' => $leave->id,
                        'student_id' => $leave->student_id,
                        'parent_id' => $leave->parent_id,
                        'start_date' => $leave->start_date,
                        'end_date' => $leave->end_date,
                        'reason' => $leave->reason,
                        'status' => $leave->status,
                        'reviewed_by' => $leave->reviewed_by,
                        'reviewed_at' => $leave->reviewed_at,
                        'created_at' => optional($leave->created_at)->toDateString(),
                    ],
                    'student_name' => $st?->name ?? 'Student',
                    'roll_no' => $st?->roll_no ?? '-',
                    'class_section_label' => ($cls && $sec) ? "{$cls->name} · Sec {$sec->name}" : '-',
                    'parent_name' => $leave->parent?->name ?? ($st?->guardian_name ?? 'Parent'),
                ];
            })->values();

        return response()->json($leaves);
    }

    public function review(Request $request, LeaveRequest $leaveRequest): JsonResponse
    {
        $leaveRequest->load('student.section');
        abort_if(
            $leaveRequest->student?->section?->class_teacher_id !== $request->user()->id,
            403,
            'You can only review leave requests for your assigned classrooms.'
        );

        $validated = $request->validate([
            'status' => ['required', 'in:approved,rejected'],
        ]);

        $leaveRequest->update([
            'status' => $validated['status'],
            'reviewed_by' => $request->user()->id,
            'reviewed_at' => now()->toDateString(),
        ]);

        return response()->json($leaveRequest->fresh());
    }
}
