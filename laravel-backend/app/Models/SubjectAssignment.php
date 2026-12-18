<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SubjectAssignment extends Model
{
    protected $fillable = ['section_id', 'subject_id', 'teacher_id'];
}
