import { apiClient } from './axios';
import { normalizeUser, unwrapLaravelResource } from './laravelAdapters';
import type { AuthResponse, User } from '../types/school';

export interface LoginPayload {
  email: string;
  password: string;
  remember?: boolean;
  deviceName?: string;
}

export interface UpdateProfilePayload {
  name: string;
  phone: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export const authApi = {
  async login(payload: LoginPayload): Promise<AuthResponse> {
    const { data } = await apiClient.post<unknown>('/auth/login', {
      email: payload.email.trim(),
      password: payload.password,
      remember: Boolean(payload.remember),
      device_name: payload.deviceName || 'vt-kindergarten-web',
    });

    const unwrapped = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    const rawToken =
      unwrapped.token ??
      unwrapped.access_token ??
      unwrapped.plainTextToken ??
      (data as Record<string, unknown>)?.token ??
      (data as Record<string, unknown>)?.access_token;

    const rawUser = unwrapped.user ?? (data as Record<string, unknown>)?.user;

    if (typeof rawToken !== 'string' || !rawToken || !rawUser) {
      throw new Error('Invalid authentication response from Laravel server.');
    }

    return {
      token: rawToken,
      user: normalizeUser(rawUser),
    };
  },

  async me(): Promise<User> {
    const { data } = await apiClient.get<unknown>('/auth/me');
    const unwrapped = unwrapLaravelResource<Record<string, unknown>>(data);
    const rawUser = unwrapped && 'user' in unwrapped ? unwrapped.user : unwrapped;
    return normalizeUser(rawUser);
  },

  async logout(): Promise<void> {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Proceed cleanly with local in-memory sign-out even if token already expired
    }
  },

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    const { data } = await apiClient.post<unknown>('/auth/forgot-password', {
      email: email.trim(),
    });
    const unwrapped = unwrapLaravelResource<Record<string, unknown>>(data) || {};
    return {
      message:
        typeof unwrapped.message === 'string' && unwrapped.message
          ? unwrapped.message
          : `Password reset instructions sent to ${email.trim()}.`,
    };
  },

  async updateProfile(_userId: number, payload: UpdateProfilePayload): Promise<User> {
    const { data } = await apiClient.put<unknown>('/auth/profile', {
      name: payload.name.trim(),
      phone: payload.phone.trim(),
    });
    const unwrapped = unwrapLaravelResource<Record<string, unknown>>(data);
    const rawUser = unwrapped && 'user' in unwrapped ? unwrapped.user : unwrapped;
    return normalizeUser(rawUser);
  },

  async changePassword(_userId: number, payload: ChangePasswordPayload): Promise<void> {
    await apiClient.put('/auth/password', {
      current_password: payload.currentPassword,
      password: payload.newPassword,
      password_confirmation: payload.confirmPassword,
      new_password: payload.newPassword,
      new_password_confirmation: payload.confirmPassword,
    });
  },
};
