import '@fontsource-variable/inter/index.css';
import '@fontsource/departure-mono/latin-400.css';
import './styles.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { queryClient, refresh, saveAll, toast } from './lib.ts';

class ErrorScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="problem">
        <h1>This screen stopped working</h1>
        <p>Your saved work is safe. Details: {this.state.error.message}</p>
        <button type="button" className="primary" onClick={() => { localStorage.removeItem('panes'); location.hash = '#/today'; location.reload(); }}>Reload Cobalt</button>
      </main>
    );
  }
}

window.cobalt.onClosing(saveAll);
window.cobalt.onEvent((event) => {
  if (event.type === 'changed') void (event.what === 'content' ? queryClient.invalidateQueries() : refresh());
  if (event.type === 'update') queryClient.setQueryData(['updates.state', null], event.state);
  if (event.type === 'notice') toast(event.text, event.tone);
});

// The theme of last time, so that the window does not open in the other one first.
if (localStorage.getItem('theme') === 'light') document.documentElement.dataset['theme'] = 'light';

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={queryClient}><ErrorScreen><App /></ErrorScreen></QueryClientProvider></StrictMode>,
);
