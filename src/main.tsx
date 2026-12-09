import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { reloadForNewVersion } from './lib/chunkRecovery';
import './index.css';

// Vite reports a failed preload of a lazily loaded file here; a reload picks up the new deploy.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault();
});

/** Shows a way back instead of a blank screen if anything in the app throws. */
class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const zh = document.documentElement.lang.startsWith('zh');
    return (
      <div role="alert" className="grid h-full place-items-center bg-black px-6 text-center text-starlight">
        <div>
          <p className="font-display text-lg font-semibold">{zh ? '页面出了点问题' : 'Something went wrong'}</p>
          <p className="mt-1 text-sm text-starlight-muted">
            {zh ? '重新加载即可继续。' : 'Reload the page to carry on.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 h-10 rounded-[10px] bg-[#0A84FF] px-5 text-sm font-semibold text-white"
          >
            {zh ? '重新加载' : 'Reload'}
          </button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
