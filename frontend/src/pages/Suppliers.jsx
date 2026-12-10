import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';

export default function Suppliers() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get('/suppliers'));
  const [form, setForm] = useState(null);
  const canAdd = ['purchaser', 'admin'].includes(user.role);
  const signs = ['admin', 'line_manager', 'csco'].includes(user.role);

  const remove = async (s) => {
    if (!window.confirm(`Delete ${s.name}?`)) return;
    try { await api.del(`/suppliers/${s.supplier_id}`); toast('Supplier deleted'); reload(); } catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <PageHead title="Suppliers" hint="A supplier can be used only when it is FBR registered, visited and approved at induction (BR3).">
        {canAdd && <Btn kind="primary" onClick={() => setForm({})}>Add supplier</Btn>}
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>No suppliers yet.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>Supplier</th><th>Phone</th><th>Address</th><th>FBR</th><th>Visited</th><th>Induction</th><th>Can be used</th><th></th></tr></thead>
          <tbody>{data.map((s) => (
            <tr key={s.supplier_id}>
              <td>{s.name}</td><td>{s.phone}</td><td className="wrap">{s.address}</td>
              <td>{s.fbr_registered ? 'Yes' : 'No'}</td><td>{s.visit_done ? 'Yes' : 'No'}</td>
              <td><Chip value={s.induction_status} /></td>
              <td>{s.eligible ? <Chip value="eligible" tone="good" /> : <Chip value="not eligible" tone="bad" />}</td>
              <td className="rowact">
                <Btn onClick={() => setForm({ s })}>{signs && !canAdd ? 'Induction' : 'Edit'}</Btn>
                {user.role === 'admin' && <Btn kind="danger" onClick={() => remove(s)}>Delete</Btn>}
              </td>
            </tr>))}</tbody>
        </table></div>
      )}
      {form && <SupplierForm initial={form.s} signs={signs} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); toast('Supplier saved'); }} />}
    </>
  );
}

function SupplierForm({ initial, signs, onClose, onSaved }) {
  const [f, setF] = useState({ name: initial?.name || '', phone: initial?.phone || '', address: initial?.address || '',
    fbr_registered: !!initial?.fbr_registered, visit_done: !!initial?.visit_done, induction_status: initial?.induction_status || 'pending' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    // only the people who sign the induction send its status (the API refuses it from others)
    const body = { name: f.name, phone: f.phone, address: f.address, fbr_registered: f.fbr_registered, visit_done: f.visit_done };
    if (signs) body.induction_status = f.induction_status;
    try {
      if (initial) await api.put(`/suppliers/${initial.supplier_id}`, body); else await api.post('/suppliers', body);
      onSaved();
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={initial ? `Edit ${initial.name}` : 'Add supplier'} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Name"><input value={f.name} onChange={set('name')} required /></Field>
        <Field label="Phone"><input value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Address"><input value={f.address} onChange={set('address')} /></Field>
        <label className="check"><input type="checkbox" checked={f.fbr_registered} onChange={set('fbr_registered')} /> Registered with the FBR</label>
        <label className="check"><input type="checkbox" checked={f.visit_done} onChange={set('visit_done')} /> Physical visit done</label>
        {signs && (
          <Field label="Induction status" hint="Signed by the Line Manager and the Chief Supply Chain Officer.">
            <select value={f.induction_status} onChange={set('induction_status')}>
              <option value="pending">pending</option><option value="approved">approved</option><option value="blocked">blocked</option>
            </select>
          </Field>
        )}
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Save supplier</Btn></div>
      </form>
    </Modal>
  );
}
