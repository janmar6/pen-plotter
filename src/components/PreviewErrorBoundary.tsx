import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = {
  children: ReactNode
}

type State = {
  error: Error | null
}

export class PreviewErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Plot preview crashed:', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <aside className="plot-preview-panel plot-preview-panel-error">
          <p className="plot-preview-error-msg">Plot preview unavailable.</p>
          <p className="plot-preview-error-detail">{this.state.error.message}</p>
        </aside>
      )
    }
    return this.props.children
  }
}
