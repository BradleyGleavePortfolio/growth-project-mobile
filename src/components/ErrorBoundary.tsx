import React from 'react';
import { captureError } from '../services/sentry';
import { EdgeSeal, ForestEdgePage } from './ForestEdgePage';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export default class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string }): void {
    // eslint-disable-next-line no-console
    console.error(`BRIEF-TRY boundary: ${error?.message}\n${error?.stack}\n--- components${info.componentStack}`);
    // Forward the crash to Sentry. No-op when DSN is unset, so this is safe
    // to call unconditionally.
    captureError(error, { componentStack: info.componentStack });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: undefined });
  };

  render() {
    if (this.state.hasError) {
      return (
        <ForestEdgePage
          testID="error-boundary"
          mark={<EdgeSeal icon="alert-circle-outline" />}
          title="Something went wrong"
          body="The app ran into an unexpected error. Please try again."
          action={{ label: 'Try Again', onPress: this.handleReset }}
        />
      );
    }
    return this.props.children;
  }
}
