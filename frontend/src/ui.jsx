import { useEffect, useState, useCallback, createContext, useContext } from 'react';
import { label } from './format.js';

// Status chip: colour + text, never colour alone.
const TONE = {
  open: 'info', quoted: 'info', in_approval: 'warn', approved: 'good', sent: 'info', partial: 'warn',
  closed: 'good', cancelled: 'bad', rejected: 'bad', po_created: 'good', pending: 'warn', pending_inspection: 'warn',
  posted: 'good', submitted: 'warn', verified: 'info', paid: 'good', blocked: 'bad', reorder: 'warn', new: 'muted',
};
export const Chip = ({ value, tone }) => <span className={`chip ${tone || TONE[value] || 'muted'}`}>{label(value)}</span>;

export function PageHead({ title, hint, children }) {
  return (
    <header className="pagehead">
      <div><h1>{title}</h1>{hint && <p className="hint">{hint}</p>}</div>
      <div className="actions">{children}</div>
    </header>
  );
}

export const Btn = ({ kind = 'plain', ...p }) => <button type="button" {...p} className={`btn ${kind} ${p.className || ''}`} />;

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modalhead"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label: l, hint, children }) => (
  <label className="field"><span>{l}</span>{children}{hint && <small>{hint}</small>}</label>
);

// Shows the database rule text exactly as received (it contains the BR code).
export const ErrorBox = ({ error }) => error ? <div className="errbox" role="alert">{error}</div> : null;

export const Empty = ({ children }) => <div className="empty">{children}</div>;

// Simple loader hook: load(), data, error, reload
export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try { setData(await fn()); setError(''); } catch (e) { setError(e.message); }
    setLoading(false);
  }, deps); // eslint-disable-line
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload };
}

// Toast
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const show = useCallback((msg, bad = false) => {
    setT({ msg, bad });
    setTimeout(() => setT(null), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div className={`toast ${t.bad ? 'bad' : ''}`} role="status">{t.msg}</div>}
    </ToastCtx.Provider>
  );
}
