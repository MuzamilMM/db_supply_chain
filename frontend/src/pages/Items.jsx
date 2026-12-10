import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { qty, num } from '../format.js';

export default function Items() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get('/items'));
  const [form, setForm] = useState(null);   // {} new | {item} edit
  const [issue, setIssue] = useState(null);
  const canEdit = ['purchaser', 'store', 'admin'].includes(user.role);

  const remove = async (i) => {
    if (!window.confirm(`Delete ${i.name}?`)) return;
    try { await api.del(`/items/${i.item_id}`); toast('Item deleted'); reload(); } catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <PageHead title="Items and stock" hint="Stock changes only through receipts and issues. An item at its reorder level raises a reorder indent (BR10).">
        {canEdit && <Btn kind="primary" onClick={() => setForm({})}>Add item</Btn>}
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>No items yet.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>Item</th><th>Specification</th><th className="r">In stock</th><th className="r">Reorder level</th><th className="r">Inspection days</th><th>Stock</th><th></th></tr></thead>
          <tbody>{data.map((i) => (
            <tr key={i.item_id}>
              <td>{i.name}</td><td className="wrap">{i.specs}</td>
              <td className="r">{qty(i.stock_qty)} {i.unit}</td><td className="r">{qty(i.reorder_level)}</td><td className="r">{num(i.inspection_days)}</td>
              <td>{i.low_stock ? <Chip value="low stock" tone="warn" /> : <Chip value="ok" tone="good" />}</td>
              <td className="rowact">
                {user.role === 'store' && <Btn onClick={() => setIssue(i)}>Issue stock</Btn>}
                {canEdit && <Btn onClick={() => setForm({ item: i })}>Edit</Btn>}
                {user.role === 'admin' && <Btn kind="danger" onClick={() => remove(i)}>Delete</Btn>}
              </td>
            </tr>))}</tbody>
        </table></div>
      )}
      {form && <ItemForm initial={form.item} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); toast('Item saved'); }} />}
      {issue && <IssueForm item={issue} onClose={() => setIssue(null)} onDone={(r) => { setIssue(null); reload(); toast(`Issued. ${r.name} now has ${qty(r.stock_qty)} ${r.unit}.`); }} />}
    </>
  );
}

function ItemForm({ initial, onClose, onSaved }) {
  const [f, setF] = useState({ name: initial?.name || '', specs: initial?.specs || '', unit: initial?.unit || '', stock_qty: '',
    reorder_level: initial ? num(initial.reorder_level) : '', inspection_days: initial ? num(initial.inspection_days) : '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const n = (v) => (v === '' ? undefined : Number(v));

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const body = { name: f.name, specs: f.specs, unit: f.unit, reorder_level: n(f.reorder_level), inspection_days: n(f.inspection_days) };
    try {
      if (initial) await api.put(`/items/${initial.item_id}`, body);
      else await api.post('/items', { ...body, stock_qty: n(f.stock_qty) });
      onSaved();
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={initial ? `Edit ${initial.name}` : 'Add item'} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Name"><input value={f.name} onChange={set('name')} required /></Field>
        <Field label="Specification" hint="Material and size, because the price depends on them."><input value={f.specs} onChange={set('specs')} /></Field>
        <Field label="Unit" hint="For example pcs, box, drum."><input value={f.unit} onChange={set('unit')} required /></Field>
        {!initial && <Field label="Opening stock"><input type="number" min="0" step="any" value={f.stock_qty} onChange={set('stock_qty')} /></Field>}
        <Field label="Reorder level"><input type="number" min="0" step="any" value={f.reorder_level} onChange={set('reorder_level')} /></Field>
        <Field label="Inspection days" hint="Days allowed to inspect a delivery before it posts automatically."><input type="number" min="0" value={f.inspection_days} onChange={set('inspection_days')} /></Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Save item</Btn></div>
      </form>
    </Modal>
  );
}

function IssueForm({ item, onClose, onDone }) {
  const [q, setQ] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { onDone(await api.post(`/items/${item.item_id}/issue`, { qty: Number(q) })); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={`Issue ${item.name}`} onClose={onClose}>
      <form onSubmit={save}>
        <p className="hint">In stock: {qty(item.stock_qty)} {item.unit}. Reorder level: {qty(item.reorder_level)}.</p>
        <Field label="Quantity to issue"><input type="number" min="0.01" step="any" value={q} onChange={(e) => setQ(e.target.value)} required /></Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Issue stock</Btn></div>
      </form>
    </Modal>
  );
}
