/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Something went wrong while loading studio data.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.error) {
        if (String(parsed.error).includes('Quota exceeded')) {
          message = 'Daily cloud database quota has been reached. Please try again tomorrow.';
        } else if (String(parsed.error).includes('Missing or insufficient permissions')) {
          message = 'You do not have permission to perform this action. Please sign in with an authorized owner account.';
        } else {
          message = String(parsed.error);
        }
      }
    } catch {
      if (error.message) {
        message = error.message;
      }
    }
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6 text-center font-sans">
          <div className="max-w-md w-full bg-white rounded-2xl border border-[#ECE4DF] p-8 shadow-lg">
            <div className="w-12 h-12 rounded-full bg-red-50 text-[#83453B] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={24} />
            </div>
            <h2 className="font-heading text-xl uppercase text-[#260805] mb-2">
              Studio Sync Interrupted
            </h2>
            <p className="text-xs text-[#6F6864] leading-relaxed mb-6">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#260805] hover:bg-[#83453B] text-white text-xs uppercase tracking-[0.16em] font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Reload Studio</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
