import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, X } from 'lucide-react';

export interface ToastOptions {
  message: string;
  /** Label and handler of the single inline action, usually "Undo". */
  actionLabel?: string;
  onAction?: () => void;
  /** Runs when the toast closes without its action being used (commit point for deferred work). */
  onExpire?: () => void;
  durationMs?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

const DEFAULT_DURATION_MS = 6000;
const ToastContext = createContext<(options: ToastOptions) => void>(() => undefined);

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());
  const itemsRef = useRef<ToastItem[]>([]);
  itemsRef.current = items;

  const close = useCallback((id: number, runAction: boolean) => {
    const item = itemsRef.current.find(entry => entry.id === id);
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems(current => current.filter(entry => entry.id !== id));
    if (!item) return;
    if (runAction) item.onAction?.();
    else item.onExpire?.();
  }, []);

  const push = useCallback(
    (options: ToastOptions) => {
      const id = nextId.current++;
      setItems(current => [...current, { ...options, id }]);
      timers.current.set(
        id,
        window.setTimeout(() => close(id, false), options.durationMs ?? DEFAULT_DURATION_MS)
      );
    },
    [close]
  );

  // Deferred work must still commit if the app unmounts while a toast is open.
  useEffect(
    () => () => {
      itemsRef.current.forEach(item => item.onExpire?.());
      timers.current.forEach(timer => window.clearTimeout(timer));
    },
    []
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      {createPortal(
        <div
          className="fixed z-[60] inset-x-0 bottom-0 flex flex-col items-center gap-2 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none md:pb-6"
          role="status"
          aria-live="polite"
        >
          {items.map(item => (
            <div
              key={item.id}
              className="pointer-events-auto flex items-center gap-3 max-w-md w-full sm:w-auto rounded-ctl bg-inverse text-white pl-3.5 pr-1.5 py-1.5 shadow-lift animate-rise-in border border-white/10"
            >
              <CheckCircle2 className="w-4 h-4 text-ok-500 shrink-0" aria-hidden="true" />
              <span className="text-small flex-1">{item.message}</span>
              {item.actionLabel && (
                <button
                  onClick={() => close(item.id, true)}
                  className="btn btn-sm bg-white/10 hover:bg-white/20 text-white"
                >
                  {item.actionLabel}
                </button>
              )}
              <button
                onClick={() => close(item.id, false)}
                className="icon-btn text-white/70 hover:text-white hover:bg-white/10"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </ToastContext.Provider>
  );
};
