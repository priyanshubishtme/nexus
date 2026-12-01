import { Component, type ReactNode } from 'react';

/** Contains module crashes so one failing view never blanks the whole OS. */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="m-8 glass pod p-6 text-sm" role="alert">
        <div className="font-display tracking-widest text-danger mb-2">SUBSYSTEM FAULT{this.props.label ? ` · ${this.props.label}` : ''}</div>
        <pre className="font-mono text-xs text-mist whitespace-pre-wrap">{this.state.error.message}</pre>
        <button className="mt-4 text-accent" onClick={() => this.setState({ error: null })}>Retry</button>
      </div>
    );
  }
}
