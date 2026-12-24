import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error): void {
    console.error('[LSSLSI ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="home-screen" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="modal-card" style={{ maxWidth: 460, padding: 24, textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
              <AlertTriangle size={34} className="text-red-600" />
            </div>
            <h2 className="pixel-heading text-sm mb-2">Something hit a snag</h2>
            <p className="text-xs opacity-75 mb-3 leading-relaxed">
              The simulator encountered an unexpected error: <code>{this.state.message}</code>
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                className="pixel-btn pixel-btn-sm pixel-btn-sky"
                onClick={() => this.setState({ hasError: false, message: '' })}
              >
                Try Recovering
              </button>
              <button
                type="button"
                className="pixel-btn pixel-btn-sm pixel-btn-red"
                onClick={() => {
                  window.location.hash = '';
                  window.location.reload();
                }}
              >
                <RotateCcw size={13} /> Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
