import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { useAuth } from '../../auth/AuthContext';
import { authApi } from '../../api/auth.api';
import { applyLaravelErrorsToForm, extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';

const profileSchema = z.object({
  name: z.string().min(2, 'Full name is required'),
  phone: z.string().min(7, 'Enter a valid contact phone number'),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(6, 'Enter your current password'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    confirmPassword: z.string().min(8, 'Confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Password confirmation does not match',
    path: ['confirmPassword'],
  });

type ProfileFormValues = z.infer<typeof profileSchema>;
type PasswordFormValues = z.infer<typeof passwordSchema>;

export function ProfilePage() {
  const { user, updateProfile } = useAuth();

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name || '',
      phone: user?.phone || '',
    },
  });

  useEffect(() => {
    if (user) {
      profileForm.reset({
        name: user.name,
        phone: user.phone,
      });
    }
  }, [user, profileForm]);

  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSaveProfile = async (values: ProfileFormValues) => {
    try {
      await updateProfile(values);
      toast.success('Profile details updated.');
    } catch (err) {
      const mapped = applyLaravelErrorsToForm(err, profileForm.setError);
      if (!mapped) toast.error(extractApiErrorMessage(err));
    }
  };

  const onChangePassword = async (values: PasswordFormValues) => {
    if (!user) return;
    try {
      await authApi.changePassword(user.id, values);
      passwordForm.reset();
      toast.success('Password updated successfully.');
    } catch (err) {
      const mapped = applyLaravelErrorsToForm(err, passwordForm.setError);
      if (!mapped) toast.error(extractApiErrorMessage(err));
    }
  };

  const roleTitle =
    user?.role === 'admin'
      ? 'Principal / Administrator'
      : user?.role === 'teacher'
        ? 'Class Teacher'
        : 'Parent / Guardian';

  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 shadow-sm">
        <div className="pb-4 border-b border-[var(--app-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--app-text-primary)]">Account Information</h2>
            <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
              {roleTitle} · <span className="font-mono text-[var(--app-accent)] font-semibold">@{user?.username}</span> · {user?.email}
            </p>
          </div>
        </div>

        <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                {...profileForm.register('name')}
                className="w-full h-10 px-3.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
              />
              {profileForm.formState.errors.name && (
                <p className="text-xs text-rose-500 mt-1">
                  {profileForm.formState.errors.name.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                Phone Number
              </label>
              <input
                id="profile-phone"
                type="text"
                {...profileForm.register('phone')}
                className="w-full h-10 px-3.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
              />
              {profileForm.formState.errors.phone && (
                <p className="text-xs text-rose-500 mt-1">
                  {profileForm.formState.errors.phone.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" isLoading={profileForm.formState.isSubmitting}>
              Save Profile
            </Button>
          </div>
        </form>
      </div>

      <div className="bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-xl p-6 shadow-sm">
        <div className="pb-4 border-b border-[var(--app-border)]">
          <h2 className="text-base font-semibold text-[var(--app-text-primary)]">Change Password</h2>
          <p className="text-xs text-[var(--app-text-muted)] mt-0.5">
            Choose a strong password with at least 8 characters.
          </p>
        </div>

        <form onSubmit={passwordForm.handleSubmit(onChangePassword)} className="mt-5 space-y-4">
          <div>
            <label htmlFor="current-password" className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
              Current Password
            </label>
            <input
              id="current-password"
              type="password"
              {...passwordForm.register('currentPassword')}
              className="w-full h-10 px-3.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
            />
            {passwordForm.formState.errors.currentPassword && (
              <p className="text-xs text-rose-500 mt-1">
                {passwordForm.formState.errors.currentPassword.message}
              </p>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-password" className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                {...passwordForm.register('newPassword')}
                className="w-full h-10 px-3.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
              />
              {passwordForm.formState.errors.newPassword && (
                <p className="text-xs text-rose-500 mt-1">
                  {passwordForm.formState.errors.newPassword.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-xs font-medium text-[var(--app-text-secondary)] mb-1.5">
                Confirm New Password
              </label>
              <input
                id="confirm-password"
                type="password"
                {...passwordForm.register('confirmPassword')}
                className="w-full h-10 px-3.5 rounded-lg bg-[var(--app-bg-inset)] border border-[var(--app-border)] text-sm text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
              />
              {passwordForm.formState.errors.confirmPassword && (
                <p className="text-xs text-rose-500 mt-1">
                  {passwordForm.formState.errors.confirmPassword.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="secondary" isLoading={passwordForm.formState.isSubmitting}>
              Update Password
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
