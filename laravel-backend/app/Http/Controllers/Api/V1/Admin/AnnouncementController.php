<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class AnnouncementController extends Controller
{
    public static function pruneExpired(): void
    {
        $today = Carbon::today()->toDateString();
        Announcement::whereDate('circular_date', '<', $today)->delete();
    }

    public function index(): JsonResponse
    {
        self::pruneExpired();

        $announcements = Announcement::with('readers')
            ->orderBy('circular_date')
            ->latest('published_at')
            ->get()
            ->map(fn (Announcement $a) => self::formatAnnouncement($a));

        return response()->json([
            'announcements' => $announcements,
            'classes' => SchoolClass::orderBy('order')->get(),
            'sections' => Section::orderBy('class_id')->orderBy('name')->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'min:4', 'max:200'],
            'body' => ['required', 'string', 'min:10'],
            'audience' => ['required', 'in:all,teachers,parents,section'],
            'priority' => ['required', 'in:normal,urgent'],
            'target_section_id' => ['required_if:audience,section', 'nullable', 'integer', 'exists:sections,id'],
            'circular_date' => ['nullable', 'date', 'after_or_equal:today'],
            'scheduled_for' => ['nullable', 'date', 'after_or_equal:today'],
            'attachment' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png,webp', 'max:5120'],
        ]);

        $circularDate = $validated['circular_date'] ?? $validated['scheduled_for'] ?? Carbon::today()->toDateString();

        $attachmentName = null;
        $attachmentUrl = null;

        if ($request->hasFile('attachment')) {
            $file = $request->file('attachment');
            $attachmentName = basename($file->getClientOriginalName());
            $storedPath = $file->store('announcements', 'public');
            $attachmentUrl = Storage::disk('public')->url($storedPath);
        }

        $targetCount = match ($validated['audience']) {
            'teachers' => User::where('role', 'teacher')->where('is_active', true)->count(),
            'parents' => User::where('role', 'parent')->where('is_active', true)->count(),
            'section' => Student::where('section_id', $validated['target_section_id'])->where('is_active', true)->count(),
            default => User::where('is_active', true)->count(),
        };

        $announcement = Announcement::create([
            'title' => trim($validated['title']),
            'body' => trim($validated['body']),
            'audience' => $validated['audience'],
            'target_section_id' => $validated['audience'] === 'section'
                ? $validated['target_section_id']
                : null,
            'priority' => $validated['priority'],
            'attachment_name' => $attachmentName,
            'attachment_url' => $attachmentUrl,
            'circular_date' => $circularDate,
            'published_at' => now(),
            'scheduled_for' => $circularDate,
            'created_by' => $request->user()->id,
            'target_count' => max($targetCount, 1),
        ]);

        $announcement->readers()->syncWithoutDetaching([$request->user()->id]);

        return response()->json(self::formatAnnouncement($announcement->load('readers')), 201);
    }

    public function destroy(Announcement $announcement): JsonResponse
    {
        $announcement->delete();

        return response()->json(['deleted_id' => $announcement->id, 'message' => 'Circular deleted.']);
    }

    public static function formatAnnouncement(Announcement $a): array
    {
        return [
            'id' => $a->id,
            'title' => $a->title,
            'body' => $a->body,
            'audience' => $a->audience,
            'target_section_id' => $a->target_section_id,
            'priority' => $a->priority,
            'attachment_name' => $a->attachment_name,
            'attachment_url' => $a->attachment_url,
            'circular_date' => $a->circular_date,
            'published_at' => optional($a->published_at)->toIso8601String(),
            'scheduled_for' => $a->scheduled_for,
            'created_by' => $a->created_by,
            'read_by_user_ids' => $a->readers->pluck('id')->values()->all(),
            'target_count' => (int) $a->target_count,
        ];
    }
}
