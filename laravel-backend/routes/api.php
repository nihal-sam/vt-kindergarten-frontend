<?php

use App\Http\Controllers\Api\V1\Admin\AcademicController;
use App\Http\Controllers\Api\V1\Admin\AnnouncementController;
use App\Http\Controllers\Api\V1\Admin\PeopleController;
use App\Http\Controllers\Api\V1\Admin\PrincipalDashboardController;
use App\Http\Controllers\Api\V1\Admin\ReportController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\ParentPortal\ParentPortalController;
use App\Http\Controllers\Api\V1\SharedAnnouncementController;
use App\Http\Controllers\Api\V1\Teacher\AttendanceController;
use App\Http\Controllers\Api\V1\Teacher\LeaveReviewController;
use App\Http\Controllers\Api\V1\Teacher\TeacherDashboardController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    // Public Auth
    Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:5,1');

    // Authenticated Endpoints
    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::put('/auth/profile', [AuthController::class, 'updateProfile']);
        Route::put('/auth/password', [AuthController::class, 'changePassword']);

        Route::post('/announcements/{announcement}/read', [SharedAnnouncementController::class, 'markRead']);

        // Principal / Admin Portal
        Route::prefix('admin')->middleware('role:admin')->group(function () {
            Route::get('/dashboard', [PrincipalDashboardController::class, 'index']);

            Route::get('/academics', [AcademicController::class, 'index']);
            Route::post('/academic-years', [AcademicController::class, 'storeYear']);
            Route::post('/academic-years/{academicYear}/activate', [AcademicController::class, 'activateYear']);
            Route::post('/classes', [AcademicController::class, 'storeClass']);
            Route::post('/sections', [AcademicController::class, 'storeSection']);
            Route::put('/sections/{section}/class-teacher', [AcademicController::class, 'assignClassTeacher']);
            Route::post('/subjects', [AcademicController::class, 'storeSubject']);
            Route::put('/assignments/subject', [AcademicController::class, 'assignSubjectTeacher']);

            Route::get('/people', [PeopleController::class, 'index']);
            Route::post('/teachers', [PeopleController::class, 'storeTeacher']);
            Route::patch('/teachers/{teacher}/toggle-status', [PeopleController::class, 'toggleTeacherStatus']);
            Route::post('/students', [PeopleController::class, 'storeStudent']);
            Route::post('/students/bulk-import', [PeopleController::class, 'bulkImportStudents']);
            Route::post('/parents', [PeopleController::class, 'storeParent']);
            Route::put('/parents/{parent}/children', [PeopleController::class, 'linkChildren']);

            Route::get('/announcements', [AnnouncementController::class, 'index']);
            Route::post('/announcements', [AnnouncementController::class, 'store']);
            Route::delete('/announcements/{announcement}', [AnnouncementController::class, 'destroy']);

            Route::get('/reports/attendance', [ReportController::class, 'attendance']);
        });

        // Teacher Portal
        Route::prefix('teacher')->middleware('role:teacher')->group(function () {
            Route::get('/dashboard', [TeacherDashboardController::class, 'index']);
            Route::get('/sections/{section}/attendance', [AttendanceController::class, 'roster']);
            Route::post('/sections/{section}/attendance', [AttendanceController::class, 'store']);
            Route::get('/attendance-history', [AttendanceController::class, 'monthlyRegister']);
            Route::get('/leave-requests', [LeaveReviewController::class, 'index']);
            Route::patch('/leave-requests/{leaveRequest}', [LeaveReviewController::class, 'review']);
        });

        // Parent Portal
        Route::prefix('parent')->middleware('role:parent')->group(function () {
            Route::get('/children', [ParentPortalController::class, 'children']);
            Route::get('/children/{student}/attendance', [ParentPortalController::class, 'attendance']);
            Route::get('/announcements', [ParentPortalController::class, 'announcements']);
            Route::get('/leave-requests', [ParentPortalController::class, 'leaveRequests']);
            Route::post('/leave-requests', [ParentPortalController::class, 'submitLeaveRequest']);
        });
    });
});
