import React from 'react';
import { AlertTriangle, RotateCcw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  firestoreDetails: {
    operationType?: string;
    path?: string | null;
    error?: string;
  } | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      firestoreDetails: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let firestoreDetails: ErrorBoundaryState['firestoreDetails'] = null;
    let message = error?.message || 'Une erreur inattendue est survenue.';
    try {
      const parsed = JSON.parse(message);
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed) {
        firestoreDetails = {
          operationType: parsed.operationType,
          path: parsed.path,
          error: parsed.error,
        };
        message = parsed.error || message;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      errorMessage: message,
      firestoreDetails,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#07090C] text-[#F1F5F9] flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-[#12161E] border border-rose-500/40 rounded-xl p-6 space-y-4 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
              {this.state.firestoreDetails ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="text-[11px] font-mono font-semibold text-rose-400">
                {this.state.firestoreDetails
                  ? 'Erreur de sécurité ou synchronisation Firebase'
                  : 'Interruption de l’application'}
              </div>
              <h1 className="text-lg font-bold text-[#F1F5F9] font-display mt-0.5 uppercase tracking-tight">
                Impossible de finaliser l’opération
              </h1>
              <p className="text-xs text-[#94A3B8] mt-1">
                Vos données locales restent préservées. Rechargez l’application ou reconnectez-vous avec votre compte Google.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#181D27] border border-[#222A36] text-xs font-mono text-rose-200 space-y-1.5 break-all">
            {this.state.firestoreDetails && (
              <div className="text-[11px] text-[#94A3B8]">
                Opération :{' '}
                <span className="text-[#F1F5F9] font-bold">
                  {this.state.firestoreDetails.operationType}
                </span>{' '}
                · Chemin :{' '}
                <span className="text-[#F1F5F9] font-bold">
                  {this.state.firestoreDetails.path || '—'}
                </span>
              </div>
            )}
            <div>{this.state.errorMessage}</div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Recharger l’application</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
