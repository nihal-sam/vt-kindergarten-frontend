<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\AttendanceRecord;
use App\Models\LeaveRequest;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;

class PrincipalDashboardController extends Controller
{
    public function index(): JsonResponse
    {
        $today = Carbon::today()->toDateString();

        $totalStudents = Student::where('is_active', true)->count();
        $totalTeachers = User::where('role', 'teacher')->where('is_active', true)->count();
        $pendingLeaves = LeaveRequest::where('status', 'pending')->count();

        $sections = Section::with([
            'schoolClass',
            'classTeacher',
            'students' => fn ($q) => $q->where('is_active', true),
        ])->get();

        $todayBySection = AttendanceRecord::whereDate('date', $today)
            ->get()
            ->groupBy('section_id');

        $classStatuses = $sections->map(function (Section $section) use ($todayBySection) {
            $records = $todayBySection->get($section->id, collect());
            $isSubmitted = $records->isNotEmpty();

            return [
                'section_id' => $section->id,
                'class_name' => $section->schoolClass?->name ?? 'Class',
                'section_name' => $section->name,
                'teacher_name' => $section->classTeacher?->name ?? 'Unassigned',
                'total_students' => $section->students->count(),
                'present_count' => $records->where('status', 'present')->count(),
                'absent_count' => $records->where('status', 'absent')->count(),
                'late_count' => $records->where('status', 'late')->count(),
                'excused_count' => $records->where('status', 'excused')->count(),
                'is_submitted' => $isSubmitted,
                'submitted_at' => $isSubmitted ? optional($records->max('updated_at'))->toIso8601String() : null,
            ];
        })->values();

        $allToday = AttendanceRecord::whereDate('date', $today)->get();
        $todayTotal = $allToday->count();
        $todayPresentOrLate = $allToday->whereIn('status', ['present', 'late'])->count();
        $todayRate = $todayTotal > 0 ? (int) round(($todayPresentOrLate / $todayTotal) * 100) : 0;

        $recentAnnouncements = Announcement::with('readers')
            ->latest('published_at')
            ->take(4)
            ->get()
            ->map(fn (Announcement $a) => AnnouncementController::formatAnnouncement($a));

        return response()->json([
            'kpis' => [
                'total_students' => $totalStudents,
                'total_teachers' => $totalTeachers,
                'today_attendance_rate' => $todayRate,
                'pending_leave_requests' => $pendingLeaves,
                'submitted_sections_count' => $classStatuses->where('is_submitted', true)->count(),
                'total_sections_count' => $classStatuses->count(),
            ],
            'trend_7_days' => $this->buildTrend(10),
            'trend_30_days' => $this->buildTrend(30),
            'class_statuses' => $classStatuses,
            'recent_announcements' => $recentAnnouncements,
        ]);
    }

    private function buildTrend(int $days): array
    {
        $startDate = Carbon::today()->subDays($days - 1)->toDateString();

        $grouped = AttendanceRecord::whereDate('date', '>=', $startDate)
            ->orderBy('date')
            ->get()
            ->groupBy(fn ($row) => Carbon::parse($row->date)->toDateString());

        $points = [];
        for ($i = $days - 1; $i >= 0; $i--) {
            $carbon = Carbon::today()->subDays($i);
            if ($carbon->isWeekend()) {
                continue;
            }
            $date = $carbon->toDateString();
            $records = $grouped->get($date, collect());
            if ($records->isEmpty()) {
                continue;
            }

            $present = $records->where('status', 'present')->count();
            $late = $records->where('status', 'late')->count();
            $absent = $records->whereIn('status', ['absent', 'excused'])->count();
            $total = $records->count();

            $points[] = [
                'date' => $date,
                'label' => $carbon->format('M j'),
                'present' => $present,
                'absent' => $absent,
                'late' => $late,
                'rate' => $total > 0 ? (int) round((($present + $late) / $total) * 100) : 0,
            ];
        }

        return $points;
    }
}
