import React from 'react'
import { RefreshCw, Home, ServerCrash } from 'lucide-react'
import ErrorPage from './ErrorPage'

function generateClientRefId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = Math.random().toString(16).slice(2, 8).toUpperCase()
  return `UI-${datePart}-${rand}`
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      hasError: false,
      error: null,
      referenceId: null,
      resetCount: 0,
      timestamp: null,
    }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      error,
      referenceId: generateClientRefId(),
      timestamp: new Date().toISOString(),
    }
  }

  componentDidCatch(error, errorInfo) {
    const refId = this.state.referenceId || generateClientRefId()
    if (typeof window !== 'undefined' && window.console?.error) {
      window.console.error(`[ErrorBoundary:${this.props.scope || 'app'}] Ref=${refId}`, {
        message: error?.message,
        componentStack: errorInfo?.componentStack?.slice(0, 800),
      })
    }
  }

  componentDidUpdate(prevProps) {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== prevProps.resetKey
    ) {
      this.setState({
        hasError: false,
        error: null,
        referenceId: null,
        resetCount: 0,
        timestamp: null,
      })
    }
  }

  handleRecover = () => {
    if (this.state.resetCount >= 2) {
      window.location.assign(this.props.homeTo || '/')
      return
    }
    this.setState((prev) => ({
      hasError: false,
      error: null,
      resetCount: prev.resetCount + 1,
    }))
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    if (this.props.standalone) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8F6F2] px-4 py-10">
          <div className="max-w-lg w-full bg-white border border-[#E8E1D8] rounded-2xl shadow-card overflow-hidden">
            <div className="bg-gradient-to-r from-[#493326] to-[#79563F] px-6 py-4 text-white">
              <p className="text-xs uppercase tracking-wider text-[#D7BE9D] font-semibold">
                Imara SACCO Recovery
              </p>
              <p className="text-sm font-bold">Application Display Error</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3">
                <ServerCrash className="w-7 h-7 text-[#B42318] shrink-0 mt-0.5" />
                <div>
                  <h1 className="text-lg font-bold text-[#292521]">Something went wrong</h1>
                  <p className="text-sm text-[#574E47] mt-1">
                    An unexpected interface error interrupted this view. You can safely recover without losing server data.
                  </p>
                </div>
              </div>
              {this.state.referenceId && (
                <p className="text-xs text-[#746C64]">
                  Reference ID:{' '}
                  <code className="px-2 py-0.5 rounded bg-[#FAF7F1] border border-[#E8E1D8] font-mono font-semibold text-[#493326]">
                    {this.state.referenceId}
                  </code>
                </p>
              )}
              <div className="flex flex-wrap gap-3 pt-2">
                {this.state.resetCount < 2 && (
                  <button
                    type="button"
                    onClick={this.handleRecover}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#493326] text-white text-sm font-semibold hover:bg-[#5E4232]"
                  >
                    <RefreshCw size={15} /> Try Rendering Again
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.location.assign(this.props.homeTo || '/')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E8E1D8] text-[#292521] text-sm font-semibold hover:bg-[#FAF7F1]"
                >
                  <Home size={15} /> Return Home
                </button>
              </div>
            </div>
          </div>
        </div>
      )
    }

    return (
      <ErrorPage
        status="500"
        title={this.props.scope === 'route' ? 'Section Failed to Render' : 'Application Error'}
        message="An unexpected rendering error occurred while displaying this screen. Use the recovery actions below."
        referenceId={this.state.referenceId}
        timestamp={this.state.timestamp}
        onRetry={this.state.resetCount < 2 ? this.handleRecover : null}
        compact={this.props.scope === 'route'}
      />
    )
  }
}

export default ErrorBoundary
