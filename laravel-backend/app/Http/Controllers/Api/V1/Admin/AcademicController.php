<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\AcademicYear;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Subject;
use App\Models\SubjectAssignment;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class AcademicController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'academic_years' => AcademicYear::orderByDesc('start_date')->get(),
            'classes' => SchoolClass::orderBy('order')->get(),
            'sections' => Section::orderBy('class_id')->orderBy('name')->get(),
            'subjects' => Subject::orderBy('name')->get(),
            'subject_assignments' => SubjectAssignment::all(),
            'teachers' => User::where('role', 'teacher')->orderBy('name')->get([
                'id', 'name', 'email', 'phone', 'role', 'is_active', 'subject_specialty', 'created_at',
            ]),
        ]);
    }

    public function storeYear(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'label' => ['required', 'string', 'max:50', 'unique:academic_years,label'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after:start_date'],
        ]);

        $year = AcademicYear::create([
            'label' => trim($validated['label']),
            'start_date' => $validated['start_date'],
            'end_date' => $validated['end_date'],
            'is_active' => false,
        ]);

        return response()->json($year, 201);
    }

    public function activateYear(AcademicYear $academicYear): JsonResponse
    {
        DB::transaction(function () use ($academicYear) {
            AcademicYear::query()->update(['is_active' => false]);
            $academicYear->update(['is_active' => true]);
        });

        return response()->json(AcademicYear::orderByDesc('start_date')->get());
    }

    public function storeClass(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80', 'unique:school_classes,name'],
            'age_group' => ['required', 'string', 'max:50'],
        ]);

        $nextOrder = ((int) SchoolClass::max('order')) + 1;

        $class = SchoolClass::create([
            'name' => trim($validated['name']),
            'age_group' => trim($validated['age_group']),
            'order' => $nextOrder,
        ]);

        return response()->json($class, 201);
    }

    public function storeSection(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'class_id' => ['required', 'integer', 'exists:school_classes,id'],
            'name' => [
                'required',
                'string',
                'max:40',
                Rule::unique('sections')->where('class_id', $request->input('class_id')),
            ],
            'room_number' => ['required', 'string', 'max:50'],
        ]);

        $section = Section::create([
            'class_id' => $validated['class_id'],
            'name' => trim($validated['name']),
            'room_number' => trim($validated['room_number']),
            'class_teacher_id' => null,
        ]);

        return response()->json($section, 201);
    }

    public function assignClassTeacher(Request $request, Section $section): JsonResponse
    {
        $validated = $request->validate([
            'teacher_id' => [
                'nullable',
                'integer',
                Rule::exists('users', 'id')->where(fn ($q) => $q->where('role', 'teacher')),
            ],
        ]);

        $section->update([
            'class_teacher_id' => $validated['teacher_id'] ?? null,
        ]);

        return response()->json($section->fresh());
    }

    public function storeSubject(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['required', 'string', 'max:20', 'unique:subjects,code'],
        ]);

        $subject = Subject::create([
            'name' => trim($validated['name']),
            'code' => strtoupper(trim($validated['code'])),
        ]);

        return response()->json($subject, 201);
    }

    public function assignSubjectTeacher(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'section_id' => ['required', 'integer', 'exists:sections,id'],
            'subject_id' => ['required', 'integer', 'exists:subjects,id'],
            'teacher_id' => [
                'nullable',
                'integer',
                Rule::exists('users', 'id')->where(fn ($q) => $q->where('role', 'teacher')),
            ],
        ]);

        $assignment = SubjectAssignment::updateOrCreate(
            [
                'section_id' => $validated['section_id'],
                'subject_id' => $validated['subject_id'],
            ],
            [
                'teacher_id' => $validated['teacher_id'] ?? null,
            ]
        );

        return response()->json($assignment);
    }
}
