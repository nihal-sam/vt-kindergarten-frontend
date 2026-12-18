import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './ui/Button';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen dashboard-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--app-bg-surface)] border border-[var(--app-border)] rounded-2xl p-8 text-center shadow-xl">
            <div className="mx-auto mb-4 h-11 w-11 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h1 className="text-lg font-semibold text-[var(--app-text-primary)]">Something went wrong</h1>
            <p className="text-sm text-[var(--app-text-muted)] mt-2">{this.state.message}</p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <Button onClick={() => window.location.reload()}>Reload Page</Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
