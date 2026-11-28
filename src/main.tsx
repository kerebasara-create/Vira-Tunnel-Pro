import {Component, type ErrorInfo, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const isCapacitorNative = Boolean(
  (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.()
);

if (!isCapacitorNative) {
  registerSW({immediate: true});
}

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<{children: ReactNode}, ErrorBoundaryState> {
  state: ErrorBoundaryState = {error: null};

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {error};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <pre
          style={{
            margin: 0,
            padding: 16,
            minHeight: '100vh',
            background: '#121318',
            color: '#ff6b6b',
            fontSize: 12,
            whiteSpace: 'pre-wrap',
            overflow: 'auto',
          }}
        >
          {`[REACT ERROR]\n${this.state.error.message}\n\n${this.state.error.stack || ''}`}
        </pre>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
