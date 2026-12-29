import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-400-italic.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import './styles.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { queryClient, saveAll } from './lib.ts';

class ErrorScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="problem">
        <h1>This screen stopped working</h1>
        <p>Your saved work is safe. Details: {this.state.error.message}</p>
        <button type="button" className="primary" onClick={() => { location.hash = '#/today'; location.reload(); }}>Reload Cobalt</button>
      </main>
    );
  }
}

window.cobalt.onClosing(saveAll);

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={queryClient}><ErrorScreen><App /></ErrorScreen></QueryClientProvider></StrictMode>,
);
