import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.js';
import { AuthGate } from './components/AuthGate.js';
import { TestPhonePage } from './pages/TestPhonePage.js';
import { ToastProvider } from './components/Toast.js';
import '@fontsource-variable/archivo/wdth.css';
import './index.css';

// /testphone is a public demo page that only renders QR codes for the mobile terminal scenarios.
const isTestPhone = window.location.pathname.replace(/\/+$/, '') === '/testphone';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ToastProvider>
      {isTestPhone ? (
        <TestPhonePage />
      ) : (
        <AuthGate>
          <App />
        </AuthGate>
      )}
    </ToastProvider>
  </React.StrictMode>
);
