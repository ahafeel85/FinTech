import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    if (process.env.NODE_ENV !== 'production') {
      console.error('ArthaRise UI ErrorBoundary caught:', error.message);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2] px-6">
          <div className="max-w-md w-full bg-white dark:bg-[#14251D] border border-[#10231C]/15 dark:border-[#F3F6F2]/15 rounded-xl p-7 text-center space-y-4">
            <div className="w-11 h-11 rounded-full bg-[#E4572E]/10 text-[#E4572E] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-display text-xl font-bold">Something interrupted this view</h1>
            <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 leading-relaxed">
              Your financial ledger remains safely stored on the server. Reload the workspace to continue cleanly.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false });
                  window.location.assign('/');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Return to ArthaRise</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
