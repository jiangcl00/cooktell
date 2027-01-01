import './errors';
import { report } from '@cooktell/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Boundary } from './crash';
import './install';
import '@fontsource-variable/fraunces/opsz.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary place="app">
      <App />
    </Boundary>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => report('offlineShell', e));
  });
}
