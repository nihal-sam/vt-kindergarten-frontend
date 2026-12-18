import type { AxiosError } from 'axios';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import type { LaravelValidationErrorResponse } from '../types/school';

export class ApiValidationError extends Error {
  status: number;
  errors: Record<string, string[]>;

  constructor(message: string, errors: Record<string, string[]> = {}, status = 422) {
    super(message);
    this.name = 'ApiValidationError';
    this.status = status;
    this.errors = errors;
  }
}

const LARAVEL_FIELD_ALIASES: Record<string, string> = {
  roll_no: 'rollNo',
  section_id: 'sectionId',
  class_id: 'classId',
  guardian_name: 'guardianName',
  guardian_phone: 'guardianPhone',
  parent_id: 'parentId',
  subject_specialty: 'subjectSpecialty',
  current_password: 'currentPassword',
  new_password: 'newPassword',
  new_password_confirmation: 'confirmPassword',
  password_confirmation: 'confirmPassword',
  confirm_password: 'confirmPassword',
  target_section_id: 'targetSectionId',
  scheduled_for: 'scheduledFor',
  start_date: 'startDate',
  end_date: 'endDate',
  age_group: 'ageGroup',
  room_number: 'roomNumber',
  access_code: 'accessCode',
};

export function extractApiErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof ApiValidationError) {
    const firstFieldError = Object.values(error.errors).find(
      (arr) => Array.isArray(arr) && arr.length > 0
    )?.[0];
    return firstFieldError || error.message;
  }
  const axiosErr = error as AxiosError<LaravelValidationErrorResponse> | undefined;
  if (axiosErr?.response?.data?.message) {
    return axiosErr.response.data.message;
  }
  if (axiosErr?.code === 'ERR_NETWORK' || (!axiosErr?.response && axiosErr?.isAxiosError)) {
    return 'Unable to reach the API server. If the server is waking up, please wait a few seconds and try again.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function applyLaravelErrorsToForm<TFieldValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TFieldValues>
): boolean {
  let validationMap: Record<string, string[]> | undefined;

  if (error instanceof ApiValidationError) {
    validationMap = error.errors;
  } else {
    const axiosErr = error as AxiosError<LaravelValidationErrorResponse> | undefined;
    if (axiosErr?.response?.status === 422 && axiosErr.response.data?.errors) {
      validationMap = axiosErr.response.data.errors;
    }
  }

  if (!validationMap) return false;

  let applied = false;
  for (const [rawField, messages] of Object.entries(validationMap)) {
    if (Array.isArray(messages) && messages.length > 0) {
      const normalizedField = LARAVEL_FIELD_ALIASES[rawField] || rawField;
      setError(normalizedField as Path<TFieldValues>, {
        type: 'server',
        message: messages[0],
      });
      applied = true;
    }
  }
  return applied;
}
