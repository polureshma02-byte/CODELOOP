import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './lib/monacoSetup';
import App from './App.tsx';
import './index.css';

// Prevent opaque cross-origin Monaco CDN ResizeObserver/worker "Script error." noise from surfacing as uncaught page errors
if (typeof window !== 'undefined') {
  window.addEventListener(
    'error',
    (event) => {
      const msg = typeof event.message === 'string' ? event.message : '';
      if (
        msg === 'Script error.' ||
        msg.includes('ResizeObserver loop') ||
        (event.filename && event.filename.includes('monaco-editor'))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      typeof reason === 'string'
        ? reason
        : reason && typeof reason === 'object' && 'msg' in reason
          ? String((reason as { msg: unknown }).msg)
          : reason instanceof Error
            ? reason.message
            : '';
    if (msg.includes('Canceled') || msg.includes('monaco') || msg.includes('operation is manually canceled')) {
      event.preventDefault();
    }
  });
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'An unexpected display error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CodeLoop UI boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-[#060912] text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full rounded-2xl p-6 bg-white dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 space-y-4 text-center">
            <h1 className="font-display text-lg font-bold">Something went wrong</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
