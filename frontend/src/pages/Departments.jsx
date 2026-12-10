import { useState } from 'react';
import { api } from '../api.js';
import { useLoad, PageHead, Btn, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { money, num } from '../format.js';

export default function Departments() {
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get('/departments'));
  const [form, setForm] = useState(null);

  const remove = async (d) => {
    if (!window.confirm(`Delete ${d.name}?`)) return;
    try { await api.del(`/departments/${d.dept_id}`); toast('Department deleted'); reload(); } catch (e) { toast(e.message, true); }
  };
  return (
    <>
      <PageHead title="Departments" hint="Each department has a monthly budget that its General Manager checks before approving an order (BR1).">
        <Btn kind="primary" onClick={() => setForm({})}>Add department</Btn>
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>No departments yet.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>No.</th><th>Department</th><th className="r">Monthly budget</th><th></th></tr></thead>
          <tbody>{data.map((d) => (
            <tr key={d.dept_id}><td>{d.dept_id}</td><td>{d.name}</td><td className="r">{money(d.monthly_budget)}</td>
              <td className="rowact"><Btn onClick={() => setForm({ d })}>Edit</Btn><Btn kind="danger" onClick={() => remove(d)}>Delete</Btn></td></tr>))}</tbody>
        </table></div>
      )}
      {form && <DeptForm initial={form.d} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); toast('Department saved'); }} />}
    </>
  );
}

function DeptForm({ initial, onClose, onSaved }) {
  const [name, setName] = useState(initial?.name || '');
  const [budget, setBudget] = useState(initial ? num(initial.monthly_budget) : '');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const body = { name, monthly_budget: Number(budget) };
    try { if (initial) await api.put(`/departments/${initial.dept_id}`, body); else await api.post('/departments', body); onSaved(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={initial ? `Edit ${initial.name}` : 'Add department'} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Monthly budget (Rs)"><input type="number" min="0" step="any" value={budget} onChange={(e) => setBudget(e.target.value)} required /></Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Save department</Btn></div>
      </form>
    </Modal>
  );
}
