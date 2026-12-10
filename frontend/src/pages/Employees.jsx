import { useState } from 'react';
import { api } from '../api.js';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { ROLE_LABEL } from '../roles.js';

export default function Employees() {
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get('/employees'));
  const { data: depts } = useLoad(() => api.get('/departments'));
  const [form, setForm] = useState(null);

  const remove = async (e) => {
    if (!window.confirm(`Delete ${e.name}?`)) return;
    try { await api.del(`/employees/${e.employee_id}`); toast('Employee deleted'); reload(); } catch (x) { toast(x.message, true); }
  };
  return (
    <>
      <PageHead title="Employees" hint="The role decides which screens and actions a person gets.">
        <Btn kind="primary" onClick={() => setForm({})}>Add employee</Btn>
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>No employees yet.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>No.</th><th>Name</th><th>Role</th><th>Department</th><th>E-mail</th><th></th></tr></thead>
          <tbody>{data.map((e) => (
            <tr key={e.employee_id}><td>{e.employee_id}</td><td>{e.name}</td><td><Chip value={ROLE_LABEL[e.role] || e.role} tone="info" /></td><td>{e.department}</td><td>{e.email}</td>
              <td className="rowact"><Btn onClick={() => setForm({ e })}>Edit</Btn><Btn kind="danger" onClick={() => remove(e)}>Delete</Btn></td></tr>))}</tbody>
        </table></div>
      )}
      {form && <EmpForm initial={form.e} depts={depts || []} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); toast('Employee saved'); }} />}
    </>
  );
}

function EmpForm({ initial, depts, onClose, onSaved }) {
  const [f, setF] = useState({ name: initial?.name || '', email: initial?.email || '', role: initial?.role || '', dept_id: initial?.dept_id || '', password: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const body = { ...f, dept_id: Number(f.dept_id) };
    try { if (initial) await api.put(`/employees/${initial.employee_id}`, body); else await api.post('/employees', body); onSaved(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={initial ? `Edit ${initial.name}` : 'Add employee'} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Name"><input value={f.name} onChange={set('name')} required /></Field>
        <Field label="E-mail"><input type="email" value={f.email} onChange={set('email')} required /></Field>
        <Field label={initial ? 'New password (blank keeps the current one)' : 'Password'}><input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={f.password} onChange={set('password')} required={!initial} /></Field>
        <Field label="Role">
          <select value={f.role} onChange={set('role')} required>
            <option value="">Choose a role</option>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Department">
          <select value={f.dept_id} onChange={set('dept_id')} required>
            <option value="">Choose a department</option>
            {depts.map((d) => <option key={d.dept_id} value={d.dept_id}>{d.name}</option>)}
          </select>
        </Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Save employee</Btn></div>
      </form>
    </Modal>
  );
}
