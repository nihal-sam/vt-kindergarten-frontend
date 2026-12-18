<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PeopleController extends Controller
{
    public function index(): JsonResponse
    {
        $teachers = User::where('role', 'teacher')->orderBy('name')->get();
        $parents = User::where('role', 'parent')->with('children:id')->orderBy('name')->get();
        $students = Student::with('parents:id')->orderBy('roll_no')->get();

        return response()->json([
            'teachers' => $teachers->map(fn (User $t) => [
                'id' => $t->id,
                'name' => $t->name,
                'username' => $t->username,
                'email' => $t->email,
                'phone' => $t->phone,
                'role' => $t->role,
                'is_active' => (bool) $t->is_active,
                'subject_specialty' => $t->subject_specialty,
                'created_at' => optional($t->created_at)->toDateString(),
            ]),
            'parents' => $parents->map(fn (User $p) => [
                'id' => $p->id,
                'name' => $p->name,
                'username' => $p->username,
                'email' => $p->email,
                'phone' => $p->phone,
                'role' => $p->role,
                'is_active' => (bool) $p->is_active,
                'child_ids' => $p->children->pluck('id')->values()->all(),
                'created_at' => optional($p->created_at)->toDateString(),
            ]),
            'students' => $students->map(fn (Student $s) => [
                'id' => $s->id,
                'roll_no' => $s->roll_no,
                'name' => $s->name,
                'section_id' => $s->section_id,
                'parent_ids' => $s->parents->pluck('id')->values()->all(),
                'guardian_name' => $s->guardian_name,
                'guardian_phone' => $s->guardian_phone,
                'admission_date' => $s->admission_date,
                'is_active' => (bool) $s->is_active,
            ]),
            'classes' => SchoolClass::orderBy('order')->get(),
            'sections' => Section::orderBy('class_id')->orderBy('name')->get(),
        ]);
    }

    public function storeTeacher(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'username' => ['required', 'string', 'min:3', 'max:32', 'regex:/^[a-zA-Z0-9._-]+$/', 'unique:users,username'],
            'email' => ['required', 'email', 'unique:users,email'],
            'phone' => ['required', 'string', 'min:7', 'max:30'],
            'password' => ['required', 'string', 'min:6'],
            'subject_specialty' => ['nullable', 'string', 'max:120'],
        ]);

        $teacher = User::create([
            'name' => trim($validated['name']),
            'username' => strtolower(trim($validated['username'])),
            'email' => strtolower(trim($validated['email'])),
            'phone' => trim($validated['phone']),
            'role' => 'teacher',
            'is_active' => true,
            'subject_specialty' => $validated['subject_specialty'] ?? 'General Early Childhood',
            'password' => Hash::make($validated['password']),
        ]);

        return response()->json($teacher, 201);
    }

    public function toggleTeacherStatus(User $teacher): JsonResponse
    {
        abort_if($teacher->role !== 'teacher', 404, 'Teacher account not found.');

        $teacher->update(['is_active' => ! $teacher->is_active]);

        return response()->json($teacher->fresh());
    }

    public function storeStudent(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'roll_no' => ['required', 'string', 'min:3', 'max:40', 'unique:students,roll_no'],
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'section_id' => ['required', 'integer', 'exists:sections,id'],
            'guardian_name' => ['required', 'string', 'min:2', 'max:120'],
            'guardian_phone' => ['required', 'string', 'min:7', 'max:30'],
            'parent_id' => [
                'nullable',
                'integer',
                Rule::exists('users', 'id')->where(fn ($q) => $q->where('role', 'parent')),
            ],
        ]);

        $student = DB::transaction(function () use ($validated) {
            $student = Student::create([
                'roll_no' => strtoupper(trim($validated['roll_no'])),
                'name' => trim($validated['name']),
                'section_id' => $validated['section_id'],
                'guardian_name' => trim($validated['guardian_name']),
                'guardian_phone' => trim($validated['guardian_phone']),
                'admission_date' => now()->toDateString(),
                'is_active' => true,
            ]);

            if (! empty($validated['parent_id'])) {
                $student->parents()->syncWithoutDetaching([$validated['parent_id']]);
            }

            return $student->load('parents:id');
        });

        return response()->json([
            'id' => $student->id,
            'roll_no' => $student->roll_no,
            'name' => $student->name,
            'section_id' => $student->section_id,
            'parent_ids' => $student->parents->pluck('id')->values()->all(),
            'guardian_name' => $student->guardian_name,
            'guardian_phone' => $student->guardian_phone,
            'admission_date' => $student->admission_date,
            'is_active' => (bool) $student->is_active,
        ], 201);
    }

    public function bulkImportStudents(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'students' => ['required', 'array', 'min:1', 'max:500'],
            'students.*.roll_no' => ['required', 'string', 'min:2', 'max:40'],
            'students.*.name' => ['required', 'string', 'min:2', 'max:120'],
            'students.*.section_id' => ['required', 'integer', 'exists:sections,id'],
            'students.*.guardian_name' => ['required', 'string', 'min:2', 'max:120'],
            'students.*.guardian_phone' => ['required', 'string', 'min:7', 'max:30'],
        ]);

        $imported = 0;
        $skipped = 0;

        DB::transaction(function () use ($validated, &$imported, &$skipped) {
            foreach ($validated['students'] as $row) {
                $rollNo = strtoupper(trim($row['roll_no']));
                if (Student::where('roll_no', $rollNo)->exists()) {
                    $skipped++;
                    continue;
                }

                Student::create([
                    'roll_no' => $rollNo,
                    'name' => trim($row['name']),
                    'section_id' => $row['section_id'],
                    'guardian_name' => trim($row['guardian_name']),
                    'guardian_phone' => trim($row['guardian_phone']),
                    'admission_date' => now()->toDateString(),
                    'is_active' => true,
                ]);
                $imported++;
            }
        });

        return response()->json([
            'imported_count' => $imported,
            'skipped_duplicates' => $skipped,
        ]);
    }

    public function storeParent(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'username' => ['required', 'string', 'min:3', 'max:32', 'regex:/^[a-zA-Z0-9._-]+$/', 'unique:users,username'],
            'email' => ['required', 'email', 'unique:users,email'],
            'phone' => ['required', 'string', 'min:7', 'max:30'],
            'password' => ['required', 'string', 'min:6'],
            'child_ids' => ['nullable', 'array'],
            'child_ids.*' => ['integer', 'exists:students,id'],
        ]);

        $parent = DB::transaction(function () use ($validated) {
            $parent = User::create([
                'name' => trim($validated['name']),
                'username' => strtolower(trim($validated['username'])),
                'email' => strtolower(trim($validated['email'])),
                'phone' => trim($validated['phone']),
                'role' => 'parent',
                'is_active' => true,
                'password' => Hash::make($validated['password']),
            ]);

            if (! empty($validated['child_ids'])) {
                $parent->children()->sync($validated['child_ids']);
            }

            return $parent->load('children:id');
        });

        return response()->json([
            'id' => $parent->id,
            'name' => $parent->name,
            'username' => $parent->username,
            'email' => $parent->email,
            'phone' => $parent->phone,
            'role' => $parent->role,
            'is_active' => (bool) $parent->is_active,
            'child_ids' => $parent->children->pluck('id')->values()->all(),
            'created_at' => optional($parent->created_at)->toDateString(),
        ], 201);
    }

    public function linkChildren(Request $request, User $parent): JsonResponse
    {
        abort_if($parent->role !== 'parent', 404, 'Parent account not found.');

        $validated = $request->validate([
            'child_ids' => ['required', 'array'],
            'child_ids.*' => ['integer', 'exists:students,id'],
        ]);

        $parent->children()->sync($validated['child_ids']);
        $parent->load('children:id');

        return response()->json([
            'id' => $parent->id,
            'name' => $parent->name,
            'email' => $parent->email,
            'phone' => $parent->phone,
            'role' => $parent->role,
            'is_active' => (bool) $parent->is_active,
            'child_ids' => $parent->children->pluck('id')->values()->all(),
            'created_at' => optional($parent->created_at)->toDateString(),
        ]);
    }
}
