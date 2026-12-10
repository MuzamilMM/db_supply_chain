import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { qty, money, date, num } from '../format.js';

const STATUSES = ['', 'submitted', 'verified', 'paid'];

export default function Invoices() {
  const { user } = useAuth();
  const toast = useToast();
  const isFinance = user.role === 'finance';
  const [status, setStatus] = useState('');
  const { data, error, reload } = useLoad(() => api.get('/invoices' + (status ? `?status=${status}` : '')), [status]);
  const [book, setBook] = useState(false);

  const move = async (v, next) => {
    try { await api.post(`/invoices/${v.po_id}/${encodeURIComponent(v.invoice_no)}/status`, { status: next }); toast(next === 'paid' ? 'Invoice marked as paid' : 'Invoice verified'); reload(); }
    catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <PageHead title="Invoices" hint="Finance books an invoice against accepted goods, verifies it, then pays it.">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          {STATUSES.map((s) => <option key={s} value={s}>{s || 'All invoices'}</option>)}
        </select>
        {isFinance && <Btn kind="primary" onClick={() => setBook(true)}>Book invoice</Btn>}
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>No invoices match this filter.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>Invoice</th><th>PO</th><th>Supplier</th><th>Item</th><th className="r">Amount</th><th>Invoice date</th><th>Status</th><th>Paid on</th><th>Booked by</th><th></th></tr></thead>
          <tbody>{data.map((v) => (
            <tr key={`${v.po_id}-${v.invoice_no}`}>
              <td>{v.invoice_no}</td><td>#{v.po_id}</td><td>{v.supplier}</td><td>{v.item}</td>
              <td className="r">{money(v.amount)}</td><td>{date(v.invoice_date)}</td><td><Chip value={v.status} /></td><td>{date(v.paid_on)}</td><td>{v.booked_by_name}</td>
              <td className="rowact">
                {isFinance && v.status === 'submitted' && <Btn kind="primary" onClick={() => move(v, 'verified')}>Verify</Btn>}
                {isFinance && v.status === 'verified' && <Btn kind="primary" onClick={() => move(v, 'paid')}>Mark paid</Btn>}
              </td>
            </tr>))}</tbody>
        </table></div>
      )}
      {book && <BookForm onClose={() => setBook(false)} onSaved={() => { setBook(false); reload(); toast('Invoice booked'); }} />}
    </>
  );
}

function BookForm({ onClose, onSaved }) {
  const { data: pos } = useLoad(() => api.get('/purchase-orders'));
  const [poId, setPoId] = useState(''); const [no, setNo] = useState(''); const [amount, setAmount] = useState(''); const [on, setOn] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const billable = (pos || []).filter((p) => num(p.accepted_qty) > 0);
  const po = billable.find((p) => String(p.po_id) === String(poId));
  const suggest = po ? num(po.accepted_qty) * num(po.rate) - num(po.invoiced_amount) : 0;

  const pick = (id) => {
    setPoId(id);
    const p = billable.find((x) => String(x.po_id) === String(id));
    if (p) setAmount(Math.max(0, num(p.accepted_qty) * num(p.rate) - num(p.invoiced_amount)).toFixed(2));
  };
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post('/invoices', { po_id: Number(poId), invoice_no: no, amount: Number(amount), invoice_date: on || undefined }); onSaved(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title="Book invoice" onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Purchase order" hint={po ? `Accepted ${qty(po.accepted_qty)} at ${money(po.rate)}. Already invoiced ${money(po.invoiced_amount)}. Suggested amount ${money(suggest)}.` : 'Only orders with accepted goods are listed (BR11).'}>
          <select value={poId} onChange={(e) => pick(e.target.value)} required>
            <option value="">Choose an order</option>
            {billable.map((p) => <option key={p.po_id} value={p.po_id}>#{p.po_id} {p.item} from {p.supplier}</option>)}
          </select>
        </Field>
        <Field label="Invoice number" hint="Must be unique within the order."><input value={no} onChange={(e) => setNo(e.target.value)} required /></Field>
        <Field label="Amount (Rs)"><input type="number" min="0.01" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
        <Field label="Invoice date" hint="Leave empty for today."><input type="date" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Book invoice</Btn></div>
      </form>
    </Modal>
  );
}
