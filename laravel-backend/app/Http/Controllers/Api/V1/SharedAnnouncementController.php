<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Admin\AnnouncementController;
use App\Http\Controllers\Controller;
use App\Models\Announcement;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SharedAnnouncementController extends Controller
{
    public function markRead(Request $request, Announcement $announcement): JsonResponse
    {
        $announcement->readers()->syncWithoutDetaching([$request->user()->id]);

        return response()->json(
            AnnouncementController::formatAnnouncement($announcement->load('readers'))
        );
    }
}
