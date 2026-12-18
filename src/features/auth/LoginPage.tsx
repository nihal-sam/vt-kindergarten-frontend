import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'motion/react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Pause,
  Play,
  Sun,
} from 'lucide-react';
import { toast } from 'sonner';
import { getHomePathForRole, useAuth } from '../../auth/AuthContext';
import { applyLaravelErrorsToForm, extractApiErrorMessage } from '../../utils/parseApiError';
import { Button } from '../../components/ui/Button';
import { SchoolLogo } from '../../components/shared/SchoolLogo';
import {
  MontessoriSceneCanvas,
  type CameraPreset,
  type LightingMood,
} from '../../components/three/MontessoriSceneCanvas';

const loginSchema = z.object({
  email: z.string().trim().min(3, 'Enter your school email or username'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('sculpture');
  const [lightingMood, setLightingMood] = useState<LightingMood>('morning');
  const [isPaused, setIsPaused] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(true);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const user = await login({
        email: values.email,
        password: values.password,
      });
      toast.success(`Welcome back, ${user.name}`);
      navigate(getHomePathForRole(user.role), { replace: true });
    } catch (err) {
      const mapped = applyLaravelErrorsToForm(err, setError);
      if (!mapped) {
        toast.error(extractApiErrorMessage(err, 'Unable to sign in'));
      }
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden ocean-login-canvas text-white">
      {/* Full-Screen Interactive Three.js 3D Stage */}
      <div className="fixed inset-0 z-0">
        <MontessoriSceneCanvas
          mode="hero"
          cameraPreset={cameraPreset}
          lightingMood={lightingMood}
          isPaused={isPaused}
        />
      </div>

      {/* Top Navigation Brand Strip */}
      <header className="relative z-10 px-6 sm:px-10 py-5 flex items-center justify-between gap-6 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-2.5 bg-white/95 backdrop-blur-md border border-sky-100 rounded-xl px-4 py-2 shadow-lg text-slate-900">
          <SchoolLogo className="h-9 w-9 shadow-xs" />
          <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            VT Kindergarten School
          </span>
        </div>
      </header>

      {/* Main Content Overlay */}
      <div className="relative z-10 max-w-[1360px] mx-auto px-6 sm:px-10 pt-4 pb-28 min-h-[calc(100vh-84px)] flex flex-col lg:flex-row items-center lg:items-center justify-between gap-10 pointer-events-none">
        {/* Left Editorial Caption */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="hidden lg:block max-w-md self-start mt-10"
        >
          <p className="text-xs font-semibold text-emerald-200 tracking-wide uppercase">
            Nursery · LKG · UKG · Prep · Session 2026–2027
          </p>
          <h1 className="font-display text-4xl font-bold tracking-tight text-white mt-2.5 text-balance drop-shadow-sm">
            Early learning attendance, sculpted with clarity.
          </h1>
          <p className="text-sm text-sky-100 mt-3 leading-relaxed">
            Drag to orbit the wooden rainbow sculpture, or sign in with your username or school email to open your Principal, Teacher, or Parent workspace.
          </p>
        </motion.div>

        {/* Right Floating Sign-In Card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-auto w-full max-w-md bg-white/95 backdrop-blur-xl border border-sky-100 rounded-2xl p-7 sm:p-8 shadow-2xl text-slate-900"
        >
          <div className="flex items-center gap-3 mb-4">
            <SchoolLogo className="h-11 w-11 shadow-xs" />
            <div>
              <p className="text-xs font-semibold text-[#00897b]">School Portal</p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 leading-tight">
                Welcome to VT Kindergarten
              </h2>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Sign in with your username or school email and password.
          </p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Username or School Email
              </label>
              <input
                id="email"
                type="text"
                autoComplete="username"
                placeholder="Enter username or school email"
                {...register('email')}
                className="w-full h-11 px-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-[#1565c0]"
              />
              {errors.email && (
                <p className="text-xs text-rose-600 mt-1">{errors.email.message}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-[#1565c0] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  {...register('password')}
                  className="w-full h-11 pl-3.5 pr-11 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-[#1565c0]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-rose-600 mt-1">{errors.password.message}</p>
              )}
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full mt-2 !bg-[#1565c0] hover:!bg-[#0d47a1] !text-white"
              isLoading={isSubmitting}
            >
              Sign In
            </Button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-200 text-xs text-slate-500">
            Teacher and Parent portal accounts are created by the School Principal.
          </div>
        </motion.div>
      </div>

      {/* Collapsible Bottom-Center 3D Scene Dock */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          className="h-7 px-3 rounded-t-lg bg-white/95 border border-b-0 border-sky-100 text-[11px] font-medium text-slate-600 hover:text-[#1565c0] inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
        >
          {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{dockCollapsed ? 'Show 3D Controls' : 'Hide 3D Controls'}</span>
        </button>

        {!dockCollapsed && (
          <div className="bg-white/95 backdrop-blur-md border border-sky-100 rounded-xl px-3.5 py-2 shadow-xl flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-slate-800">
            {/* Camera View */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <span className="px-2 text-[11px] text-slate-500 inline-flex items-center gap-1">
                <Camera className="h-3 w-3" />
                View
              </span>
              {(['sculpture', 'orbit'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCameraPreset(preset)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    cameraPreset === preset
                      ? 'bg-[#1565c0] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset === 'sculpture' ? 'Hero' : 'Top Orbit'}
                </button>
              ))}
            </div>

            {/* Lighting Mood */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <span className="px-2 text-[11px] text-slate-500 inline-flex items-center gap-1">
                <Sun className="h-3 w-3" />
                Light
              </span>
              {(['morning', 'golden'] as const).map((mood) => (
                <button
                  key={mood}
                  type="button"
                  onClick={() => setLightingMood(mood)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    lightingMood === mood
                      ? 'bg-[#00897b] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mood === 'morning' ? 'Morning' : 'Golden'}
                </button>
              ))}
            </div>

            {/* Motion Play/Pause */}
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className="h-8 px-3 rounded-lg bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 hover:border-[#1565c0] hover:text-[#1565c0] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {isPaused ? <Play className="h-3.5 w-3.5 text-[#00897b]" /> : <Pause className="h-3.5 w-3.5" />}
              <span>{isPaused ? 'Resume' : 'Pause'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
