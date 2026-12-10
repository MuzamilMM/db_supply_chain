import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { qty, date, money, num } from '../format.js';

const STATUSES = ['', 'open', 'quoted', 'po_created', 'rejected'];
const REJECTERS = ['purchaser', 'line_manager', 'csco', 'admin'];

export default function Indents() {
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const { data, error, reload } = useLoad(() => api.get('/indents' + (status ? `?status=${status}` : '')), [status]);
  const [form, setForm] = useState(null);     // {indent?} for create / edit
  const [detail, setDetail] = useState(null); // indent id

  const isCoord = user.role === 'coordinator';
  const canEdit = ['coordinator', 'store'].includes(user.role);

  const act = async (fn, ok) => {
    try { await fn(); toast(ok); reload(); } catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <PageHead title="Indents" hint={isCoord ? `Purchase requests of ${user.department}.` : 'Purchase requests across departments.'}>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          {STATUSES.map((s) => <option key={s} value={s}>{s ? s.replace('_', ' ') : 'All statuses'}</option>)}
        </select>
        {isCoord && <Btn kind="primary" onClick={() => setForm({})}>New indent</Btn>}
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>{isCoord ? 'No indents yet. Raise one with New indent.' : 'No indents match this filter.'}</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>No.</th><th>Item</th><th className="r">Quantity</th><th>Type</th><th>Status</th><th>Requested by</th><th className="r">Quotes</th><th className="r">Ordered</th><th>Raised</th><th></th></tr></thead>
          <tbody>
            {data.map((i) => (
              <tr key={i.indent_id}>
                <td>#{i.indent_id}</td>
                <td><button className="link" onClick={() => setDetail(i.indent_id)}>{i.item}</button></td>
                <td className="r">{qty(i.qty)} {i.unit}</td>
                <td><Chip value={i.type} /></td>
                <td><Chip value={i.status} /></td>
                <td>{i.requested_by_name}<small className="sub">{i.department}</small></td>
                <td className="r">{num(i.quotation_count)}</td>
                <td className="r">{qty(i.ordered_qty)}</td>
                <td>{date(i.created_on)}</td>
                <td className="rowact">
                  {canEdit && i.status === 'open' && <Btn onClick={() => setForm({ indent: i })}>Edit</Btn>}
                  {canEdit && i.status === 'open' && num(i.quotation_count) === 0 && (
                    <Btn kind="danger" onClick={() => window.confirm(`Withdraw indent #${i.indent_id}?`) && act(() => api.del(`/indents/${i.indent_id}`), 'Indent withdrawn')}>Withdraw</Btn>
                  )}
                  {REJECTERS.includes(user.role) && ['open', 'quoted'].includes(i.status) && (
                    <Btn kind="danger" onClick={() => window.confirm(`Reject indent #${i.indent_id}?`) && act(() => api.post(`/indents/${i.indent_id}/reject`), 'Indent rejected')}>Reject</Btn>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {form && <IndentForm initial={form.indent} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); toast('Indent saved'); }} />}
      {detail && <IndentDetail id={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function IndentForm({ initial, onClose, onSaved }) {
  const { data: items } = useLoad(() => api.get('/items'));
  const [itemId, setItemId] = useState(initial?.item_id || '');
  const [q, setQ] = useState(initial ? num(initial.qty) : '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (initial) await api.put(`/indents/${initial.indent_id}`, { qty: Number(q) });
      else await api.post('/indents', { item_id: Number(itemId), qty: Number(q) });
      onSaved();
    } catch (x) { setErr(x.message); setBusy(false); }
  };

  const item = (items || []).find((i) => String(i.item_id) === String(itemId));
  return (
    <Modal title={initial ? `Edit indent #${initial.indent_id}` : 'New indent'} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Item" hint={item ? `${item.specs || ''} In stock: ${qty(item.stock_qty)} ${item.unit}` : undefined}>
          <select value={itemId} onChange={(e) => setItemId(e.target.value)} disabled={!!initial} required>
            <option value="">Choose an item</option>
            {(items || []).map((i) => <option key={i.item_id} value={i.item_id}>{i.name} ({i.unit})</option>)}
          </select>
        </Field>
        <Field label="Quantity"><input type="number" min="0.01" step="any" value={q} onChange={(e) => setQ(e.target.value)} required /></Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Save indent</Btn></div>
      </form>
    </Modal>
  );
}

function IndentDetail({ id, onClose }) {
  const { data, error } = useLoad(() => api.get(`/indents/${id}`), [id]);
  return (
    <Modal title={`Indent #${id}`} onClose={onClose}>
      <ErrorBox error={error} />
      {data && (
        <>
          <p className="hint">{data.item}: {qty(data.qty)} {data.unit}, requested by {data.requested_by_name} ({data.department}). Already ordered: {qty(data.ordered_qty)}.</p>
          <h3>Quotations</h3>
          {!data.quotations.length ? <Empty>No quotations yet.</Empty> : (
            <div className="tablewrap"><table>
              <thead><tr><th>RFQ</th><th>Supplier</th><th className="r">Quoted</th><th className="r">Negotiated</th><th className="r">Saving</th><th>Selected</th></tr></thead>
              <tbody>{data.quotations.map((q) => (
                <tr key={q.supplier_id}>
                  <td>{q.rfq_no}</td><td>{q.supplier}</td>
                  <td className="r">{money(q.quoted_rate)}</td>
                  <td className="r">{q.negotiated_rate ? money(q.negotiated_rate) : 'Not yet'}</td>
                  <td className="r">{q.savings_pct != null ? <Chip tone={q.meets_kpi ? 'good' : 'warn'} value={`${num(q.savings_pct)}%${q.meets_kpi ? '' : ' below 8% target'}`} /> : ''}</td>
                  <td>{q.is_selected ? 'Yes' : ''}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </>
      )}
    </Modal>
  );
}
