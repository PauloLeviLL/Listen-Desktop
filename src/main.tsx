import { Profiler, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { UpdateNotice } from './components/UpdateNotice.tsx';
import { recordRootCommit } from './services/performanceMetrics';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Elemento #root não encontrado em index.html');
}

createRoot(container).render(
  <StrictMode>
    <Profiler id="listen-root" onRender={(_id, phase, actualDuration) => recordRootCommit(actualDuration, phase)}>
      <App />
    </Profiler>
    <UpdateNotice />
  </StrictMode>,
);
