import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Btn, ErrorBox, Field } from '../ui.jsx';

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    setBusy(true); setErr('');
    try { await login(email, password); nav('/', { replace: true }); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };

  return (
    <div className="loginwrap">
      <section className="loginhero">
        <h1>Procure-to-Stock</h1>
        <p>One record of every purchase: who asked for it, who quoted, who approved, what arrived and what was paid.</p>
        <ol className="flow" aria-label="Purchase flow">
          {['Indent', 'Quotation', 'Purchase order', 'Approval', 'Goods receipt', 'Invoice'].map((s) => <li key={s}>{s}</li>)}
        </ol>
      </section>
      <form className="logincard" onSubmit={submit}>
        <h2>Sign in</h2>
        <Field label="E-mail"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password"><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        <ErrorBox error={err} />
        <Btn kind="primary" type="submit" disabled={!email || !password || busy}>{busy ? 'Signing in' : 'Sign in'}</Btn>
      </form>
    </div>
  );
}
