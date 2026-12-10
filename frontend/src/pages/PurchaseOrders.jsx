import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { qty, money, date, num } from '../format.js';
import { LEVEL_NAME } from '../roles.js';

const STATUSES = ['', 'in_approval', 'approved', 'sent', 'partial', 'closed', 'rejected', 'cancelled'];

export default function PurchaseOrders() {
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const { data, error, reload } = useLoad(() => api.get('/purchase-orders' + (status ? `?status=${status}` : '')), [status]);
  const [openId, setOpenId] = useState(null);

  return (
    <>
      <PageHead title="Purchase orders" hint="Every order from approval to delivery and payment.">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          {STATUSES.map((s) => <option key={s} value={s}>{s ? s.replace('_', ' ') : 'All statuses'}</option>)}
        </select>
      </PageHead>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>No purchase orders match this filter.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>PO</th><th>Item</th><th>Supplier</th><th>Department</th><th className="r">Quantity</th><th className="r">Value</th><th>Approvals</th><th>Status</th><th>Due</th><th className="r">Received</th></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.po_id}>
              <td><button className="link" onClick={() => setOpenId(p.po_id)}>#{p.po_id}</button></td>
              <td>{p.item}</td><td>{p.supplier}</td><td>{p.department}</td>
              <td className="r">{qty(p.qty)}</td><td className="r">{money(p.po_value)}</td>
              <td>{num(p.levels_approved)} of 4</td><td><Chip value={p.status} /></td>
              <td>{date(p.delivery_due)}</td><td className="r">{qty(p.accepted_qty)} of {qty(p.qty)}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {openId && <PoDetail id={openId} user={user} onClose={() => setOpenId(null)} onChanged={reload} />}
    </>
  );
}

function PoDetail({ id, user, onClose, onChanged }) {
  const toast = useToast();
  const { data: po, error, reload } = useLoad(() => api.get(`/purchase-orders/${id}`), [id]);
  const [due, setDue] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 15); return d.toISOString().slice(0, 10); });
  const [err, setErr] = useState('');

  const run = async (fn, ok) => {
    setErr('');
    try { await fn(); toast(ok); reload(); onChanged(); } catch (e) { setErr(e.message); }
  };

  return (
    <Modal title={`Purchase order #${id}`} onClose={onClose}>
      <ErrorBox error={error} />
      {po && (
        <>
          <p className="hint">{po.item} from {po.supplier} for {po.department}: {qty(po.qty)} at {money(po.rate)} = <b>{money(po.po_value)}</b>. Status: <Chip value={po.status} />
            {po.delivery_due && <> Delivery due {date(po.delivery_due)}.</>}</p>

          <h3>Approvals</h3>
          <div className="tablewrap"><table>
            <thead><tr><th>Level</th><th>Approver</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>{po.approvals.map((a) => (
              <tr key={a.level}><td>{a.level}. {LEVEL_NAME[a.level]}</td><td>{a.approver || 'Waiting'}</td><td><Chip value={a.status} /></td><td>{date(a.acted_on)}</td></tr>))}</tbody>
          </table></div>

          <h3>Goods receipts</h3>
          {!po.receipts.length ? <Empty>Nothing received yet.</Empty> : (
            <div className="tablewrap"><table>
              <thead><tr><th>GRN</th><th className="r">Received</th><th className="r">Accepted</th><th className="r">Rejected</th><th>Received on</th><th>Status</th></tr></thead>
              <tbody>{po.receipts.map((r) => (
                <tr key={r.grn_seq}><td>{r.grn_seq}</td><td className="r">{qty(r.received_qty)}</td><td className="r">{qty(r.accepted_qty)}</td><td className="r">{qty(r.rejected_qty)}</td><td>{date(r.received_on)}</td><td><Chip value={r.status} /></td></tr>))}</tbody>
            </table></div>
          )}

          <h3>Invoices</h3>
          {!po.invoices.length ? <Empty>No invoices booked.</Empty> : (
            <div className="tablewrap"><table>
              <thead><tr><th>Invoice</th><th className="r">Amount</th><th>Date</th><th>Status</th><th>Paid on</th></tr></thead>
              <tbody>{po.invoices.map((v) => (
                <tr key={v.invoice_no}><td>{v.invoice_no}</td><td className="r">{money(v.amount)}</td><td>{date(v.invoice_date)}</td><td><Chip value={v.status} /></td><td>{date(v.paid_on)}</td></tr>))}</tbody>
            </table></div>
          )}

          <ErrorBox error={err} />
          {user.role === 'purchaser' && po.status === 'approved' && (
            <div className="sendbox">
              <Field label="Delivery due date" hint="The usual target is 15 days from now; up to 25 days is allowed in planning (BR8).">
                <input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
              <Btn kind="primary" onClick={() => run(() => api.post(`/purchase-orders/${id}/send`, { delivery_due: due }), 'Order sent to the supplier')}>Send to supplier</Btn>
            </div>
          )}
          {user.role === 'csco' && ['in_approval', 'approved', 'sent'].includes(po.status) && (
            <div className="modalfoot">
              <Btn kind="danger" onClick={() => window.confirm(`Cancel purchase order #${id}?`) && run(() => api.post(`/purchase-orders/${id}/cancel`), 'Order cancelled')}>Cancel order</Btn>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
