<?php

namespace App\Http\Controllers\Api\V1\Teacher;

use App\Http\Controllers\Api\V1\Admin\AnnouncementController;
use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\AttendanceRecord;
use App\Models\LeaveRequest;
use App\Models\Section;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TeacherDashboardController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $teacher = $request->user();
        $today = Carbon::today()->toDateString();

        $mySections = Section::with([
            'schoolClass',
            'students' => fn ($q) => $q->where('is_active', true),
        ])->where('class_teacher_id', $teacher->id)->get();

        $mySectionIds = $mySections->pluck('id');
        $todayBySection = AttendanceRecord::whereIn('section_id', $mySectionIds)
            ->whereDate('date', $today)
            ->get()
            ->groupBy('section_id');

        $assignedSections = $mySections->map(function (Section $sec) use ($todayBySection) {
            $recs = $todayBySection->get($sec->id, collect());
            return [
                'section_id' => $sec->id,
                'class_name' => $sec->schoolClass?->name ?? 'Class',
                'section_name' => $sec->name,
                'room_number' => $sec->room_number,
                'student_count' => $sec->students->count(),
                'is_submitted_today' => $recs->isNotEmpty(),
                'today_stats' => [
                    'present' => $recs->where('status', 'present')->count(),
                    'absent' => $recs->where('status', 'absent')->count(),
                    'late' => $recs->where('status', 'late')->count(),
                    'excused' => $recs->where('status', 'excused')->count(),
                ],
            ];
        })->values();

        $pendingLeaveCount = LeaveRequest::where('status', 'pending')
            ->whereHas('student', fn ($q) => $q->whereIn('section_id', $mySectionIds))
            ->count();

        AnnouncementController::pruneExpired();
        $announcements = Announcement::with('readers')
            ->whereDate('circular_date', $today)
            ->where(function ($q) use ($mySectionIds) {
                $q->whereIn('audience', ['all', 'teachers'])
                    ->orWhere(function ($sub) use ($mySectionIds) {
                        $sub->where('audience', 'section')
                            ->whereIn('target_section_id', $mySectionIds);
                    });
            })
            ->latest('published_at')
            ->get()
            ->map(fn (Announcement $a) => AnnouncementController::formatAnnouncement($a));

        return response()->json([
            'assigned_sections' => $assignedSections,
            'pending_leave_count' => $pendingLeaveCount,
            'announcements' => $announcements,
        ]);
    }
}
