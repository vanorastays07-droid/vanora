import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Vanora Stays ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center px-6 py-16">
          <div className="max-w-lg w-full bg-white border border-[#E2DDD3] rounded-xl p-8">
            <h1 className="font-serif-display text-3xl text-[#1D231F] mb-3">
              Something interrupted your session
            </h1>
            <p className="text-sm text-[#525B54] leading-relaxed mb-6">
              We encountered an error while loading this view. Please reload the page or return to the Vanora Stays home page.
            </p>
            <div className="bg-[#EFECE6] rounded-lg p-3 text-xs font-mono text-[#1D231F] mb-6 break-words">
              {this.state.message}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.assign('/')}
                className="px-5 py-2.5 bg-[#234232] text-white text-sm font-medium rounded-lg hover:bg-[#1A3326] transition-colors"
              >
                Return Home
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-5 py-2.5 border border-[#E2DDD3] text-[#1D231F] text-sm font-medium rounded-lg hover:bg-[#EFECE6] transition-colors"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
