import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { qty, date, num } from '../format.js';

const STATUSES = ['', 'pending_inspection', 'posted', 'rejected'];

export default function Receipts() {
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const { data, error, reload } = useLoad(() => api.get('/receipts' + (status ? `?status=${status}` : '')), [status]);
  const [record, setRecord] = useState(false);
  const [confirmRow, setConfirmRow] = useState(null);
  const isStore = user.role === 'store';
  const canConfirm = ['store', 'coordinator'].includes(user.role);

  const autoPost = async () => {
    try { const r = await api.post('/receipts/auto-post'); toast(`${num(r.posted)} receipt(s) posted automatically`); reload(); }
    catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <PageHead title="Goods receipt" hint="Deliveries are inspected within the item's inspection days. A receipt posts when it is confirmed, or automatically when the window ends (BR10).">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          {STATUSES.map((s) => <option key={s} value={s}>{s ? s.replace('_', ' ') : 'All receipts'}</option>)}
        </select>
        {['store', 'admin'].includes(user.role) && <Btn onClick={autoPost}>Post overdue receipts</Btn>}
        {isStore && <Btn kind="primary" onClick={() => setRecord(true)}>Record delivery</Btn>}
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>No receipts match this filter.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>PO</th><th>GRN</th><th>Item</th><th>Supplier</th><th className="r">Received</th><th className="r">Accepted</th><th className="r">Rejected</th><th>Received on</th><th>Inspect by</th><th>Status</th><th></th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={`${r.po_id}-${r.grn_seq}`}>
              <td>#{r.po_id}</td><td>{r.grn_seq}</td><td>{r.item}</td><td>{r.supplier}</td>
              <td className="r">{qty(r.received_qty)}</td><td className="r">{qty(r.accepted_qty)}</td><td className="r">{qty(r.rejected_qty)}</td>
              <td>{date(r.received_on)}</td><td>{date(r.inspection_due_on)}</td><td><Chip value={r.status} /></td>
              <td className="rowact">{canConfirm && r.status === 'pending_inspection' && <Btn kind="primary" onClick={() => setConfirmRow(r)}>Confirm inspection</Btn>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {record && <RecordForm onClose={() => setRecord(false)} onSaved={() => { setRecord(false); reload(); toast('Delivery recorded. It now waits for inspection.'); }} />}
      {confirmRow && <ConfirmForm row={confirmRow} onClose={() => setConfirmRow(null)} onSaved={() => { setConfirmRow(null); reload(); toast('Inspection confirmed and receipt posted'); }} />}
    </>
  );
}

function RecordForm({ onClose, onSaved }) {
  const { data: pos } = useLoad(() => api.get('/purchase-orders'));
  const [poId, setPoId] = useState(''); const [q, setQ] = useState(''); const [on, setOn] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const open = (pos || []).filter((p) => ['sent', 'partial'].includes(p.status));
  const po = open.find((p) => String(p.po_id) === String(poId));
  const left = po ? num(po.qty) - num(po.accepted_qty) - num(po.awaiting_inspection) : 0;

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post(`/purchase-orders/${poId}/receipts`, { received_qty: Number(q), received_on: on || undefined }); onSaved(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title="Record delivery" onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Purchase order" hint={po ? `Still to receive: ${qty(left)} of ${qty(po.qty)}` : 'Only orders that were sent to the supplier are listed.'}>
          <select value={poId} onChange={(e) => { setPoId(e.target.value); setQ(''); }} required>
            <option value="">Choose an order</option>
            {open.map((p) => <option key={p.po_id} value={p.po_id}>#{p.po_id} {p.item} from {p.supplier}</option>)}
          </select>
        </Field>
        <Field label="Quantity delivered"><input type="number" min="0.01" step="any" value={q} onChange={(e) => setQ(e.target.value)} required /></Field>
        <Field label="Received on" hint="Leave empty for today."><input type="date" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Record delivery</Btn></div>
      </form>
    </Modal>
  );
}

function ConfirmForm({ row, onClose, onSaved }) {
  const total = num(row.received_qty);
  const [acc, setAcc] = useState(total); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const rej = Math.max(0, total - num(acc));
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post(`/receipts/${row.po_id}/${row.grn_seq}/confirm`, { accepted_qty: Number(acc), rejected_qty: rej }); onSaved(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={`Inspect delivery: PO #${row.po_id}, GRN ${row.grn_seq}`} onClose={onClose}>
      <form onSubmit={save}>
        <p className="hint">{row.item} from {row.supplier}: {qty(total)} received. Accepted plus rejected must equal the quantity received (BR9).</p>
        <Field label="Accepted quantity"><input type="number" min="0" max={total} step="any" value={acc} onChange={(e) => setAcc(e.target.value)} required /></Field>
        <p>Rejected quantity (returned to the supplier): <b>{qty(rej)}</b></p>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Confirm and post</Btn></div>
      </form>
    </Modal>
  );
}
