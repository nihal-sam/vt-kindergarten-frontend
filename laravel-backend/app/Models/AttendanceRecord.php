<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AttendanceRecord extends Model
{
    protected $fillable = [
        'student_id',
        'section_id',
        'date',
        'status',
        'remark',
        'marked_by',
    ];
}
