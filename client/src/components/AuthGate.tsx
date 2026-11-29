import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AuthUser } from '@boxfit/shared';
import { fetchSession, login, logout, UNAUTHORIZED_EVENT } from '../api/client.js';
import { BrandMark } from './ui.js';

interface AuthState {
  user: AuthUser | null;
  /** True when the server runs in optional-auth (development) mode and nobody is signed in. */
  anonymous: boolean;
  signOut: () => Promise<void>;
  requestSignIn: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthGate>');
  return ctx;
}

const DEMO_ACCOUNTS = [
  { email: 'admin@boxfit.local', label: 'Admin' },
  { email: 'manager@boxfit.local', label: 'Manager' },
  { email: 'packer@boxfit.local', label: 'Packer' }
];

const LoginScreen: React.FC<{ onSignedIn: (user: AuthUser) => void; onCancel?: () => void }> = ({ onSignedIn, onCancel }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const showDemoHint = import.meta.env.DEV;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await login(email.trim(), password);
      onSignedIn(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-dvh grid place-items-center px-4 text-ink">
      <form onSubmit={submit} className="panel w-full max-w-sm p-6 space-y-4" data-testid="login-form" aria-labelledby="login-title">
        <div className="flex items-center gap-3">
          <BrandMark className="w-9 h-9" />
          <div>
            <h1 id="login-title" className="text-h2 font-semibold">Sign in to BoxFit 3D</h1>
            <p className="text-caption text-ink-3">Use your warehouse account.</p>
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-caption font-medium text-ink-2">Email</span>
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            data-testid="login-email"
            className="input w-full"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-caption font-medium text-ink-2">Password</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
            data-testid="login-password"
            className="input w-full"
          />
        </label>

        {error && (
          <p role="alert" className="text-caption text-bad-700" data-testid="login-error">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button type="submit" disabled={busy} className="btn btn-primary flex-1" data-testid="login-submit">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          {onCancel && (
            <button type="button" onClick={onCancel} className="btn btn-secondary">
              Cancel
            </button>
          )}
        </div>

        {showDemoHint && (
          <div className="border-t border-line pt-3 space-y-1.5">
            <p className="text-caption text-ink-3">Development demo accounts (password “boxfit-demo”):</p>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map(account => (
                <button
                  key={account.email}
                  type="button"
                  className="chip cursor-pointer"
                  onClick={() => {
                    setEmail(account.email);
                    setPassword('boxfit-demo');
                  }}
                >
                  {account.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </main>
  );
};

type GateState = { phase: 'loading' } | { phase: 'login'; optional: boolean } | { phase: 'ready'; user: AuthUser; anonymous: boolean };

/** Resolves the session before rendering the app and shows the sign-in screen when a login is required. */
export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<GateState>({ phase: 'loading' });

  const refresh = useCallback(async () => {
    try {
      const session = await fetchSession();
      setState({ phase: 'ready', user: session.user, anonymous: session.anonymous });
    } catch {
      setState({ phase: 'login', optional: false });
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => setState(prev => (prev.phase === 'login' ? prev : { phase: 'login', optional: false }));
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [refresh]);

  const signOut = useCallback(async () => {
    await logout().catch(() => undefined);
    await refresh();
  }, [refresh]);

  const value = useMemo<AuthState | null>(() => {
    if (state.phase !== 'ready') return null;
    return {
      user: state.user,
      anonymous: state.anonymous,
      signOut,
      requestSignIn: () => setState({ phase: 'login', optional: true })
    };
  }, [state, signOut]);

  if (state.phase === 'loading') {
    return <div className="min-h-dvh grid place-items-center" role="status" aria-busy="true" aria-label="Loading" />;
  }
  if (state.phase === 'login') {
    return <LoginScreen onSignedIn={() => void refresh()} onCancel={state.optional ? () => void refresh() : undefined} />;
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
