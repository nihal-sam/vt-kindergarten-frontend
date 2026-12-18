import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { authApi } from '../../api/auth.api';
import { applyLaravelErrorsToForm, extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { SchoolLogo } from '../../components/shared/SchoolLogo';
import { MontessoriSceneCanvas } from '../../components/three/MontessoriSceneCanvas';

const forgotSchema = z.object({
  email: z.string().email('Enter a valid school email address'),
});

type ForgotValues = z.infer<typeof forgotSchema>;

export function ForgotPasswordPage() {
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
  });

  const onSubmit = async (values: ForgotValues) => {
    try {
      const res = await authApi.requestPasswordReset(values.email);
      setSentMessage(res.message);
      toast.success('Reset link dispatched.');
    } catch (err) {
      const mapped = applyLaravelErrorsToForm(err, setError);
      if (!mapped) {
        toast.error(extractApiErrorMessage(err, 'Unable to send reset email'));
      }
    }
  };

  return (
    <div className="relative min-h-screen ocean-login-canvas flex items-center justify-center p-6 overflow-hidden">
      <div className="fixed inset-0 z-0 pointer-events-none opacity-60">
        <MontessoriSceneCanvas mode="ambient" />
      </div>

      <div className="relative z-10 w-full max-w-md bg-white/95 backdrop-blur-xl border border-sky-100 rounded-2xl p-8 shadow-2xl text-slate-900">
        <div className="flex items-center gap-2.5 mb-6">
          <SchoolLogo className="h-9 w-9 shadow-xs" />
          <span className="font-display text-sm font-bold text-slate-900">
            VT Kindergarten School
          </span>
        </div>

        {sentMessage ? (
          <div>
            <div className="h-10 w-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mb-4">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900">Check your inbox</h1>
            <p className="text-sm text-slate-600 mt-2">{sentMessage}</p>
            <div className="mt-6">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 text-sm font-medium text-[#1565c0] hover:underline"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Sign In
              </Link>
            </div>
          </div>
        ) : (
          <>
            <h1 className="font-display text-xl font-bold text-slate-900">Reset your password</h1>
            <p className="text-sm text-slate-600 mt-1.5">
              Enter the email registered with VT Kindergarten School and we will send reset instructions.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="reset-email"
                  type="email"
                  placeholder="Enter your registered school email"
                  {...register('email')}
                  className="w-full h-11 px-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-[#1565c0]"
                />
                {errors.email && (
                  <p className="text-xs text-rose-600 mt-1">{errors.email.message}</p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full !bg-[#1565c0] hover:!bg-[#0d47a1] !text-white"
                isLoading={isSubmitting}
              >
                Send Reset Instructions
              </Button>
            </form>

            <div className="mt-6 pt-4 border-t border-slate-200">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#1565c0]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
