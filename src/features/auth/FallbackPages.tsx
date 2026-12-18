import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, FileQuestion } from 'lucide-react';
import { getHomePathForRole, useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { SchoolLogo } from '../../components/shared/SchoolLogo';
import { MontessoriSceneCanvas } from '../../components/three/MontessoriSceneCanvas';

export function UnauthorizedPage() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const target = isAuthenticated && user ? getHomePathForRole(user.role) : '/login';

  return (
    <div className="relative min-h-screen ocean-login-canvas flex items-center justify-center p-6 overflow-hidden">
      <div className="fixed inset-0 z-0 pointer-events-none opacity-60">
        <MontessoriSceneCanvas mode="ambient" />
      </div>
      <div className="relative z-10 max-w-md w-full bg-white/95 backdrop-blur-xl border border-sky-100 rounded-2xl p-8 text-center shadow-2xl text-slate-900">
        <div className="inline-flex items-center justify-center gap-2 mb-5">
          <SchoolLogo className="h-9 w-9 shadow-xs" />
          <span className="font-display text-sm font-bold text-slate-900">
            VT Kindergarten School
          </span>
        </div>
        <div className="mx-auto mb-4 h-11 w-11 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <p className="font-mono text-xs text-slate-500">403 · Access Restricted</p>
        <h1 className="font-display text-xl font-bold text-slate-900 mt-1">
          You don’t have permission to view this page
        </h1>
        <p className="text-sm text-slate-600 mt-2">
          Your current account role does not grant access to this portal section.
        </p>
        <div className="mt-6">
          <Button onClick={() => navigate(target, { replace: true })}>
            Back to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const target = isAuthenticated && user ? getHomePathForRole(user.role) : '/login';

  return (
    <div className="relative min-h-screen ocean-login-canvas flex items-center justify-center p-6 overflow-hidden">
      <div className="fixed inset-0 z-0 pointer-events-none opacity-60">
        <MontessoriSceneCanvas mode="ambient" />
      </div>
      <div className="relative z-10 max-w-md w-full bg-white/95 backdrop-blur-xl border border-sky-100 rounded-2xl p-8 text-center shadow-2xl text-slate-900">
        <div className="inline-flex items-center justify-center gap-2 mb-5">
          <SchoolLogo className="h-9 w-9 shadow-xs" />
          <span className="font-display text-sm font-bold text-slate-900">
            VT Kindergarten School
          </span>
        </div>
        <div className="mx-auto mb-4 h-11 w-11 rounded-lg bg-sky-50 border border-sky-200 text-[#1565c0] flex items-center justify-center">
          <FileQuestion className="h-5 w-5" />
        </div>
        <p className="font-mono text-xs text-slate-500">404 · Page Not Found</p>
        <h1 className="font-display text-xl font-bold text-slate-900 mt-1">
          This classroom page wasn’t found
        </h1>
        <p className="text-sm text-slate-600 mt-2">
          The link may have moved or is no longer active for this academic session.
        </p>
        <div className="mt-6">
          <Button onClick={() => navigate(target, { replace: true })}>
            Back to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
